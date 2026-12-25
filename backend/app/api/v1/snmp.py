"""
NetAdmin Monitor - SNMP API: community profiles, network discovery, import into inventory
"""
import asyncio
import logging
import re
from datetime import datetime, timezone
from typing import List, Literal, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import delete, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.catalog import slugify
from app.core.crypto import decrypt_secret, encrypt_secret
from app.core.database import db, get_db_session
from app.core.device_access import AccessProfile, detect_platform_from_snmp
from app.integrations.snmp_client import SnmpTarget, discover, expand_targets, snmp_get_system
from app.models.inventory import Device, DeviceRole, DeviceType, Site
from app.models.snmp import DiscoveredDevice, DiscoveryScan, SnmpProfile

logger = logging.getLogger(__name__)
router = APIRouter()

_running: set = set()  # strong refs so background scans are not garbage collected


# ------------------------------------------------------------------ profiles
class ProfileIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    community: str = Field(min_length=1, max_length=128)
    version: Literal["v1", "v2c"] = "v2c"
    port: int = Field(161, ge=1, le=65535)
    timeout_seconds: float = Field(2.0, ge=0.2, le=30)
    retries: int = Field(1, ge=0, le=5)
    description: Optional[str] = None

    @field_validator("name", "community", mode="before")
    @classmethod
    def _strip(cls, v):
        return v.strip() if isinstance(v, str) else v


class ProfileUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=100)
    community: Optional[str] = Field(None, min_length=1, max_length=128)  # omit to keep the current one
    version: Optional[Literal["v1", "v2c"]] = None
    port: Optional[int] = Field(None, ge=1, le=65535)
    timeout_seconds: Optional[float] = Field(None, ge=0.2, le=30)
    retries: Optional[int] = Field(None, ge=0, le=5)
    description: Optional[str] = None


class ProfileOut(BaseModel):
    """The community is never returned."""
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    name: str
    version: str
    port: int
    timeout_seconds: float
    retries: int
    description: Optional[str] = None
    has_community: bool = True


def _profile_out(p: SnmpProfile) -> ProfileOut:
    return ProfileOut(id=p.id, name=p.name, version=p.version, port=p.port, timeout_seconds=p.timeout_seconds,
                      retries=p.retries, description=p.description, has_community=bool(p.community_enc))


def _target(p: SnmpProfile) -> SnmpTarget:
    return SnmpTarget(version=p.version, community=decrypt_secret(p.community_enc), port=p.port,
                      timeout=p.timeout_seconds, retries=p.retries)


async def _name_taken(session: AsyncSession, name: str, exclude: Optional[UUID] = None) -> bool:
    q = select(SnmpProfile.id).where(func.lower(SnmpProfile.name) == name.lower())
    if exclude:
        q = q.where(SnmpProfile.id != exclude)
    return (await session.execute(q)).first() is not None


@router.get("/profiles", response_model=List[ProfileOut])
async def list_profiles(session: AsyncSession = Depends(get_db_session)):
    rows = (await session.execute(select(SnmpProfile).order_by(SnmpProfile.name))).scalars().all()
    return [_profile_out(p) for p in rows]


@router.post("/profiles", response_model=ProfileOut, status_code=status.HTTP_201_CREATED)
async def create_profile(body: ProfileIn, session: AsyncSession = Depends(get_db_session)):
    if await _name_taken(session, body.name):
        raise HTTPException(409, f"Já existe um perfil chamado '{body.name}'")
    data = body.model_dump(exclude={"community"})
    p = SnmpProfile(**data, community_enc=encrypt_secret(body.community))
    session.add(p)
    await session.commit()
    await session.refresh(p)
    return _profile_out(p)


@router.patch("/profiles/{profile_id}", response_model=ProfileOut)
async def update_profile(profile_id: UUID, body: ProfileUpdate, session: AsyncSession = Depends(get_db_session)):
    p = await session.get(SnmpProfile, profile_id)
    if not p:
        raise HTTPException(404, "Perfil não encontrado")
    data = body.model_dump(exclude_unset=True)
    if data.get("name") and await _name_taken(session, data["name"].strip(), exclude=profile_id):
        raise HTTPException(409, f"Já existe um perfil chamado '{data['name']}'")
    community = data.pop("community", None)
    for k, v in data.items():
        setattr(p, k, v.strip() if k == "name" and isinstance(v, str) else v)
    if community:
        p.community_enc = encrypt_secret(community.strip())
    await session.commit()
    await session.refresh(p)
    return _profile_out(p)


@router.delete("/profiles/{profile_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_profile(profile_id: UUID, session: AsyncSession = Depends(get_db_session)):
    p = await session.get(SnmpProfile, profile_id)
    if not p:
        raise HTTPException(404, "Perfil não encontrado")
    await session.delete(p)
    await session.commit()


class TestIn(BaseModel):
    host: str


@router.post("/profiles/{profile_id}/test")
async def test_profile(profile_id: UUID, body: TestIn, session: AsyncSession = Depends(get_db_session)):
    p = await session.get(SnmpProfile, profile_id)
    if not p:
        raise HTTPException(404, "Perfil não encontrado")
    try:
        ips = expand_targets(body.host)
    except ValueError as exc:
        raise HTTPException(422, str(exc))
    if len(ips) != 1:
        raise HTTPException(422, "Informe um único IP para o teste")
    from pysnmp.hlapi.v3arch.asyncio import SnmpEngine
    engine = SnmpEngine()
    try:
        info = await snmp_get_system(engine, ips[0], _target(p))
    finally:
        try:
            engine.close_dispatcher()
        except Exception:  # noqa: BLE001
            pass
    if not info:
        return {"ok": False, "message": "Sem resposta: host inacessível, SNMP desativado ou community incorreta"}
    return {"ok": True, "message": "Respondeu", "sys_name": info.sys_name, "sys_descr": info.sys_descr, "vendor": info.vendor}


# ------------------------------------------------------------------ scans
class ScanIn(BaseModel):
    name: Optional[str] = Field(None, max_length=150)
    targets: str = Field(min_length=1, description="IPs, faixas (a.b.c.1-50) ou CIDR separados por vírgula")
    profile_ids: List[UUID] = Field(min_length=1)


class ScanOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    name: Optional[str] = None
    targets: str
    profile_ids: List[UUID]
    status: str
    total_hosts: int
    scanned_hosts: int
    found_hosts: int
    error: Optional[str] = None
    started_at: Optional[datetime] = None
    finished_at: Optional[datetime] = None
    created_at: datetime


class DiscoveredOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    scan_id: Optional[UUID] = None
    ip: str
    profile_id: Optional[UUID] = None
    sys_name: Optional[str] = None
    sys_descr: Optional[str] = None
    sys_object_id: Optional[str] = None
    sys_uptime_seconds: Optional[int] = None
    sys_location: Optional[str] = None
    sys_contact: Optional[str] = None
    vendor: Optional[str] = None
    suggested_role: str
    status: str
    device_id: Optional[UUID] = None
    discovered_at: datetime

    @field_validator("ip", mode="before")
    @classmethod
    def _ip(cls, v):
        return str(v)


async def _run_scan(scan_id: UUID, hosts: List[str], profiles: List[tuple]) -> None:
    """Background task: probes hosts, stores each answer as soon as it arrives, keeps progress updated."""
    last_flush = 0.0
    scanned = found = 0
    async with db.session_factory() as session:
        try:
            await session.execute(update(DiscoveryScan).where(DiscoveryScan.id == scan_id)
                                  .values(status="running", started_at=datetime.now(timezone.utc)))
            await session.commit()
            known = {str(ip): did for ip, did in (await session.execute(
                select(Device.management_ip, Device.id).where(Device.management_ip.is_not(None)))).all()}
            loop = asyncio.get_running_loop()
            async for ip, pid, info in discover(hosts, profiles):
                scanned += 1
                if info:
                    found += 1
                    existing = known.get(ip)
                    session.add(DiscoveredDevice(
                        scan_id=scan_id, ip=ip, profile_id=pid, sys_name=info.sys_name, sys_descr=info.sys_descr,
                        sys_object_id=info.sys_object_id, sys_uptime_seconds=info.sys_uptime_seconds,
                        sys_location=info.sys_location, sys_contact=info.sys_contact, vendor=info.vendor,
                        suggested_role=info.suggested_role,
                        status="imported" if existing else "new", device_id=existing))
                now = loop.time()
                if info or now - last_flush > 1.0 or scanned == len(hosts):
                    await session.execute(update(DiscoveryScan).where(DiscoveryScan.id == scan_id)
                                          .values(scanned_hosts=scanned, found_hosts=found))
                    await session.commit()
                    last_flush = now
            await session.execute(update(DiscoveryScan).where(DiscoveryScan.id == scan_id)
                                  .values(status="completed", scanned_hosts=scanned, found_hosts=found,
                                          finished_at=datetime.now(timezone.utc)))
            await session.commit()
        except asyncio.CancelledError:
            await session.rollback()
            await session.execute(update(DiscoveryScan).where(DiscoveryScan.id == scan_id)
                                  .values(status="failed", error="Cancelada", finished_at=datetime.now(timezone.utc)))
            await session.commit()
            raise
        except Exception as exc:  # noqa: BLE001
            logger.exception("scan_failed", extra={"scan_id": str(scan_id)})
            await session.rollback()
            await session.execute(update(DiscoveryScan).where(DiscoveryScan.id == scan_id)
                                  .values(status="failed", error=str(exc)[:500], finished_at=datetime.now(timezone.utc)))
            await session.commit()


@router.post("/scans", response_model=ScanOut, status_code=status.HTTP_202_ACCEPTED)
async def start_scan(body: ScanIn, session: AsyncSession = Depends(get_db_session)):
    try:
        hosts = expand_targets(body.targets)
    except ValueError as exc:
        raise HTTPException(422, str(exc))
    rows = {p.id: p for p in (await session.execute(
        select(SnmpProfile).where(SnmpProfile.id.in_(body.profile_ids)))).scalars().all()}
    missing = [str(i) for i in body.profile_ids if i not in rows]
    if missing:
        raise HTTPException(422, "Perfil SNMP não encontrado")
    try:
        profiles = [(pid, _target(rows[pid])) for pid in body.profile_ids]
    except ValueError as exc:
        raise HTTPException(500, str(exc))
    scan = DiscoveryScan(name=body.name, targets=body.targets.strip(), profile_ids=list(body.profile_ids),
                         status="pending", total_hosts=len(hosts))
    session.add(scan)
    await session.commit()
    await session.refresh(scan)
    task = asyncio.create_task(_run_scan(scan.id, hosts, profiles))
    _running.add(task)
    task.add_done_callback(_running.discard)
    return scan


@router.get("/scans", response_model=List[ScanOut])
async def list_scans(limit: int = Query(20, ge=1, le=100), session: AsyncSession = Depends(get_db_session)):
    q = select(DiscoveryScan).order_by(DiscoveryScan.created_at.desc()).limit(limit)
    return (await session.execute(q)).scalars().all()


@router.get("/scans/{scan_id}", response_model=ScanOut)
async def get_scan(scan_id: UUID, session: AsyncSession = Depends(get_db_session)):
    scan = await session.get(DiscoveryScan, scan_id)
    if not scan:
        raise HTTPException(404, "Varredura não encontrada")
    return scan


@router.delete("/scans/{scan_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_scan(scan_id: UUID, session: AsyncSession = Depends(get_db_session)):
    scan = await session.get(DiscoveryScan, scan_id)
    if not scan:
        raise HTTPException(404, "Varredura não encontrada")
    if scan.status in ("pending", "running"):
        raise HTTPException(409, "Varredura em andamento")
    await session.delete(scan)
    await session.commit()


# ------------------------------------------------------------------ results & import
@router.get("/discovered", response_model=List[DiscoveredOut])
async def list_discovered(
    scan_id: Optional[UUID] = None,
    status_filter: Optional[Literal["new", "imported", "ignored"]] = Query(None, alias="status"),
    session: AsyncSession = Depends(get_db_session),
):
    q = select(DiscoveredDevice).order_by(DiscoveredDevice.ip)
    if scan_id:
        q = q.where(DiscoveredDevice.scan_id == scan_id)
    if status_filter:
        q = q.where(DiscoveredDevice.status == status_filter)
    return (await session.execute(q.limit(5000))).scalars().all()


class ImportIn(BaseModel):
    ids: List[UUID] = Field(min_length=1)
    site_id: UUID
    device_type_id: Optional[UUID] = None   # default: "<vendor> / Genérico (SNMP)"
    role: Optional[DeviceRole] = None       # default: suggested by discovery
    access_profile: Optional[AccessProfile] = None  # default: auto-detect from SNMP sysDescr/vendor


@router.post("/discovered/import")
async def import_discovered(body: ImportIn, session: AsyncSession = Depends(get_db_session)):
    if not await session.get(Site, body.site_id):
        raise HTTPException(422, "Site não encontrado")
    fixed_type = None
    if body.device_type_id:
        fixed_type = await session.get(DeviceType, body.device_type_id)
        if not fixed_type:
            raise HTTPException(422, "Modelo não encontrado")
    rows = (await session.execute(select(DiscoveredDevice).where(DiscoveredDevice.id.in_(body.ids)))).scalars().all()
    known = {str(ip): did for ip, did in (await session.execute(
        select(Device.management_ip, Device.id).where(Device.management_ip.is_not(None)))).all()}
    profiles = {p.id: p for p in (await session.execute(select(SnmpProfile))).scalars().all()}
    imported, skipped, created = 0, 0, []
    for d in rows:
        ip = str(d.ip)
        if d.status == "imported" or ip in known:
            d.status, d.device_id = "imported", known.get(ip, d.device_id)
            skipped += 1
            continue
        dtype = fixed_type
        if not dtype:
            vendor = d.vendor or "Desconhecido"
            dtype = (await session.execute(select(DeviceType).where(
                func.lower(DeviceType.manufacturer) == vendor.lower(), DeviceType.model == "Genérico (SNMP)"))).scalar_one_or_none()
            if not dtype:
                base, slug, n = slugify(vendor, "generico snmp"), None, 1
                slug = base
                while (await session.execute(select(DeviceType.id).where(DeviceType.slug == slug))).first():
                    n += 1
                    slug = f"{base}-{n}"
                dtype = DeviceType(manufacturer=vendor, model="Genérico (SNMP)", slug=slug, ports=[], sensors=[], capabilities={"snmp": True})
                session.add(dtype)
                await session.flush()
        name = re.sub(r"\s+", " ", (d.sys_name or ip)).strip()[:100] or ip
        base_slug = slugify(name)
        slug, n = base_slug, 1
        while (await session.execute(select(Device.id).where(Device.site_id == body.site_id, Device.slug == slug))).first():
            n += 1
            slug = f"{base_slug}-{n}"
        profile = profiles.get(d.profile_id) if d.profile_id else None
        platform = detect_platform_from_snmp(d.sys_descr, d.vendor)
        role = body.role or DeviceRole(d.suggested_role if d.suggested_role in DeviceRole._value2member_map_ else "other")
        device = Device(name=name, slug=slug, site_id=body.site_id, device_type_id=dtype.id,
                        role=role,
                        management_ip=ip, management_protocol="snmp", management_port=profile.port if profile else 161,
                        platform=platform,
                        access_profile=body.access_profile.value if body.access_profile else "auto",
                        description=(d.sys_descr or "")[:500] or None)
        session.add(device)
        await session.flush()
        d.status, d.device_id = "imported", device.id
        known[ip] = device.id
        imported += 1
        created.append({"id": str(device.id), "name": name, "ip": ip})
    await session.commit()
    return {"imported": imported, "skipped": skipped, "devices": created}


class IgnoreIn(BaseModel):
    ids: List[UUID] = Field(min_length=1)
    ignored: bool = True


@router.post("/discovered/ignore")
async def ignore_discovered(body: IgnoreIn, session: AsyncSession = Depends(get_db_session)):
    new, old = ("ignored", "new") if body.ignored else ("new", "ignored")
    res = await session.execute(update(DiscoveredDevice).where(DiscoveredDevice.id.in_(body.ids), DiscoveredDevice.status == old)
                                .values(status=new))
    await session.commit()
    return {"updated": res.rowcount}

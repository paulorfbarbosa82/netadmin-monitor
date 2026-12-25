"""
NetAdmin Monitor - Interfaces API
"""
import asyncio
import time
from datetime import datetime
from typing import List, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import String, cast, or_, select, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db_session
from app.core.interface_monitor import collect_interface_metrics, collect_all_monitored, snmp_target_for
from app.models.inventory import Interface, Device, InterfaceType
from app.models.monitoring import Metric
from app.integrations.mikrotik_client import MikroTikClient
from app.integrations.snmp_client import SnmpTarget, snmp_interfaces_for_host

router = APIRouter()

# Avoid hammering devices that do not answer SNMP on every list request.
_SNMP_FAIL_CACHE: dict = {}  # device_id -> monotonic timestamp of last failed attempt
_SNMP_FAIL_TTL = 600


# ============================================================
# Schemas
# ============================================================

from pydantic import BaseModel, ConfigDict


class InterfaceResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    
    id: UUID
    device_id: UUID
    name: str
    label: Optional[str]
    type: InterfaceType
    enabled: bool
    mtu: int
    mac_address: Optional[str]
    description: Optional[str]
    speed: Optional[int]
    duplex: Optional[str]
    lag_id: Optional[UUID]
    parent_id: Optional[UUID]
    bridge_id: Optional[UUID]
    vrf: Optional[str]
    vlan_id: Optional[int]
    ssid: Optional[str]
    wireless_channel: Optional[int]
    poe_mode: Optional[str]
    poe_power: Optional[float]
    netbox_id: Optional[int]
    last_sync: Optional[datetime]
    monitored: bool
    snmp_if_index: Optional[int]


class InterfaceCreate(BaseModel):
    device_id: UUID
    name: str
    label: Optional[str] = None
    type: InterfaceType = InterfaceType.ETHERNET
    enabled: bool = True
    mtu: int = 1500
    mac_address: Optional[str] = None
    description: Optional[str] = None
    speed: Optional[int] = None
    duplex: Optional[str] = None
    vrf: Optional[str] = None
    vlan_id: Optional[int] = None


class InterfaceUpdate(BaseModel):
    name: Optional[str] = None
    label: Optional[str] = None
    type: Optional[InterfaceType] = None
    enabled: Optional[bool] = None
    mtu: Optional[int] = None
    mac_address: Optional[str] = None
    description: Optional[str] = None
    speed: Optional[int] = None
    duplex: Optional[str] = None
    vrf: Optional[str] = None
    vlan_id: Optional[int] = None
    ssid: Optional[str] = None
    wireless_channel: Optional[int] = None
    poe_mode: Optional[str] = None
    poe_power: Optional[float] = None


class MonitorIn(BaseModel):
    monitored: Optional[bool] = None
    community: Optional[str] = None


class InterfaceMetricsResponse(BaseModel):
    interface_id: UUID
    interface_name: str
    metrics: List[dict]


# ============================================================
# Routes
# ============================================================

async def _snmp_target(db: AsyncSession, community: Optional[str] = None) -> SnmpTarget:
    """Use the first configured SNMP profile (or the public default)."""
    return await snmp_target_for(db, community=community)


def _to_int_or_none(value) -> Optional[int]:
    try:
        return int(value) if value is not None else None
    except (TypeError, ValueError):
        return None


async def _upsert_interfaces(db: AsyncSession, device_id: UUID, rows: List[dict]) -> int:
    """Insert or update local interfaces discovered from a device."""
    for row in rows:
        name = (row.get("name") or "").strip()
        if not name:
            continue
        existing = (
            await db.execute(select(Interface).where(Interface.device_id == device_id, Interface.name == name))
        ).scalar_one_or_none()
        if_index = _to_int_or_none(row.get("if_index"))
        if existing:
            for field in ("type", "enabled", "mtu", "mac_address", "speed", "description"):
                if row.get(field) is not None and hasattr(existing, field):
                    setattr(existing, field, row[field])
            if if_index is not None:
                existing.snmp_if_index = if_index
            existing.last_sync = func.now()
        else:
            db.add(Interface(
                device_id=device_id,
                name=name,
                type=row.get("type") or InterfaceType.OTHER,
                enabled=row.get("enabled", True),
                mtu=row.get("mtu") or 1500,
                mac_address=row.get("mac_address"),
                speed=row.get("speed"),
                description=row.get("description"),
                snmp_if_index=if_index,
                last_sync=func.now(),
            ))
    await db.commit()
    return len(rows)


async def _auto_sync_missing_interfaces(db: AsyncSession) -> None:
    """Best-effort SNMP discovery for registered devices with no interfaces yet."""
    now = time.monotonic()
    candidates = [
        d for d in (await db.execute(select(Device).where(Device.management_ip.isnot(None)).limit(20))).scalars().all()
        if (now - _SNMP_FAIL_CACHE.get(str(d.id), 0)) > _SNMP_FAIL_TTL
    ]
    if not candidates:
        return
    counts = dict(
        (str(r[0]), r[1])
        for r in (await db.execute(
            select(Interface.device_id, func.count(Interface.id)).group_by(Interface.device_id)
        )).all()
    )
    pending = [d for d in candidates if counts.get(str(d.id), 0) == 0][:10]
    if not pending:
        return
    target = await _snmp_target(db)
    fast = SnmpTarget(version=target.version, community=target.community, port=target.port, timeout=1.2, retries=0)

    async def probe(device: Device):
        rows = await snmp_interfaces_for_host(str(device.management_ip), fast)
        if rows:
            await _upsert_interfaces(db, device.id, rows)
        else:
            _SNMP_FAIL_CACHE[str(device.id)] = time.monotonic()

    await asyncio.gather(*(probe(d) for d in pending), return_exceptions=True)


@router.get("", response_model=List[InterfaceResponse])
async def list_interfaces(
    device_id: Optional[UUID] = None,
    type: Optional[InterfaceType] = None,
    enabled: Optional[bool] = None,
    vlan_id: Optional[int] = None,
    lag_id: Optional[UUID] = None,
    search: Optional[str] = None,
    limit: int = Query(200, le=1000),
    db: AsyncSession = Depends(get_db_session),
):
    """List interfaces with filtering (auto-discovers via SNMP when unfiltered)."""
    if not any((device_id, type, enabled is not None, vlan_id, lag_id, search)):
        await _auto_sync_missing_interfaces(db)

    stmt = select(Interface).order_by(Interface.device_id, Interface.name).limit(limit)

    if device_id:
        stmt = stmt.where(Interface.device_id == device_id)
    if type:
        stmt = stmt.where(Interface.type == type)
    if enabled is not None:
        stmt = stmt.where(Interface.enabled == enabled)
    if vlan_id:
        stmt = stmt.where(Interface.vlan_id == vlan_id)
    if lag_id:
        stmt = stmt.where(Interface.lag_id == lag_id)
    if search:
        q = f"%{search.strip()}%"
        stmt = stmt.where(or_(
            Interface.name.ilike(q),
            Interface.description.ilike(q),
            cast(Interface.mac_address, String).ilike(q),
        ))

    result = await db.execute(stmt)
    return [InterfaceResponse.model_validate(i) for i in result.scalars().all()]


@router.get("/{interface_id}", response_model=InterfaceResponse)
async def get_interface(
    interface_id: UUID,
    db: AsyncSession = Depends(get_db_session),
):
    """Get interface by ID."""
    result = await db.execute(select(Interface).where(Interface.id == interface_id))
    interface = result.scalar_one_or_none()
    if not interface:
        raise HTTPException(404, "Interface not found")
    return InterfaceResponse.model_validate(interface)


@router.post("", response_model=InterfaceResponse, status_code=201)
async def create_interface(
    interface: InterfaceCreate,
    db: AsyncSession = Depends(get_db_session),
):
    """Create interface."""
    # Verify device exists
    device_result = await db.execute(select(Device).where(Device.id == interface.device_id))
    device = device_result.scalar_one_or_none()
    if not device:
        raise HTTPException(400, "Device not found")
        
    db_interface = Interface(**interface.model_dump())
    db.add(db_interface)
    await db.commit()
    await db.refresh(db_interface)
    return InterfaceResponse.model_validate(db_interface)


@router.patch("/{interface_id}", response_model=InterfaceResponse)
async def update_interface(
    interface_id: UUID,
    interface_update: InterfaceUpdate,
    db: AsyncSession = Depends(get_db_session),
):
    """Update interface."""
    result = await db.execute(select(Interface).where(Interface.id == interface_id))
    interface = result.scalar_one_or_none()
    if not interface:
        raise HTTPException(404, "Interface not found")
        
    update_data = interface_update.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(interface, field, value)
        
    await db.commit()
    await db.refresh(interface)
    return InterfaceResponse.model_validate(interface)


@router.delete("/{interface_id}", status_code=204)
async def delete_interface(
    interface_id: UUID,
    db: AsyncSession = Depends(get_db_session),
):
    """Delete interface."""
    result = await db.execute(select(Interface).where(Interface.id == interface_id))
    interface = result.scalar_one_or_none()
    if not interface:
        raise HTTPException(404, "Interface not found")
    await db.delete(interface)
    await db.commit()


@router.get("/{interface_id}/metrics", response_model=InterfaceMetricsResponse)
async def get_interface_metrics(
    interface_id: UUID,
    metric_names: List[str] = Query(["interface_traffic_in", "interface_traffic_out", "interface_errors_in", "interface_errors_out", "interface_oper_status"]),
    time_from: Optional[str] = None,
    time_to: Optional[str] = None,
    limit: int = Query(500, le=2000),
    db: AsyncSession = Depends(get_db_session),
):
    """Get metrics for an interface."""
    from datetime import datetime, timedelta, timezone

    now = datetime.now(timezone.utc)
    tf = datetime.fromisoformat(time_from.replace("Z", "+00:00")) if time_from else now - timedelta(hours=1)
    tt = datetime.fromisoformat(time_to.replace("Z", "+00:00")) if time_to else now
    
    stmt = select(Metric).where(
        Metric.interface_id == interface_id,
        Metric.metric_name.in_(metric_names),
        Metric.time >= tf,
        Metric.time <= tt,
    ).order_by(Metric.time).limit(limit)
    
    result = await db.execute(stmt)
    metrics = result.scalars().all()
    
    # Group by metric name
    grouped = {}
    for m in metrics:
        if m.metric_name not in grouped:
            grouped[m.metric_name] = {
                "metric_name": m.metric_name,
                "unit": m.unit,
                "points": [],
            }
        grouped[m.metric_name]["points"].append({
            "time": m.time.isoformat(),
            "value": m.value,
        })
        
    iface = (await db.execute(select(Interface).where(Interface.id == interface_id))).scalar_one_or_none()
    return InterfaceMetricsResponse(
        interface_id=interface_id,
        interface_name=iface.name if iface else "",
        metrics=list(grouped.values()),
    )


@router.post("/{interface_id}/sync")
async def sync_interface(
    interface_id: UUID,
    community: Optional[str] = None,
    db: AsyncSession = Depends(get_db_session),
):
    """Sync one interface from the device (SNMP IF-MIB)."""
    result = await db.execute(select(Interface).where(Interface.id == interface_id))
    interface = result.scalar_one_or_none()
    if not interface:
        raise HTTPException(404, "Interface not found")

    device_result = await db.execute(select(Device).where(Device.id == interface.device_id))
    device = device_result.scalar_one_or_none()
    if not device or not device.management_ip:
        raise HTTPException(400, "Equipamento sem IP de gerência")

    target = await _snmp_target(db, community=community)
    rows = await snmp_interfaces_for_host(str(device.management_ip), target)
    row = next((r for r in rows if r.get("name") == interface.name), None)
    if row:
        for field in ("type", "enabled", "mtu", "mac_address", "speed"):
            if row.get(field) is not None and hasattr(interface, field):
                setattr(interface, field, row[field])
        interface.last_sync = func.now()
        await db.commit()
        return {"status": "synced", "data": row}
    return {"status": "error", "error": "Interface não encontrada via SNMP"}


@router.post("/monitor/collect")
async def collect_monitored_interfaces(db: AsyncSession = Depends(get_db_session)):
    """Trigger an immediate SNMP collection for all monitored interfaces."""
    collected = await collect_all_monitored()
    return {"status": "ok", "collected": collected}


@router.post("/{interface_id}/monitor")
async def toggle_interface_monitoring(
    interface_id: UUID,
    body: Optional[MonitorIn] = None,
    db: AsyncSession = Depends(get_db_session),
):
    """Enable/disable monitoring of an interface and take an initial SNMP sample."""
    result = await db.execute(select(Interface).where(Interface.id == interface_id))
    interface = result.scalar_one_or_none()
    if not interface:
        raise HTTPException(404, "Interface não encontrada")

    desired = body.monitored if body and body.monitored is not None else not interface.monitored
    interface.monitored = desired
    if not desired:
        await db.commit()
        return {"status": "ok", "monitored": False}

    device = (await db.execute(select(Device).where(Device.id == interface.device_id))).scalar_one_or_none()
    if not device or not device.management_ip:
        await db.commit()
        return {"status": "error", "monitored": True, "error": "Equipamento sem IP de gerência"}

    target = await snmp_target_for(db, community=body.community if body else None)
    sample = await collect_interface_metrics(db, interface, device, target)
    await db.commit()
    return {
        "status": sample["status"],
        "monitored": True,
        "metrics": sample.get("metrics"),
        "error": sample.get("error"),
    }


@router.post("/bulk-sync")
async def bulk_sync_interfaces(
    device_id: UUID,
    community: Optional[str] = None,
    username: Optional[str] = None,
    password: Optional[str] = None,
    api_port: Optional[int] = None,
    db: AsyncSession = Depends(get_db_session),
):
    """Sync all interfaces for a device (SNMP first, MikroTik REST fallback)."""
    device_result = await db.execute(select(Device).where(Device.id == device_id))
    device = device_result.scalar_one_or_none()
    if not device:
        raise HTTPException(404, "Device not found")
    if not device.management_ip:
        raise HTTPException(400, "Cadastre o IP de gerência do equipamento")

    # 1) SNMP works for any SNMP-enabled device without needing device credentials
    target = await _snmp_target(db, community=community)
    if api_port:
        target.port = api_port
    rows = await snmp_interfaces_for_host(str(device.management_ip), target)
    if rows:
        _SNMP_FAIL_CACHE.pop(str(device.id), None)
        count = await _upsert_interfaces(db, device.id, rows)
        return {"status": "synced", "count": count, "source": "snmp"}

    _SNMP_FAIL_CACHE[str(device.id)] = time.monotonic()

    # 2) Optional MikroTik REST API fallback (requires explicit credentials)
    if device.platform == "routeros" and username and password:
        try:
            async with MikroTikClient(
                host=str(device.management_ip),
                username=username,
                password=password,
                api_port=api_port,
            ) as mtk:
                interfaces_data = await mtk.get_interfaces()
            rest_rows = [{
                "name": i.get("name"),
                "type": _map_mikrotik_type(i.get("type", "ether")).value,
                "enabled": not i.get("disabled", False),
                "mtu": i.get("mtu", 1500),
                "mac_address": i.get("mac-address"),
                "speed": i.get("speed"),
            } for i in interfaces_data if i.get("name")]
            count = await _upsert_interfaces(db, device.id, rest_rows)
            return {"status": "synced", "count": count, "source": "mikrotik_rest"}
        except Exception as e:  # noqa: BLE001
            return {"status": "error", "error": f"SNMP e MikroTik REST falharam: {e}"}

    return {"status": "error", "error": "SNMP não respondeu. Informe a community SNMP ou credenciais MikroTik REST."}


def _map_mikrotik_type(mt_type: str) -> InterfaceType:
    """Map MikroTik interface type to our enum."""
    mapping = {
        "ether": InterfaceType.ETHERNET,
        "sfp": InterfaceType.SFP,
        "sfp-sfpplus": InterfaceType.SFP_PLUS,
        "wlan": InterfaceType.WIRELESS,
        "bridge": InterfaceType.BRIDGE,
        "vlan": InterfaceType.VLAN,
        "pppoe": InterfaceType.PPPOE,
        "ppp": InterfaceType.PPP,
        "eoip": InterfaceType.EOIP,
        "gre": InterfaceType.GRE,
        "vxlan": InterfaceType.VXLAN,
    }
    return mapping.get(mt_type, InterfaceType.OTHER)
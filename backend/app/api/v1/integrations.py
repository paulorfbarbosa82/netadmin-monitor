"""
NetAdmin Monitor - Integrations API
"""
from typing import List, Optional
from uuid import UUID
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query, BackgroundTasks
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db_session
from app.models.integrations import (
    Source, SyncJob, EntityMapping, BeeswebClient, MikroTikSession, OltOnu, TopologyLink,
    IntegrationType, IntegrationStatus, SyncStatus, SyncTrigger
)
from app.models.audit import SystemSetting
from app.models.inventory import Device
from app.integrations.zabbix_client import ZabbixClient
from app.integrations.netbox_client import NetBoxClient
from app.integrations.mikrotik_client import MikroTikClient
from app.integrations.beesweb_client import BeeswebClient as BeeswebAPIClient
from app.integrations.unifi_client import UniFiClient, UnifiAuthError
from app.integrations.olt_clients import OLTClientFactory

router = APIRouter()


# ============================================================
# Schemas
# ============================================================

from pydantic import BaseModel, ConfigDict


class SourceCreate(BaseModel):
    name: str
    slug: str
    type: IntegrationType
    base_url: Optional[str] = None
    api_endpoint: Optional[str] = None
    auth_type: str = "token"
    credentials: dict = {}
    config: dict = {}
    sync_enabled: bool = True
    sync_interval_minutes: int = 60


class SourceResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    
    id: UUID
    name: str
    slug: str
    type: IntegrationType
    status: IntegrationStatus
    sync_enabled: bool
    last_sync: Optional[datetime]
    last_sync_status: SyncStatus
    created_at: datetime


class SyncJobResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    
    id: UUID
    source_id: UUID
    job_type: str
    trigger: SyncTrigger
    status: SyncStatus
    total_items: int
    processed_items: int
    created_items: int
    updated_items: int
    error_items: int
    started_at: Optional[datetime]
    completed_at: Optional[datetime]


class BeeswebClientResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    
    id: UUID
    source_id: UUID
    beesweb_client_id: int
    name: Optional[str]
    document: Optional[str]
    contract_status: Optional[str]
    connection_status: Optional[str]
    pppoe_username: Optional[str]
    onu_serial: Optional[str]


class NotificationSettingsPayload(BaseModel):
    discord: dict = {}
    telegram: dict = {}
    hermes_agent: dict = {}
    claude: dict = {}


NOTIFICATION_SETTING_KEYS = {
    "discord": "integrations.discord",
    "telegram": "integrations.telegram",
    "hermes_agent": "integrations.hermes_agent",
    "claude": "integrations.claude",
}

NOTIFICATION_DEFAULTS = {
    "discord": {"enabled": False, "webhook_url": "", "username": "NetAdmin Monitor", "avatar_url": ""},
    "telegram": {"enabled": False, "bot_token": "", "chat_id": "", "api_base_url": "https://api.telegram.org"},
    "hermes_agent": {"enabled": False, "base_url": "", "api_key": "", "agent_id": "", "webhook_secret": ""},
    "claude": {"enabled": False, "api_key": "", "model": "claude-sonnet-4-20250514", "base_url": "https://api.anthropic.com", "max_tokens": 1024},
}

SECRET_FIELDS = {"webhook_url", "bot_token", "api_key", "webhook_secret"}


def _mask_secret(value: Optional[str]) -> str:
    if not value:
        return ""
    value = str(value)
    if len(value) <= 8:
        return "*" * len(value)
    return f"{value[:4]}...{value[-4:]}"


def _mask_settings_payload(data: dict) -> dict:
    masked = {}
    for name, cfg in data.items():
        cfg = dict(cfg or {})
        out = {}
        for k, v in cfg.items():
            if k in SECRET_FIELDS and isinstance(v, str) and v:
                out[k] = _mask_secret(v)
                out[f"{k}_configured"] = True
            else:
                out[k] = v
                if k in SECRET_FIELDS:
                    out[f"{k}_configured"] = False
        masked[name] = out
    return masked


def _merge_defaults(name: str, value: dict | None) -> dict:
    base = dict(NOTIFICATION_DEFAULTS.get(name, {}))
    if isinstance(value, dict):
        base.update(value)
    return base



# ============================================================
# Routes - Notification / Agent Integrations
# ============================================================


@router.get("/notifications/settings")
async def get_notification_settings(db: AsyncSession = Depends(get_db_session)):
    """Get Discord/Telegram/Hermes/Claude integration settings (secrets masked)."""
    result = await db.execute(select(SystemSetting).where(SystemSetting.key.in_(list(NOTIFICATION_SETTING_KEYS.values()))))
    rows = {row.key: row for row in result.scalars().all()}
    data = {}
    for name, key in NOTIFICATION_SETTING_KEYS.items():
        row = rows.get(key)
        value = row.value if row and isinstance(row.value, dict) else {}
        data[name] = _merge_defaults(name, value)
    return {"settings": _mask_settings_payload(data)}


@router.put("/notifications/settings")
async def update_notification_settings(payload: NotificationSettingsPayload, db: AsyncSession = Depends(get_db_session)):
    """Create/update Discord/Telegram/Hermes/Claude integration settings."""
    incoming = payload.model_dump()
    result = await db.execute(select(SystemSetting).where(SystemSetting.key.in_(list(NOTIFICATION_SETTING_KEYS.values()))))
    rows = {row.key: row for row in result.scalars().all()}

    saved = {}
    for name, key in NOTIFICATION_SETTING_KEYS.items():
        current = rows.get(key)
        current_value = current.value if current and isinstance(current.value, dict) else {}
        merged = _merge_defaults(name, current_value)
        changes = incoming.get(name) or {}
        for field, value in changes.items():
            if field in SECRET_FIELDS:
                if value is None:
                    continue
                if isinstance(value, str):
                    if value == "" or "..." in value:
                        continue
                merged[field] = value
            else:
                merged[field] = value

        if current:
            current.value = merged
            current.category = "integrations"
            current.is_secret = True
            current.description = current.description or f"Configuração da integração {name}"
        else:
            db.add(SystemSetting(
                key=key,
                value=merged,
                description=f"Configuração da integração {name}",
                is_secret=True,
                category="integrations",
            ))
        saved[name] = merged

    await db.commit()
    return {"settings": _mask_settings_payload(saved), "saved": True}


# ============================================================
# Routes - Sources
# ============================================================

@router.get("/sources", response_model=List[SourceResponse])
async def list_sources(
    type: Optional[IntegrationType] = None,
    status: Optional[IntegrationStatus] = None,
    db: AsyncSession = Depends(get_db_session),
):
    """List integration sources."""
    stmt = select(Source).order_by(Source.name)
    if type:
        stmt = stmt.where(Source.type == type)
    if status:
        stmt = stmt.where(Source.status == status)
    result = await db.execute(stmt)
    return [SourceResponse.model_validate(s) for s in result.scalars().all()]


@router.post("/sources", response_model=SourceResponse, status_code=201)
async def create_source(
    source: SourceCreate,
    db: AsyncSession = Depends(get_db_session),
):
    """Create integration source."""
    db_source = Source(**source.model_dump())
    db.add(db_source)
    await db.commit()
    await db.refresh(db_source)
    return SourceResponse.model_validate(db_source)


@router.get("/sources/{source_id}", response_model=SourceResponse)
async def get_source(
    source_id: UUID,
    db: AsyncSession = Depends(get_db_session),
):
    """Get integration source."""
    result = await db.execute(select(Source).where(Source.id == source_id))
    source = result.scalar_one_or_none()
    if not source:
        raise HTTPException(404, "Source not found")
    return SourceResponse.model_validate(source)


@router.post("/sources/{source_id}/test")
async def test_source_connection(
    source_id: UUID,
    db: AsyncSession = Depends(get_db_session),
):
    """Test connection to integration source."""
    result = await db.execute(select(Source).where(Source.id == source_id))
    source = result.scalar_one_or_none()
    if not source:
        raise HTTPException(404, "Source not found")
        
    try:
        if source.type == IntegrationType.ZABBIX:
            async with ZabbixClient(
                url=source.base_url or source.api_endpoint,
                token=source.credentials.get("token"),
                user=source.credentials.get("user"),
                password=source.credentials.get("password"),
            ) as client:
                await client.get_hosts(filter_={"host": "test"}, limit=1)
                
        elif source.type == IntegrationType.NETBOX:
            async with NetBoxClient(
                url=source.base_url,
                token=source.credentials.get("token"),
            ) as client:
                client.get_version()
                
        elif source.type == IntegrationType.MIKROTIK:
            async with MikroTikClient(
                host=source.base_url.replace("https://", "").replace("http://", "").split(":")[0],
                username=source.credentials.get("username", "admin"),
                password=source.credentials.get("password"),
            ) as client:
                await client.get_system_resource()
                
        elif source.type == IntegrationType.BEESWEB:
            async with BeeswebAPIClient(
                base_url=source.base_url,
                api_url=source.api_endpoint,
                token=source.credentials.get("token"),
            ) as client:
                await client.get_online_clients()

        elif source.type == IntegrationType.UNIFI:
            username = (source.credentials or {}).get("username")
            password = (source.credentials or {}).get("password")
            if not username or not password:
                return {"status": "failed", "error": "Informe usuário e senha da conta de gerência UniFi (em credenciais)."}
            site = str((source.config or {}).get("site") or "default")
            verify_ssl_raw = (source.config or {}).get("verify_ssl", False)
            verify_ssl = str(verify_ssl_raw).lower() in ("1", "true", "yes", "on") if not isinstance(verify_ssl_raw, bool) else verify_ssl_raw
            async with UniFiClient(
                base_url=source.base_url or source.api_endpoint or "",
                username=username,
                password=password,
                site=site,
                verify_ssl=verify_ssl,
            ) as client:
                self_info = await client.get_self()
                health = await client.get_health()
                devices = await client.get_devices()
            name = None
            if isinstance(self_info, dict):
                name = self_info.get("name") or self_info.get("username")
                data = self_info.get("data")
                if not name and isinstance(data, dict):
                    name = data.get("username") or data.get("name")
            subsystems = []
            for item in (health or []):
                if isinstance(item, dict) and item.get("subsystem"):
                    subsystems.append(item.get("subsystem"))
            source.last_sync_stats = {
                "unifi_user": name,
                "site": site,
                "subsystems": subsystems,
                "devices": len(devices or []),
            }
                
        else:
            return {"status": "unknown_type", "message": f"No test implemented for {source.type}"}
            
        # Update source status
        source.status = IntegrationStatus.ACTIVE
        source.last_sync = datetime.utcnow()
        source.last_sync_status = SyncStatus.SUCCESS
        await db.commit()
        
        return {"status": "connected", "source": source.name}
        
    except Exception as e:
        source.status = IntegrationStatus.ERROR
        source.last_sync_status = SyncStatus.FAILED
        source.last_sync_error = str(e)
        await db.commit()
        return {"status": "failed", "error": str(e)}


# ============================================================
# Routes - Sync Jobs
# ============================================================

@router.get("/sources/{source_id}/sync-jobs", response_model=List[SyncJobResponse])
async def list_sync_jobs(
    source_id: UUID,
    status: Optional[SyncStatus] = None,
    limit: int = Query(50, le=200),
    db: AsyncSession = Depends(get_db_session),
):
    """List sync jobs for a source."""
    stmt = select(SyncJob).where(SyncJob.source_id == source_id).order_by(SyncJob.created_at.desc()).limit(limit)
    if status:
        stmt = stmt.where(SyncJob.status == status)
    result = await db.execute(stmt)
    return [SyncJobResponse.model_validate(j) for j in result.scalars().all()]


@router.post("/sources/{source_id}/sync")
async def trigger_sync(
    source_id: UUID,
    job_type: str = "full",
    background_tasks: BackgroundTasks = None,
    db: AsyncSession = Depends(get_db_session),
):
    """Trigger manual sync for a source."""
    result = await db.execute(select(Source).where(Source.id == source_id))
    source = result.scalar_one_or_none()
    if not source:
        raise HTTPException(404, "Source not found")
        
    # Create sync job
    sync_job = SyncJob(
        source_id=source_id,
        job_type=job_type,
        trigger=SyncTrigger.MANUAL,
        status=SyncStatus.PENDING,
        triggered_by="api",
    )
    db.add(sync_job)
    await db.commit()
    await db.refresh(sync_job)
    
    # Queue background task
    if background_tasks:
        background_tasks.add_task(_run_sync_job, sync_job.id)
        
    return {"sync_job_id": str(sync_job.id), "status": "queued"}


async def _run_sync_job(sync_job_id: UUID):
    """Background task to run sync job."""
    from app.core.database import db
    
    async with db.session() as session:
        result = await session.execute(select(SyncJob).where(SyncJob.id == sync_job_id))
        sync_job = result.scalar_one_or_none()
        if not sync_job:
            return
            
        sync_job.status = SyncStatus.PENDING
        sync_job.started_at = datetime.utcnow()
        await session.commit()
        
        # Get source
        source_result = await session.execute(select(Source).where(Source.id == sync_job.source_id))
        source = source_result.scalar_one_or_none()
        if not source:
            sync_job.status = SyncStatus.FAILED
            sync_job.error = "Source not found"
            await session.commit()
            return
            
        try:
            if source.type == IntegrationType.ZABBIX:
                await _sync_zabbix(session, sync_job, source)
            elif source.type == IntegrationType.NETBOX:
                await _sync_netbox(session, sync_job, source)
            elif source.type == IntegrationType.MIKROTIK:
                await _sync_mikrotik(session, sync_job, source)
            elif source.type == IntegrationType.BEESWEB:
                await _sync_beesweb(session, sync_job, source)
            elif source.type == IntegrationType.UNIFI:
                await _sync_unifi(session, sync_job, source)
                
            sync_job.status = SyncStatus.SUCCESS
            sync_job.completed_at = datetime.utcnow()
            
        except Exception as e:
            sync_job.status = SyncStatus.FAILED
            sync_job.error = str(e)
            
        await session.commit()


async def _sync_zabbix(session, sync_job: SyncJob, source: Source):
    """Sync devices with Zabbix."""
    async with ZabbixClient(
        url=source.base_url or source.api_endpoint,
        token=source.credentials.get("token"),
    ) as zbx:
        # Get all hosts from Zabbix
        hosts = await zbx.get_hosts()
        sync_job.total_items = len(hosts)
        
        for host in hosts:
            sync_job.processed_items += 1
            
            # Find or create device mapping
            hostid = host.get("hostid")
            hostname = host.get("host")
            
            mapping_result = await session.execute(
                select(EntityMapping).where(
                    EntityMapping.source_id == source.id,
                    EntityMapping.entity_type == "device",
                    EntityMapping.external_id == hostid,
                )
            )
            mapping = mapping_result.scalar_one_or_none()
            
            if mapping:
                # Update existing
                mapping.last_synced = datetime.utcnow()
                sync_job.updated_items += 1
            else:
                # Try to find device by name
                dev_result = await session.execute(
                    select(Device).where(Device.name == hostname)
                )
                device = dev_result.scalar_one_or_none()
                
                if device:
                    # Create mapping
                    mapping = EntityMapping(
                        source_id=source.id,
                        entity_type="device",
                        entity_id=device.id,
                        external_id=hostid,
                        external_type="host",
                        external_data=host,
                        mapping_method="auto",
                    )
                    session.add(mapping)
                    device.zabbix_hostid = hostid
                    sync_job.created_items += 1
                    
        sync_job.stats = {"hosts_synced": sync_job.processed_items}


async def _sync_netbox(session, sync_job: SyncJob, source: Source):
    """Sync devices with NetBox."""
    async with NetBoxClient(
        url=source.base_url,
        token=source.credentials.get("token"),
    ) as nb:
        devices = nb.get_devices()
        sync_job.total_items = len(devices)
        
        for nb_device in devices:
            sync_job.processed_items += 1
            
            # Create or update mapping
            mapping = EntityMapping(
                source_id=source.id,
                entity_type="device",
                entity_id=nb_device.get("id"),  # This would need local device ID
                external_id=str(nb_device.get("id")),
                external_type="device",
                external_data=nb_device,
                mapping_method="auto",
            )
            session.add(mapping)
            sync_job.created_items += 1


async def _sync_mikrotik(session, sync_job: SyncJob, source: Source):
    """Sync with MikroTik device."""
    async with MikroTikClient(
        host=source.base_url,
        username=source.credentials.get("username", "admin"),
        password=source.credentials.get("password"),
    ) as mtk:
        # Get interfaces, IPs, etc.
        interfaces = await mtk.get_interfaces()
        sync_job.stats = {"interfaces": len(interfaces)}


async def _sync_beesweb(session, sync_job: SyncJob, source: Source):
    """Sync with Beesweb."""
    async with BeeswebAPIClient(
        base_url=source.base_url,
        api_url=source.api_endpoint,
        token=source.credentials.get("token"),
    ) as bw:
        clients = await bw.get_online_clients()
        sync_job.total_items = len(clients)
        sync_job.stats = {"online_clients": len(clients)}


def _source_credential(source: Source, key: str) -> Optional[str]:
    """Read a credential from a source, whether it is a dict or already decoded JSON."""
    creds = source.credentials or {}
    value = creds.get(key) if isinstance(creds, dict) else None
    return str(value) if value is not None and value != "" else None


def _source_config_bool(source: Source, key: str, default: bool = False) -> bool:
    cfg = source.config or {}
    value = cfg.get(key, default) if isinstance(cfg, dict) else default
    if isinstance(value, bool):
        return value
    return str(value).lower() in ("1", "true", "yes", "on")


def _unifi_client_from_source(source: Source) -> UniFiClient:
    username = _source_credential(source, "username")
    password = _source_credential(source, "password")
    if not username or not password:
        raise ValueError("Credenciais UniFi incompletas: informe usuário e senha")
    config = source.config if isinstance(source.config, dict) else {}
    return UniFiClient(
        base_url=source.base_url or source.api_endpoint or "",
        username=username,
        password=password,
        site=str(config.get("site") or "default"),
        verify_ssl=_source_config_bool(source, "verify_ssl", False),
    )


async def _sync_unifi(session, sync_job: SyncJob, source: Source):
    """Discover UniFi devices/clients and map known devices by name or MAC."""
    async with _unifi_client_from_source(source) as client:
        devices = await client.get_devices()
        clients = await client.get_clients()
        health = await client.get_health()
        sysinfo = await client.get_sysinfo()

    devices = devices or []
    clients = clients or []
    subsystems = [item.get("subsystem") for item in health if isinstance(item, dict) and item.get("subsystem")]
    sync_job.total_items = len(devices)
    sync_job.processed_items = len(devices)
    sync_job.stats = {
        "devices": len(devices),
        "clients": len(clients),
        "subsystems": subsystems,
        "site": (source.config or {}).get("site", "default") if isinstance(source.config, dict) else "default",
        "console": sysinfo.get("name") or sysinfo.get("hostname") if isinstance(sysinfo, dict) else None,
    }

    # Map only devices that already exist in the inventory (by name, IP or MAC-like key).
    for item in devices:
        if not isinstance(item, dict):
            continue
        external_id = str(item.get("_id") or item.get("device_id") or item.get("mac") or item.get("name") or "")
        if not external_id:
            continue
        name = item.get("name")
        ip = item.get("ip") or item.get("lan_ipaddr")
        mac = item.get("mac")
        device = None
        if name:
            device = (await session.execute(select(Device).where(func.lower(Device.name) == str(name).lower()))).scalar_one_or_none()
        if device is None and ip:
            device = (await session.execute(select(Device).where(Device.management_ip == ip))).scalar_one_or_none()
        if device is None:
            continue
        mapping = (await session.execute(
            select(EntityMapping).where(
                EntityMapping.source_id == source.id,
                EntityMapping.entity_type == "device",
                EntityMapping.external_id == external_id,
            )
        )).scalar_one_or_none()
        if mapping:
            mapping.last_synced = datetime.utcnow()
            mapping.external_data = item
            sync_job.updated_items += 1
        else:
            session.add(EntityMapping(
                source_id=source.id,
                entity_type="device",
                entity_id=device.id,
                external_id=external_id,
                external_type="unifi_device",
                external_data=item,
                mapping_method="auto",
                last_synced=datetime.utcnow(),
            ))
            sync_job.created_items += 1
        if mac and not device.management_ip and ip:
            device.management_ip = ip


# ============================================================
# Routes - Beesweb Clients
# ============================================================

@router.get("/beesweb/clients", response_model=List[BeeswebClientResponse])
async def list_beesweb_clients(
    source_id: UUID,
    status: Optional[str] = None,
    search: Optional[str] = None,
    limit: int = Query(100, le=500),
    db: AsyncSession = Depends(get_db_session),
):
    """List Beesweb clients."""
    stmt = select(BeeswebClient).where(BeeswebClient.source_id == source_id).limit(limit)
    if status:
        stmt = stmt.where(BeeswebClient.connection_status == status)
    if search:
        stmt = stmt.where(
            BeeswebClient.name.ilike(f"%{search}%") |
            BeeswebClient.pppoe_username.ilike(f"%{search}%") |
            BeeswebClient.onu_serial.ilike(f"%{search}%")
        )
    result = await db.execute(stmt)
    return [BeeswebClientResponse.model_validate(c) for c in result.scalars().all()]


# ============================================================
# Routes - MikroTik Sessions
# ============================================================

@router.get("/mikrotik/sessions")
async def list_mikrotik_sessions(
    device_id: UUID,
    service: Optional[str] = None,
    limit: int = Query(100, le=500),
    db: AsyncSession = Depends(get_db_session),
):
    """List active MikroTik PPPoE/Hotspot sessions."""
    stmt = select(MikroTikSession).where(MikroTikSession.device_id == device_id)
    if service:
        stmt = stmt.where(MikroTikSession.service == service)
    stmt = stmt.order_by(MikroTikSession.last_update.desc()).limit(limit)
    result = await db.execute(stmt)
    return [
        {
            "username": s.username,
            "service": s.service,
            "ip": str(s.ip) if s.ip else None,
            "caller_id": str(s.caller_id) if s.caller_id else None,
            "uptime": str(s.uptime) if s.uptime else None,
            "bytes_in": s.bytes_in,
            "bytes_out": s.bytes_out,
            "status": s.status,
        }
        for s in result.scalars().all()
    ]


# ============================================================
# Routes - OLT ONUs
# ============================================================

@router.get("/olt/onus")
async def list_olt_onus(
    source_id: UUID,
    status: Optional[str] = None,
    pon_port: Optional[str] = None,
    limit: int = Query(200, le=1000),
    db: AsyncSession = Depends(get_db_session),
):
    """List ONUs on OLT."""
    stmt = select(OltOnu).where(OltOnu.source_id == source_id)
    if status:
        stmt = stmt.where(OltOnu.status == status)
    if pon_port:
        stmt = stmt.where(OltOnu.pon_port == pon_port)
    stmt = stmt.order_by(OltOnu.pon_port, OltOnu.onu_id).limit(limit)
    result = await db.execute(stmt)
    return [
        {
            "pon_port": o.pon_port,
            "onu_id": o.onu_id,
            "serial_number": o.serial_number,
            "status": o.status,
            "auth_status": o.auth_status,
            "rx_power": o.rx_power,
            "tx_power": o.tx_power,
            "profile_name": o.profile_name,
            "ctag": o.ctag,
            "stag": o.stag,
        }
        for o in result.scalars().all()
    ]


@router.post("/olt/onus/authorize")
async def authorize_onu(
    source_id: UUID,
    pon_port: str,
    onu_id: int,
    serial_number: str,
    profile: str,
    vlan: int,
    description: str = None,
    db: AsyncSession = Depends(get_db_session),
):
    """Authorize ONU on OLT."""
    result = await db.execute(select(Source).where(Source.id == source_id))
    source = result.scalar_one_or_none()
    if not source:
        raise HTTPException(404, "Source not found")
        
    if source.type not in [IntegrationType.HUAWEI_OLT, IntegrationType.FIBERHOME_OLT, IntegrationType.INTELBRAS_OLT]:
        raise HTTPException(400, "Source is not an OLT")
        
    client = OLTClientFactory.create(
        vendor=source.type.value.replace("_olt", ""),
        host=source.base_url,
        username=source.credentials.get("username"),
        password=source.credentials.get("password"),
    )
    
    async with client:
        success = await client.authorize_onu(pon_port, onu_id, serial_number, profile, vlan, description)
        
    if success:
        # Update/create ONU record
        onu_result = await db.execute(
            select(OltOnu).where(
                OltOnu.source_id == source_id,
                OltOnu.pon_port == pon_port,
                OltOnu.onu_id == onu_id,
            )
        )
        onu = onu_result.scalar_one_or_none()
        
        if onu:
            onu.auth_status = "authorized"
            onu.serial_number = serial_number
            onu.profile_name = profile
            onu.ctag = vlan
        else:
            onu = OltOnu(
                source_id=source_id,
                pon_port=pon_port,
                onu_id=onu_id,
                serial_number=serial_number,
                auth_status="authorized",
                profile_name=profile,
                ctag=vlan,
            )
            db.add(onu)
            
        await db.commit()
        
    return {"success": success}
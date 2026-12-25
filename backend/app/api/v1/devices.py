"""
NetAdmin Monitor - Devices API
"""
from datetime import datetime
from typing import List, Optional
from uuid import UUID

from pydantic import field_validator
from fastapi import APIRouter, Depends, HTTPException, Query, status
from typing import Literal
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.database import get_db_session
from app.core.device_access import AccessProfile, build_access_info
from app.models.inventory import Device, Site, DeviceType, DeviceRole, DeviceStatus
from app.models.integrations import Source, SyncStatus
from app.integrations.zabbix_client import ZabbixClient
from app.integrations.netbox_client import NetBoxClient
from app.integrations.mikrotik_client import MikroTikClient

router = APIRouter()


# ============================================================
# Schemas
# ============================================================

from pydantic import BaseModel, Field, ConfigDict


class SiteResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    
    id: UUID
    name: str
    slug: str
    status: str
    region: Optional[str]
    address: Optional[str]


class DeviceTypeResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    
    id: UUID
    manufacturer: str
    model: str
    slug: str
    u_height: float
    capabilities: dict


def _check_web_url(value: Optional[str]) -> Optional[str]:
    if value is None:
        return None
    value = value.strip() or None
    if value and not value.startswith(("http://", "https://")):
        raise ValueError("A URL de gerenciamento deve começar com http:// ou https://")
    return value


class DeviceAccessFields(BaseModel):
    access_profile: AccessProfile = AccessProfile.AUTO
    access_username: Optional[str] = None
    ssh_port: int = Field(22, ge=1, le=65535)
    web_scheme: Literal["http", "https"] = "https"
    web_port: Optional[int] = Field(None, ge=1, le=65535)
    web_url: Optional[str] = None
    winbox_port: int = Field(8291, ge=1, le=65535)
    rdp_port: int = Field(3389, ge=1, le=65535)

    @field_validator("web_url")
    @classmethod
    def _web_url(cls, v):
        return _check_web_url(v)


class DeviceCreate(DeviceAccessFields):
    name: str
    site_id: UUID
    device_type_id: UUID
    role: DeviceRole = DeviceRole.ROUTER
    status: DeviceStatus = DeviceStatus.ACTIVE
    management_ip: Optional[str] = None
    management_port: int = 22
    management_protocol: str = "ssh"
    platform: Optional[str] = None
    serial_number: Optional[str] = None
    asset_tag: Optional[str] = None
    rack_id: Optional[UUID] = None
    position: Optional[float] = None
    face: str = "front"
    asn: Optional[int] = None
    loopback_ip: Optional[str] = None
    router_id: Optional[str] = None
    custom_fields: dict = {}
    tags: List[str] = []
    description: Optional[str] = None


class DeviceUpdate(BaseModel):
    name: Optional[str] = None
    role: Optional[DeviceRole] = None
    status: Optional[DeviceStatus] = None
    management_ip: Optional[str] = None
    management_port: Optional[int] = None
    management_protocol: Optional[str] = None
    platform: Optional[str] = None
    version: Optional[str] = None
    serial_number: Optional[str] = None
    asset_tag: Optional[str] = None
    rack_id: Optional[UUID] = None
    position: Optional[float] = None
    face: Optional[str] = None
    asn: Optional[int] = None
    loopback_ip: Optional[str] = None
    router_id: Optional[str] = None
    custom_fields: Optional[dict] = None
    tags: Optional[List[str]] = None
    description: Optional[str] = None
    access_profile: Optional[AccessProfile] = None
    access_username: Optional[str] = None
    ssh_port: Optional[int] = Field(None, ge=1, le=65535)
    web_scheme: Optional[Literal["http", "https"]] = None
    web_port: Optional[int] = Field(None, ge=1, le=65535)
    web_url: Optional[str] = None
    winbox_port: Optional[int] = Field(None, ge=1, le=65535)
    rdp_port: Optional[int] = Field(None, ge=1, le=65535)

    @field_validator("web_url")
    @classmethod
    def _web_url(cls, v):
        return _check_web_url(v)


class DeviceResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    
    id: UUID
    name: str
    slug: Optional[str]
    site_id: UUID
    device_type_id: UUID
    role: DeviceRole
    status: DeviceStatus
    management_ip: Optional[str]
    management_port: int
    management_protocol: str
    access_profile: str = "auto"
    access_username: Optional[str] = None
    ssh_port: int = 22
    web_scheme: str = "https"
    web_port: Optional[int] = None
    web_url: Optional[str] = None
    winbox_port: int = 8291
    rdp_port: int = 3389
    platform: Optional[str]
    version: Optional[str]
    serial_number: Optional[str]
    asset_tag: Optional[str]
    netbox_id: Optional[int]
    zabbix_hostid: Optional[str]
    last_sync: Optional[datetime] = None
    sync_status: SyncStatus
    tags: List[str] = []
    created_at: datetime
    updated_at: datetime

    @field_validator("management_ip", mode="before")
    @classmethod
    def _ip_to_str(cls, v):
        return None if v is None else str(v)

    @field_validator("tags", mode="before")
    @classmethod
    def _tags_default(cls, v):
        return v or []


class DeviceDetailResponse(DeviceResponse):
    site: Optional[SiteResponse] = None
    device_type: Optional[DeviceTypeResponse] = None
    interfaces_count: int = 0


class DeviceListResponse(BaseModel):
    items: List[DeviceResponse]
    total: int
    page: int
    page_size: int


# ============================================================
# Routes
# ============================================================

@router.get("", response_model=DeviceListResponse)
async def list_devices(
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    site_id: Optional[UUID] = None,
    device_type_id: Optional[UUID] = None,
    role: Optional[DeviceRole] = None,
    status: Optional[DeviceStatus] = None,
    search: Optional[str] = None,
    db: AsyncSession = Depends(get_db_session),
):
    """List devices with filtering and pagination."""
    query = select(Device)
    
    if site_id:
        query = query.where(Device.site_id == site_id)
    if device_type_id:
        query = query.where(Device.device_type_id == device_type_id)
    if role:
        query = query.where(Device.role == role)
    if status:
        query = query.where(Device.status == status)
    if search:
        query = query.where(
            Device.name.ilike(f"%{search}%") |
            Device.slug.ilike(f"%{search}%") |
            Device.management_ip.ilike(f"%{search}%")
        )
        
    # Count total
    count_query = select(func.count()).select_from(query.subquery())
    total = await db.scalar(count_query)
    
    # Paginate
    query = query.order_by(Device.name).offset((page - 1) * page_size).limit(page_size)
    result = await db.execute(query)
    devices = result.scalars().all()
    
    return DeviceListResponse(
        items=[DeviceResponse.model_validate(d) for d in devices],
        total=total,
        page=page,
        page_size=page_size,
    )


@router.get("/{device_id}", response_model=DeviceDetailResponse)
async def get_device(
    device_id: UUID,
    db: AsyncSession = Depends(get_db_session),
):
    """Get device by ID with details."""
    result = await db.execute(select(Device).where(Device.id == device_id))
    device = result.scalar_one_or_none()
    
    if not device:
        raise HTTPException(status_code=404, detail="Device not found")
        
    # Get related data
    from app.models.inventory import Interface
    from app.models.inventory import Site as SiteModel, DeviceType as DeviceTypeModel
    
    site_result = await db.execute(select(SiteModel).where(SiteModel.id == device.site_id))
    site = site_result.scalar_one_or_none()
    
    type_result = await db.execute(select(DeviceTypeModel).where(DeviceTypeModel.id == device.device_type_id))
    device_type = type_result.scalar_one_or_none()
    
    iface_count = await db.scalar(
        select(func.count(Interface.id)).where(Interface.device_id == device.id)
    )
    
    response = DeviceDetailResponse.model_validate(device)
    if site:
        response.site = SiteResponse.model_validate(site)
    if device_type:
        response.device_type = DeviceTypeResponse.model_validate(device_type)
    response.interfaces_count = iface_count or 0
    
    return response


@router.post("", response_model=DeviceResponse, status_code=status.HTTP_201_CREATED)
async def create_device(
    device: DeviceCreate,
    db: AsyncSession = Depends(get_db_session),
):
    """Create new device."""
    # Verify site exists
    site_result = await db.execute(select(Site).where(Site.id == device.site_id))
    if not site_result.scalar_one_or_none():
        raise HTTPException(status_code=400, detail="Site not found")
        
    # Verify device type exists
    type_result = await db.execute(select(DeviceType).where(DeviceType.id == device.device_type_id))
    if not type_result.scalar_one_or_none():
        raise HTTPException(status_code=400, detail="Device type not found")
        
    # Generate slug from name
    import re
    slug = re.sub(r'[^a-z0-9]+', '-', device.name.lower()).strip('-')
    # Ensure unique within site
    base_slug = slug
    counter = 1
    while True:
        existing = await db.execute(
            select(Device).where(Device.site_id == device.site_id, Device.slug == slug)
        )
        if not existing.scalar_one_or_none():
            break
        slug = f"{base_slug}-{counter}"
        counter += 1
        
    db_device = Device(**device.model_dump(), slug=slug)
    db.add(db_device)
    await db.commit()
    await db.refresh(db_device)
    
    return DeviceResponse.model_validate(db_device)


@router.patch("/{device_id}", response_model=DeviceResponse)
async def update_device(
    device_id: UUID,
    device_update: DeviceUpdate,
    db: AsyncSession = Depends(get_db_session),
):
    """Update device."""
    result = await db.execute(select(Device).where(Device.id == device_id))
    device = result.scalar_one_or_none()
    
    if not device:
        raise HTTPException(status_code=404, detail="Device not found")
        
    update_data = device_update.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(device, field, value)
        
    await db.commit()
    await db.refresh(device)
    
    return DeviceResponse.model_validate(device)


@router.delete("/{device_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_device(
    device_id: UUID,
    db: AsyncSession = Depends(get_db_session),
):
    """Delete device."""
    result = await db.execute(select(Device).where(Device.id == device_id))
    device = result.scalar_one_or_none()
    
    if not device:
        raise HTTPException(status_code=404, detail="Device not found")
        
    await db.delete(device)
    await db.commit()


@router.post("/{device_id}/sync")
async def sync_device(
    device_id: UUID,
    db: AsyncSession = Depends(get_db_session),
):
    """Sync device with NetBox and Zabbix."""
    result = await db.execute(select(Device).where(Device.id == device_id))
    device = result.scalar_one_or_none()
    
    if not device:
        raise HTTPException(status_code=404, detail="Device not found")
        
    results = {}
    
    # Sync with NetBox
    if device.netbox_id:
        try:
            async with NetBoxClient() as nb:
                nb_device = nb.get_device(device.netbox_id)
                if nb_device:
                    # Update local from NetBox
                    device.version = nb_device.get("custom_fields", {}).get("version")
                    device.platform = nb_device.get("platform", {}).get("name")
                    device.serial_number = nb_device.get("serial")
                    device.asset_tag = nb_device.get("asset_tag")
                    results["netbox"] = "synced"
        except Exception as e:
            results["netbox"] = f"error: {str(e)}"
            
    # Sync with Zabbix
    if device.zabbix_hostid:
        try:
            async with ZabbixClient() as zbx:
                host = await zbx.get_hosts(filter_={"hostid": device.zabbix_hostid})
                if host:
                    h = host[0]
                    device.status = DeviceStatus.ACTIVE if h.get("status") == 0 else DeviceStatus.OFFLINE
                    results["zabbix"] = "synced"
        except Exception as e:
            results["zabbix"] = f"error: {str(e)}"
            
    # Test MikroTik connection
    if device.management_ip and device.platform == "routeros":
        try:
            async with MikroTikClient(
                host=device.management_ip,
                username="admin",  # Should come from credentials store
                password="password",
            ) as mtk:
                resource = await mtk.get_system_resource()
                device.version = resource.get("version")
                device.platform = "routeros"
                results["mikrotik"] = "connected"
        except Exception as e:
            results["mikrotik"] = f"error: {str(e)}"
            
    device.last_sync = func.now()
    device.sync_status = SyncStatus.SUCCESS
    await db.commit()
    
    return {"device_id": str(device_id), "results": results}


@router.get("/{device_id}/access")
async def get_device_access(
    device_id: UUID,
    db: AsyncSession = Depends(get_db_session),
):
    """Return detected/configured management access options for a device."""
    result = await db.execute(
        select(Device).options(selectinload(Device.device_type)).where(Device.id == device_id)
    )
    device = result.scalar_one_or_none()
    if not device:
        raise HTTPException(status_code=404, detail="Device not found")
    return build_access_info(device)


@router.get("/{device_id}/interfaces")
async def get_device_interfaces(
    device_id: UUID,
    db: AsyncSession = Depends(get_db_session),
):
    """Get interfaces for a device."""
    from app.models.inventory import Interface
    
    result = await db.execute(
        select(Interface).where(Interface.device_id == device_id).order_by(Interface.name)
    )
    interfaces = result.scalars().all()
    
    return [{"id": str(i.id), "name": i.name, "type": i.type, "enabled": i.enabled, "mac": i.mac_address} for i in interfaces]
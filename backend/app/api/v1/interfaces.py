"""
NetAdmin Monitor - Interfaces API
"""
from typing import List, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db_session
from app.models.inventory import Interface, Device, InterfaceType
from app.models.monitoring import Metric
from app.integrations.mikrotik_client import MikroTikClient

router = APIRouter()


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
    last_sync: Optional[str]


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


class InterfaceMetricsResponse(BaseModel):
    interface_id: UUID
    interface_name: str
    metrics: List[dict]


# ============================================================
# Routes
# ============================================================

@router.get("", response_model=List[InterfaceResponse])
async def list_interfaces(
    device_id: Optional[UUID] = None,
    type: Optional[InterfaceType] = None,
    enabled: Optional[bool] = None,
    vlan_id: Optional[int] = None,
    lag_id: Optional[UUID] = None,
    limit: int = Query(200, le=1000),
    db: AsyncSession = Depends(get_db_session),
):
    """List interfaces with filtering."""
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
    metric_names: List[str] = Query(["ifInOctets", "ifOutOctets", "ifInErrors", "ifOutErrors"]),
    time_from: Optional[str] = None,
    time_to: Optional[str] = None,
    limit: int = Query(500, le=2000),
    db: AsyncSession = Depends(get_db_session),
):
    """Get metrics for an interface."""
    from datetime import datetime, timedelta
    
    tf = datetime.fromisoformat(time_from) if time_from else datetime.utcnow() - timedelta(hours=1)
    tt = datetime.fromisoformat(time_to) if time_to else datetime.utcnow()
    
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
        
    return InterfaceMetricsResponse(
        interface_id=interface_id,
        interface_name="",  # Would need to fetch interface name
        metrics=list(grouped.values()),
    )


@router.post("/{interface_id}/sync")
async def sync_interface(
    interface_id: UUID,
    db: AsyncSession = Depends(get_db_session),
):
    """Sync interface with device via MikroTik API."""
    result = await db.execute(select(Interface).where(Interface.id == interface_id))
    interface = result.scalar_one_or_none()
    if not interface:
        raise HTTPException(404, "Interface not found")
        
    device_result = await db.execute(select(Device).where(Device.id == interface.device_id))
    device = device_result.scalar_one_or_none()
    if not device:
        raise HTTPException(400, "Parent device not found")
        
    if device.platform != "routeros" or not device.management_ip:
        raise HTTPException(400, "Device does not support MikroTik sync")
        
    try:
        async with MikroTikClient(
            host=device.management_ip,
            username="admin",
            password="password",
        ) as mtk:
            iface_data = await mtk.get_interface(interface.name)
            
        # Update local interface
        if iface_data:
            interface.enabled = not iface_data.get("disabled", False)
            interface.mtu = iface_data.get("mtu", interface.mtu)
            interface.mac_address = iface_data.get("mac-address")
            interface.speed = iface_data.get("speed")
            interface.duplex = iface_data.get("duplex")
            interface.last_sync = func.now()
            await db.commit()
            
        return {"status": "synced", "data": iface_data}
        
    except Exception as e:
        return {"status": "error", "error": str(e)}


@router.post("/bulk-sync")
async def bulk_sync_interfaces(
    device_id: UUID,
    db: AsyncSession = Depends(get_db_session),
):
    """Sync all interfaces for a device."""
    device_result = await db.execute(select(Device).where(Device.id == device_id))
    device = device_result.scalar_one_or_none()
    if not device:
        raise HTTPException(404, "Device not found")
        
    if device.platform != "routeros" or not device.management_ip:
        raise HTTPException(400, "Device does not support MikroTik sync")
        
    try:
        async with MikroTikClient(
            host=device.management_ip,
            username="admin",
            password="password",
        ) as mtk:
            interfaces_data = await mtk.get_interfaces()
            
        # Update local interfaces
        for iface_data in interfaces_data:
            iface_name = iface_data.get("name")
            iface_result = await db.execute(
                select(Interface).where(
                    Interface.device_id == device_id,
                    Interface.name == iface_name,
                )
            )
            interface = iface_result.scalar_one_or_none()
            
            if interface:
                interface.enabled = not iface_data.get("disabled", False)
                interface.mtu = iface_data.get("mtu", interface.mtu)
                interface.mac_address = iface_data.get("mac-address")
                interface.speed = iface_data.get("speed")
                interface.duplex = iface_data.get("duplex")
                interface.last_sync = func.now()
            else:
                # Create new interface
                new_interface = Interface(
                    device_id=device_id,
                    name=iface_name,
                    type=_map_mikrotik_type(iface_data.get("type", "ether")),
                    enabled=not iface_data.get("disabled", False),
                    mtu=iface_data.get("mtu", 1500),
                    mac_address=iface_data.get("mac-address"),
                    speed=iface_data.get("speed"),
                    duplex=iface_data.get("duplex"),
                    last_sync=func.now(),
                )
                db.add(new_interface)
                
        await db.commit()
        return {"status": "synced", "count": len(interfaces_data)}
        
    except Exception as e:
        return {"status": "error", "error": str(e)}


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
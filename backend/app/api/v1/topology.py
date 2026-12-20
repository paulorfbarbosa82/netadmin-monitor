"""
NetAdmin Monitor - Topology API
"""
from typing import List, Optional
from uuid import UUID
from datetime import datetime

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query
from sqlalchemy import select, func, or_
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db_session
from app.models.integrations import TopologyLink, EntityMapping, Source
from app.models.inventory import Device, Interface

router = APIRouter()


# ============================================================
# Schemas
# ============================================================

from pydantic import BaseModel, ConfigDict


class TopologyNode(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    
    id: UUID
    name: str
    type: str  # device, interface
    device_id: Optional[UUID]
    interface_id: Optional[UUID]
    label: str
    x: Optional[float] = None
    y: Optional[float] = None
    status: str
    data: dict = {}


class TopologyEdge(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    
    id: UUID
    source: UUID
    target: UUID
    source_interface: Optional[str] = None
    target_interface: Optional[str] = None
    protocol: str
    status: str
    data: dict = {}


class TopologyGraph(BaseModel):
    nodes: List[TopologyNode]
    edges: List[TopologyEdge]


class TopologyLinkResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    
    id: UUID
    local_device_id: UUID
    local_interface_id: Optional[UUID]
    local_interface_name: Optional[str]
    local_sys_name: Optional[str]
    remote_device_id: Optional[UUID]
    remote_interface_id: Optional[UUID]
    remote_interface_name: Optional[str]
    remote_sys_name: Optional[str]
    remote_platform: Optional[str]
    protocol: str
    status: str
    last_seen: datetime


# ============================================================
# Routes
# ============================================================

@router.get("/graph", response_model=TopologyGraph)
async def get_topology_graph(
    site_id: Optional[UUID] = None,
    device_ids: Optional[List[UUID]] = Query(None),
    protocol: Optional[str] = None,
    status: Optional[str] = "active",
    db: AsyncSession = Depends(get_db_session),
):
    """Get network topology graph for visualization."""
    
    # Build query for links
    stmt = select(TopologyLink)
    if status:
        stmt = stmt.where(TopologyLink.status == status)
    if protocol:
        stmt = stmt.where(TopologyLink.protocol == protocol)
        
    # Filter by site if provided
    if site_id:
        # Join with devices to filter by site
        from app.models.inventory import Device as DeviceModel
        stmt = stmt.join(DeviceModel, TopologyLink.local_device_id == DeviceModel.id).where(DeviceModel.site_id == site_id)
        
    # Filter by device_ids if provided
    if device_ids:
        stmt = stmt.where(
            or_(
                TopologyLink.local_device_id.in_(device_ids),
                TopologyLink.remote_device_id.in_(device_ids),
            )
        )
        
    result = await db.execute(stmt.limit(1000))
    links = result.scalars().all()
    
    # Collect unique device IDs from links
    device_ids_from_links = set()
    for link in links:
        device_ids_from_links.add(link.local_device_id)
        if link.remote_device_id:
            device_ids_from_links.add(link.remote_device_id)
            
    # Get devices
    if device_ids_from_links:
        dev_result = await db.execute(
            select(Device).where(Device.id.in_(device_ids_from_links))
        )
        devices = {d.id: d for d in dev_result.scalars().all()}
    else:
        devices = {}
        
    # Get interfaces for local and remote
    interface_ids = set()
    for link in links:
        if link.local_interface_id:
            interface_ids.add(link.local_interface_id)
        if link.remote_interface_id:
            interface_ids.add(link.remote_interface_id)
            
    interfaces = {}
    if interface_ids:
        iface_result = await db.execute(
            select(Interface).where(Interface.id.in_(interface_ids))
        )
        interfaces = {i.id: i for i in iface_result.scalars().all()}
        
    # Build nodes
    nodes = []
    for device_id, device in devices.items():
        nodes.append(TopologyNode(
            id=device.id,
            name=device.name,
            type="device",
            device_id=device.id,
            label=device.name,
            status=device.status,
            data={
                "management_ip": str(device.management_ip) if device.management_ip else None,
                "platform": device.platform,
                "role": device.role,
                "site_id": str(device.site_id),
            }
        ))
        
    # Build edges
    edges = []
    for link in links:
        local_dev = devices.get(link.local_device_id)
        remote_dev = devices.get(link.remote_device_id) if link.remote_device_id else None
        
        if not local_dev:
            continue
            
        edges.append(TopologyEdge(
            id=link.id,
            source=link.local_device_id,
            target=link.remote_device_id or link.local_device_id,
            source_interface=link.local_interface_name,
            target_interface=link.remote_interface_name,
            protocol=link.protocol,
            status=link.status,
            data={
                "local_port": link.local_port_id,
                "remote_port": link.remote_port_id,
                "local_chassis": link.local_chassis_id,
                "remote_chassis": link.remote_chassis_id,
                "remote_platform": link.remote_platform,
            }
        ))
        
    return TopologyGraph(nodes=nodes, edges=edges)


@router.get("/links", response_model=List[TopologyLinkResponse])
async def list_topology_links(
    local_device_id: Optional[UUID] = None,
    remote_device_id: Optional[UUID] = None,
    protocol: Optional[str] = None,
    status: Optional[str] = "active",
    limit: int = Query(200, le=1000),
    db: AsyncSession = Depends(get_db_session),
):
    """List topology links."""
    stmt = select(TopologyLink).order_by(TopologyLink.last_seen.desc()).limit(limit)
    
    if local_device_id:
        stmt = stmt.where(TopologyLink.local_device_id == local_device_id)
    if remote_device_id:
        stmt = stmt.where(TopologyLink.remote_device_id == remote_device_id)
    if protocol:
        stmt = stmt.where(TopologyLink.protocol == protocol)
    if status:
        stmt = stmt.where(TopologyLink.status == status)
        
    result = await db.execute(stmt)
    return [TopologyLinkResponse.model_validate(l) for l in result.scalars().all()]


@router.get("/devices/{device_id}/neighbors")
async def get_device_neighbors(
    device_id: UUID,
    db: AsyncSession = Depends(get_db_session),
):
    """Get direct neighbors of a device."""
    # Get links where device is local or remote
    stmt = select(TopologyLink).where(
        or_(
            TopologyLink.local_device_id == device_id,
            TopologyLink.remote_device_id == device_id,
        ),
        TopologyLink.status == "active",
    )
    result = await db.execute(stmt)
    links = result.scalars().all()
    
    neighbors = []
    for link in links:
        if link.local_device_id == device_id:
            # Device is local, neighbor is remote
            if link.remote_device_id:
                neighbor_result = await db.execute(
                    select(Device).where(Device.id == link.remote_device_id)
                )
                neighbor = neighbor_result.scalar_one_or_none()
                if neighbor:
                    neighbors.append({
                        "device_id": str(neighbor.id),
                        "name": neighbor.name,
                        "management_ip": str(neighbor.management_ip) if neighbor.management_ip else None,
                        "local_interface": link.local_interface_name,
                        "remote_interface": link.remote_interface_name,
                        "protocol": link.protocol,
                        "remote_platform": link.remote_platform,
                        "direction": "outbound",
                    })
        else:
            # Device is remote, neighbor is local
            local_result = await db.execute(
                select(Device).where(Device.id == link.local_device_id)
            )
            local = local_result.scalar_one_or_none()
            if local:
                neighbors.append({
                    "device_id": str(local.id),
                    "name": local.name,
                    "management_ip": str(local.management_ip) if local.management_ip else None,
                    "local_interface": link.remote_interface_name,
                    "remote_interface": link.local_interface_name,
                    "protocol": link.protocol,
                    "remote_platform": local.platform,
                    "direction": "inbound",
                })
                
    return neighbors


@router.post("/discover")
async def trigger_topology_discovery(
    source_id: UUID,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db_session),
):
    """Trigger LLDP/CDP topology discovery."""
    from app.models.integrations import Source, IntegrationType
    from app.models.inventory import Device
    
    result = await db.execute(select(Source).where(Source.id == source_id))
    source = result.scalar_one_or_none()
    if not source:
        raise HTTPException(404, "Source not found")
        
    if source.type != IntegrationType.MIKROTIK:
        raise HTTPException(400, "Topology discovery only implemented for MikroTik")
        
    # Get devices from this source
    mappings = await db.execute(
        select(EntityMapping).where(
            EntityMapping.source_id == source_id,
            EntityMapping.entity_type == "device",
        )
    )
    
    for mapping in mappings.scalars().all():
        background_tasks.add_task(_discover_device_topology, mapping.entity_id, source)
        
    return {"status": "discovery_queued", "devices": mappings.rowcount}


async def _discover_device_topology(device_id: UUID, source: Source):
    """Background task to discover topology for a device."""
    from app.core.database import db
    from app.integrations.mikrotik_client import MikroTikClient
    
    async with db.session() as session:
        dev_result = await session.execute(select(Device).where(Device.id == device_id))
        device = dev_result.scalar_one_or_none()
        if not device or not device.management_ip:
            return
            
        try:
            async with MikroTikClient(
                host=device.management_ip,
                username="admin",
                password="password",
            ) as mtk:
                # Get LLDP neighbors
                lldp_neighbors = await mtk._rest_request("GET", "/interface/lldp/neighbor")
                
                # Get CDP neighbors (if supported)
                try:
                    cdp_neighbors = await mtk._rest_request("GET", "/interface/cdp/neighbor")
                except:
                    cdp_neighbors = []
                    
                # Process LLDP
                for neighbor in lldp_neighbors:
                    await _process_neighbor(session, device, neighbor, "lldp")
                    
                # Process CDP
                for neighbor in cdp_neighbors:
                    await _process_neighbor(session, device, neighbor, "cdp")
                    
        except Exception as e:
            # Log error
            pass


async def _process_neighbor(session, local_device, neighbor_data: dict, protocol: str):
    """Process a discovered neighbor."""
    # Find or create remote device
    remote_name = neighbor_data.get("chassis-id") or neighbor_data.get("device-id")
    remote_mgmt = neighbor_data.get("mgmt-addr")
    
    # Try to find existing device
    remote_device = None
    if remote_mgmt:
        dev_result = await session.execute(
            select(Device).where(Device.management_ip == remote_mgmt)
        )
        remote_device = dev_result.scalar_one_or_none()
        
    if not remote_device and remote_name:
        dev_result = await session.execute(
            select(Device).where(Device.name == remote_name)
        )
        remote_device = dev_result.scalar_one_or_none()
        
    # Find local interface
    local_iface_name = neighbor_data.get("port-id") or neighbor_data.get("port")
    local_iface = None
    if local_iface_name:
        iface_result = await session.execute(
            select(Interface).where(
                Interface.device_id == local_device.id,
                Interface.name == local_iface_name,
            )
        )
        local_iface = iface_result.scalar_one_or_none()
        
    # Find remote interface
    remote_iface = None
    if remote_device:
        remote_iface_name = neighbor_data.get("port-desc") or neighbor_data.get("port")
        if remote_iface_name:
            iface_result = await session.execute(
                select(Interface).where(
                    Interface.device_id == remote_device.id,
                    Interface.name == remote_iface_name,
                )
            )
            remote_iface = iface_result.scalar_one_or_none()
            
    # Create or update topology link
    from app.models.integrations import TopologyLink
    
    link_result = await session.execute(
        select(TopologyLink).where(
            TopologyLink.local_device_id == local_device.id,
            TopologyLink.local_interface_id == (local_iface.id if local_iface else None),
            TopologyLink.remote_chassis_id == remote_name,
        )
    )
    link = link_result.scalar_one_or_none()
    
    if not link:
        link = TopologyLink(
            local_device_id=local_device.id,
            local_interface_id=local_iface.id if local_iface else None,
            local_interface_name=local_iface_name,
            local_chassis_id=local_device.name,
            local_port_id=local_iface_name,
            local_port_desc=local_iface.description if local_iface else None,
            local_sys_name=local_device.name,
            local_mgmt_addr=local_device.management_ip,
            remote_device_id=remote_device.id if remote_device else None,
            remote_interface_id=remote_iface.id if remote_iface else None,
            remote_interface_name=neighbor_data.get("port-desc"),
            remote_chassis_id=remote_name,
            remote_port_id=neighbor_data.get("port-desc"),
            remote_port_desc=neighbor_data.get("platform"),
            remote_sys_name=remote_name,
            remote_sys_desc=neighbor_data.get("platform"),
            remote_mgmt_addr=remote_mgmt,
            remote_platform=neighbor_data.get("platform"),
            protocol=protocol,
            status="active",
            last_seen=datetime.utcnow(),
        )
        session.add(link)
    else:
        link.status = "active"
        link.last_seen = datetime.utcnow()
        link.remote_device_id = remote_device.id if remote_device else None
        link.remote_interface_id = remote_iface.id if remote_iface else None
        
    await session.commit()
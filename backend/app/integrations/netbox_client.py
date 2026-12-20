"""
NetAdmin Monitor - NetBox API Client
Using pynetbox for NetBox REST API
"""
import asyncio
from typing import Any, Dict, List, Optional, Union
from contextlib import asynccontextmanager

import pynetbox
import httpx
from pydantic import BaseModel

from app.core.config import settings
from app.core.logging import get_logger

logger = get_logger(__name__)


class NetBoxError(Exception):
    def __init__(self, message: str, status_code: int = None, response: Any = None):
        self.message = message
        self.status_code = status_code
        self.response = response
        super().__init__(f"NetBox API Error: {message} (status: {status_code})")


class NetBoxDevice(BaseModel):
    name: str
    device_type: Union[int, str]
    site: Union[int, str]
    role: Union[int, str]
    status: str = "active"
    platform: Optional[Union[int, str]] = None
    serial: Optional[str] = None
    asset_tag: Optional[str] = None
    position: Optional[float] = None
    face: str = "front"
    rack: Optional[Union[int, str]] = None
    tags: List[str] = []
    custom_fields: Dict = {}


class NetBoxInterface(BaseModel):
    device: Union[int, str]
    name: str
    type: str
    enabled: bool = True
    mtu: int = 1500
    mac_address: Optional[str] = None
    description: Optional[str] = None
    speed: Optional[int] = None
    mode: Optional[str] = None
    tagged_vlans: List[Union[int, str]] = []
    untagged_vlan: Optional[Union[int, str]] = None
    vrf: Optional[Union[int, str]] = None
    tags: List[str] = []


class NetBoxIPAddress(BaseModel):
    address: str
    vrf: Optional[Union[int, str]] = None
    tenant: Optional[Union[int, str]] = None
    status: str = "active"
    role: Optional[str] = None
    assigned_object_type: Optional[str] = None
    assigned_object_id: Optional[int] = None
    nat_inside: Optional[Union[int, str]] = None
    nat_outside: Optional[Union[int, str]] = None
    dns_name: Optional[str] = None
    tags: List[str] = []


class NetBoxVLAN(BaseModel):
    site: Optional[Union[int, str]] = None
    group: Optional[Union[int, str]] = None
    vid: int
    name: str
    description: Optional[str] = None
    status: str = "active"
    role: Optional[str] = None
    tags: List[str] = []


class NetBoxClient:
    """
    NetBox API client using pynetbox with async wrapper.
    Provides both sync (pynetbox) and async (httpx) methods.
    """
    
    def __init__(
        self,
        url: str = None,
        token: str = None,
        timeout: int = None,
        threading: bool = True,
    ):
        self.url = url or settings.NETBOX_URL
        self.token = token or settings.NETBOX_TOKEN
        self.timeout = timeout or settings.NETBOX_TIMEOUT
        self.threading = threading
        
        self._api: Optional[pynetbox.api] = None
        self._http_client: Optional[httpx.AsyncClient] = None
        
    async def __aenter__(self):
        await self.connect()
        return self
        
    async def __aexit__(self, exc_type, exc_val, exc_tb):
        await self.close()
        
    async def connect(self):
        """Initialize NetBox API client."""
        # Sync client (pynetbox)
        self._api = pynetbox.api(
            self.url,
            token=self.token,
            threading=self.threading,
        )
        self._api.http_session.timeout = self.timeout
        
        # Async client for bulk operations
        self._http_client = httpx.AsyncClient(
            base_url=self.url,
            headers={"Authorization": f"Token {self.token}", "Content-Type": "application/json"},
            timeout=httpx.Timeout(self.timeout),
        )
        
        # Test connection
        await self._test_connection()
        
    async def close(self):
        """Close connections."""
        if self._http_client:
            await self._http_client.aclose()
            
    async def _test_connection(self):
        """Test API connection."""
        try:
            version = await self.get_version()
            logger.info("netbox_connected", version=version)
        except Exception as e:
            logger.error("netbox_connection_failed", error=str(e))
            raise
            
    async def get_version(self) -> str:
        """Get NetBox version."""
        if self._http_client:
            response = await self._http_client.get("/api/")
            response.raise_for_status()
            return response.json().get("netbox-version", "unknown")
        return "unknown"
        
    # ============================================================
    # Generic CRUD Helpers
    # ============================================================
    
    def _get_endpoint(self, app: str, model: str):
        """Get pynetbox endpoint."""
        return getattr(getattr(self._api, app), model)
        
    def _to_id(self, value: Union[int, str, Dict]) -> int:
        """Extract ID from various input types."""
        if isinstance(value, int):
            return value
        if isinstance(value, str) and value.isdigit():
            return int(value)
        if isinstance(value, dict):
            return value.get("id") or value.get("pk")
        raise ValueError(f"Cannot extract ID from {value}")
        
    async def _async_request(
        self,
        method: str,
        endpoint: str,
        params: Dict = None,
        json_data: Dict = None,
    ) -> Any:
        """Make async HTTP request."""
        if not self._http_client:
            await self.connect()
            
        response = await self._http_client.request(
            method=method,
            url=f"/api/{endpoint}/",
            params=params,
            json=json_data,
        )
        response.raise_for_status()
        
        if response.status_code == 204:
            return None
            
        return response.json()
        
    def _sync_get(self, app: str, model: str, **kwargs) -> List[Dict]:
        """Synchronous get (uses pynetbox)."""
        endpoint = self._get_endpoint(app, model)
        results = endpoint.filter(**kwargs)
        return [dict(obj) for obj in results]
        
    def _sync_get_one(self, app: str, model: str, id: int) -> Optional[Dict]:
        """Synchronous get single object."""
        endpoint = self._get_endpoint(app, model)
        obj = endpoint.get(id)
        return dict(obj) if obj else None
        
    def _sync_create(self, app: str, model: str, data: Dict) -> Dict:
        """Synchronous create."""
        endpoint = self._get_endpoint(app, model)
        obj = endpoint.create(data)
        return dict(obj)
        
    def _sync_update(self, app: str, model: str, id: int, data: Dict) -> Dict:
        """Synchronous update."""
        endpoint = self._get_endpoint(app, model)
        obj = endpoint.get(id)
        if obj:
            obj.update(data)
            return dict(obj)
        return None
        
    def _sync_delete(self, app: str, model: str, id: int) -> bool:
        """Synchronous delete."""
        endpoint = self._get_endpoint(app, model)
        obj = endpoint.get(id)
        if obj:
            return obj.delete()
        return False
        
    # ============================================================
    # Devices
    # ============================================================
    
    def get_devices(self, **filters) -> List[Dict]:
        """Get devices (sync)."""
        return self._sync_get("dcim", "devices", **filters)
        
    async def aget_devices(self, **filters) -> List[Dict]:
        """Get devices (async)."""
        params = {k: v for k, v in filters.items() if v is not None}
        result = await self._async_request("GET", "dcim/devices", params=params)
        return result.get("results", [])
        
    def get_device(self, id: int) -> Optional[Dict]:
        """Get device by ID."""
        return self._sync_get_one("dcim", "devices", id)
        
    def create_device(self, device: NetBoxDevice) -> Dict:
        """Create device."""
        data = device.model_dump(exclude_none=True)
        # Resolve references
        if isinstance(data.get("device_type"), str):
            data["device_type"] = self._resolve_device_type(data["device_type"])
        if isinstance(data.get("site"), str):
            data["site"] = self._resolve_site(data["site"])
        if isinstance(data.get("role"), str):
            data["role"] = self._resolve_device_role(data["role"])
        if isinstance(data.get("platform"), str):
            data["platform"] = self._resolve_platform(data["platform"])
        if isinstance(data.get("rack"), str):
            data["rack"] = self._resolve_rack(data["rack"])
        return self._sync_create("dcim", "devices", data)
        
    def update_device(self, id: int, **kwargs) -> Optional[Dict]:
        """Update device."""
        return self._sync_update("dcim", "devices", id, kwargs)
        
    def delete_device(self, id: int) -> bool:
        """Delete device."""
        return self._sync_delete("dcim", "devices", id)
        
    # ============================================================
    # Device Types
    # ============================================================
    
    def get_device_types(self, **filters) -> List[Dict]:
        """Get device types."""
        return self._sync_get("dcim", "device-types", **filters)
        
    def get_device_type(self, model: str, manufacturer: str = None) -> Optional[Dict]:
        """Get device type by model."""
        filters = {"model": model}
        if manufacturer:
            filters["manufacturer"] = manufacturer
        results = self.get_device_types(**filters)
        return results[0] if results else None
        
    def create_device_type(self, data: Dict) -> Dict:
        """Create device type."""
        return self._sync_create("dcim", "device-types", data)
        
    # ============================================================
    # Sites
    # ============================================================
    
    def get_sites(self, **filters) -> List[Dict]:
        """Get sites."""
        return self._sync_get("dcim", "sites", **filters)
        
    def _resolve_site(self, name: str) -> int:
        """Resolve site name to ID."""
        sites = self.get_sites(name=name)
        if sites:
            return sites[0]["id"]
        raise ValueError(f"Site not found: {name}")
        
    # ============================================================
    # Device Roles
    # ============================================================
    
    def get_device_roles(self, **filters) -> List[Dict]:
        """Get device roles."""
        return self._sync_get("dcim", "device-roles", **filters)
        
    def _resolve_device_role(self, name: str) -> int:
        """Resolve device role name to ID."""
        roles = self.get_device_roles(name=name)
        if roles:
            return roles[0]["id"]
        raise ValueError(f"Device role not found: {name}")
        
    # ============================================================
    # Platforms
    # ============================================================
    
    def get_platforms(self, **filters) -> List[Dict]:
        """Get platforms."""
        return self._sync_get("dcim", "platforms", **filters)
        
    def _resolve_platform(self, name: str) -> int:
        """Resolve platform name to ID."""
        platforms = self.get_platforms(name=name)
        if platforms:
            return platforms[0]["id"]
        raise ValueError(f"Platform not found: {name}")
        
    # ============================================================
    # Racks
    # ============================================================
    
    def get_racks(self, **filters) -> List[Dict]:
        """Get racks."""
        return self._sync_get("dcim", "racks", **filters)
        
    def _resolve_rack(self, name: str) -> int:
        """Resolve rack name to ID."""
        racks = self.get_racks(name=name)
        if racks:
            return racks[0]["id"]
        raise ValueError(f"Rack not found: {name}")
        
    # ============================================================
    # Interfaces
    # ============================================================
    
    def get_interfaces(self, device_id: int = None, **filters) -> List[Dict]:
        """Get interfaces."""
        if device_id:
            filters["device_id"] = device_id
        return self._sync_get("dcim", "interfaces", **filters)
        
    def create_interface(self, interface: NetBoxInterface) -> Dict:
        """Create interface."""
        data = interface.model_dump(exclude_none=True)
        data["device"] = self._to_id(data["device"])
        if data.get("untagged_vlan"):
            data["untagged_vlan"] = self._to_id(data["untagged_vlan"])
        if data.get("tagged_vlans"):
            data["tagged_vlans"] = [self._to_id(v) for v in data["tagged_vlans"]]
        if data.get("vrf"):
            data["vrf"] = self._to_id(data["vrf"])
        return self._sync_create("dcim", "interfaces", data)
        
    def create_interfaces_bulk(self, interfaces: List[NetBoxInterface]) -> List[Dict]:
        """Create multiple interfaces."""
        endpoint = self._get_endpoint("dcim", "interfaces")
        data = []
        for iface in interfaces:
            d = iface.model_dump(exclude_none=True)
            d["device"] = self._to_id(d["device"])
            if d.get("untagged_vlan"):
                d["untagged_vlan"] = self._to_id(d["untagged_vlan"])
            if d.get("tagged_vlans"):
                d["tagged_vlans"] = [self._to_id(v) for v in d["tagged_vlans"]]
            if d.get("vrf"):
                d["vrf"] = self._to_id(d["vrf"])
            data.append(d)
        results = endpoint.create(data)
        return [dict(r) for r in results]
        
    # ============================================================
    # IP Addresses
    # ============================================================
    
    def get_ip_addresses(self, **filters) -> List[Dict]:
        """Get IP addresses."""
        return self._sync_get("ipam", "ip-addresses", **filters)
        
    def create_ip_address(self, ip: NetBoxIPAddress) -> Dict:
        """Create IP address."""
        data = ip.model_dump(exclude_none=True)
        if data.get("assigned_object_type") and data.get("assigned_object_id"):
            # Keep as-is for assignment
            pass
        if data.get("vrf"):
            data["vrf"] = self._to_id(data["vrf"])
        if data.get("tenant"):
            data["tenant"] = self._to_id(data["tenant"])
        if data.get("nat_inside"):
            data["nat_inside"] = self._to_id(data["nat_inside"])
        if data.get("nat_outside"):
            data["nat_outside"] = self._to_id(data["nat_outside"])
        return self._sync_create("ipam", "ip-addresses", data)
        
    # ============================================================
    # VLANs
    # ============================================================
    
    def get_vlans(self, **filters) -> List[Dict]:
        """Get VLANs."""
        return self._sync_get("ipam", "vlans", **filters)
        
    def get_vlan(self, vid: int, site: str = None) -> Optional[Dict]:
        """Get VLAN by VID and site."""
        filters = {"vid": vid}
        if site:
            filters["site"] = site
        results = self.get_vlans(**filters)
        return results[0] if results else None
        
    def create_vlan(self, vlan: NetBoxVLAN) -> Dict:
        """Create VLAN."""
        data = vlan.model_dump(exclude_none=True)
        if data.get("site"):
            data["site"] = self._to_id(data["site"])
        if data.get("group"):
            data["group"] = self._to_id(data["group"])
        return self._sync_create("ipam", "vlans", data)
        
    # ============================================================
    # Cables
    # ============================================================
    
    def get_cables(self, **filters) -> List[Dict]:
        """Get cables."""
        return self._sync_get("dcim", "cables", **filters)
        
    def create_cable(
        self,
        termination_a_type: str,
        termination_a_id: int,
        termination_b_type: str,
        termination_b_id: int,
        **kwargs
    ) -> Dict:
        """Create cable connection."""
        data = {
            "termination_a_type": termination_a_type,
            "termination_a_id": termination_a_id,
            "termination_b_type": termination_b_type,
            "termination_b_id": termination_b_id,
            **kwargs
        }
        return self._sync_create("dcim", "cables", data)
        
    # ============================================================
    # Device Type Resolution
    # ============================================================
    
    def _resolve_device_type(self, model: str) -> int:
        """Resolve device type model to ID."""
        # Try exact match first
        types = self.get_device_types(model=model)
        if types:
            return types[0]["id"]
        # Try partial match
        types = self.get_device_types(mf=model)
        if types:
            return types[0]["id"]
        raise ValueError(f"Device type not found: {model}")
        
    # ============================================================
    # Bulk Operations (Async)
    # ============================================================
    
    async def bulk_create_devices(self, devices: List[NetBoxDevice]) -> List[Dict]:
        """Create multiple devices asynchronously."""
        endpoint = "/api/dcim/devices/"
        results = []
        
        for device in devices:
            data = device.model_dump(exclude_none=True)
            # Resolve references
            if isinstance(data.get("device_type"), str):
                data["device_type"] = self._resolve_device_type(data["device_type"])
            if isinstance(data.get("site"), str):
                data["site"] = self._resolve_site(data["site"])
            if isinstance(data.get("role"), str):
                data["role"] = self._resolve_device_role(data["role"])
            if isinstance(data.get("platform"), str):
                data["platform"] = self._resolve_platform(data["platform"])
            if isinstance(data.get("rack"), str):
                data["rack"] = self._resolve_rack(data["rack"])
                
            result = await self._async_request("POST", endpoint, json_data=data)
            results.append(result)
            
        return results
        
    async def bulk_update_devices(self, updates: List[Dict]) -> List[Dict]:
        """Bulk update devices."""
        endpoint = "/api/dcim/devices/"
        results = []
        
        for update in updates:
            device_id = update.pop("id")
            result = await self._async_request("PATCH", f"{endpoint}{device_id}/", json_data=update)
            results.append(result)
            
        return results
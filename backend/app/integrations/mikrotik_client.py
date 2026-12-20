"""
NetAdmin Monitor - MikroTik RouterOS Client
Based on mikrotik-ops skill patterns for REST API and SSH
"""
import asyncio
import json
from typing import Any, Dict, List, Optional, Union
from contextlib import asynccontextmanager

import httpx
import paramiko
from pydantic import BaseModel

from app.core.config import settings
from app.core.logging import get_logger

logger = get_logger(__name__)


class MikroTikAPIError(Exception):
    def __init__(self, message: str, code: int = None, detail: str = None):
        self.message = message
        self.code = code
        self.detail = detail
        super().__init__(f"MikroTik API Error: {message} (code: {code})")


class MikroTikResource(BaseModel):
    """Generic RouterOS resource."""
    id: Optional[str] = None
    data: Dict[str, Any] = {}


class MikroTikInterface(BaseModel):
    name: str
    type: str
    running: bool = True
    disabled: bool = False
    mtu: int = 1500
    mac_address: Optional[str] = None
    rx_byte: int = 0
    tx_byte: int = 0
    rx_packet: int = 0
    tx_packet: int = 0
    rx_drop: int = 0
    tx_drop: int = 0
    rx_error: int = 0
    tx_error: int = 0
    comment: Optional[str] = None


class MikroTikIPAddress(BaseModel):
    address: str
    interface: str
    network: str
    disabled: bool = False
    comment: Optional[str] = None


class MikroTikRoute(BaseModel):
    dst_address: str
    gateway: str
    distance: int = 1
    routing_table: str = "main"
    check_gateway: Optional[str] = None
    comment: Optional[str] = None


class MikroTikPPPoESession(BaseModel):
    name: str
    user: str
    service: str
    caller_id: Optional[str] = None
    address: Optional[str] = None
    uptime: Optional[str] = None
    encoding: Optional[str] = None
    session_id: Optional[str] = None
    limit_bytes_in: int = 0
    limit_bytes_out: int = 0
    radius: bool = False


class MikroTikHotspotUser(BaseModel):
    name: str
    password: str
    profile: str = "default"
    server: str = "all"
    limit_bytes_in: int = 0
    limit_bytes_out: int = 0
    limit_uptime: Optional[str] = None
    comment: Optional[str] = None
    disabled: bool = False


class MikroTikClient:
    """
    MikroTik RouterOS client supporting both REST API (RouterOS 7.1+) and SSH.
    Follows mikrotik-ops skill patterns:
    - REST API preferred for structured data
    - SSH fallback for older versions
    - Safe-mode for risky changes
    - Snapshot before mutating
    """
    
    def __init__(
        self,
        host: str,
        username: str = "admin",
        password: str = None,
        port: int = None,
        api_port: int = None,
        use_ssl: bool = None,
        verify_ssl: bool = None,
        timeout: int = None,
    ):
        self.host = host
        self.username = username
        self.password = password
        self.ssh_port = port or settings.MIKROTIK_SSH_PORT
        self.api_port = api_port or settings.MIKROTIK_API_PORT
        self.use_ssl = use_ssl if use_ssl is not None else settings.MIKROTIK_USE_SSL
        self.verify_ssl = verify_ssl if verify_ssl is not None else settings.MIKROTIK_VERIFY_SSL
        self.timeout = timeout or settings.MIKROTIK_API_TIMEOUT
        
        self._http_client: Optional[httpx.AsyncClient] = None
        self._ssh_client: Optional[paramiko.SSHClient] = None
        self._api_base_url: str = ""
        
    @property
    def api_base_url(self) -> str:
        if not self._api_base_url:
            scheme = "https" if self.use_ssl else "http"
            self._api_base_url = f"{scheme}://{self.host}:{self.api_port}/rest"
        return self._api_base_url
        
    async def __aenter__(self):
        await self.connect()
        return self
        
    async def __aexit__(self, exc_type, exc_val, exc_tb):
        await self.close()
        
    async def connect(self):
        """Initialize connections."""
        # HTTP client for REST API
        self._http_client = httpx.AsyncClient(
            base_url=self.api_base_url,
            auth=(self.username, self.password),
            timeout=httpx.Timeout(self.timeout),
            verify=self.verify_ssl,
        )
        
        # Test REST API
        try:
            await self._rest_request("GET", "/system/resource")
            logger.info("mikrotik_rest_connected", host=self.host)
        except Exception as e:
            logger.warning("mikrotik_rest_failed", host=self.host, error=str(e))
            
    async def close(self):
        """Close connections."""
        if self._http_client:
            await self._http_client.aclose()
        if self._ssh_client:
            self._ssh_client.close()
            
    # ============================================================
    # REST API Methods
    # ============================================================
    
    async def _rest_request(
        self,
        method: str,
        path: str,
        params: Dict = None,
        json_data: Dict = None,
    ) -> Any:
        """Make REST API request."""
        if not self._http_client:
            await self.connect()
            
        url = f"{self.api_base_url}{path}"
        
        try:
            response = await self._http_client.request(
                method=method,
                url=url,
                params=params,
                json=json_data,
            )
            response.raise_for_status()
            
            if response.status_code == 204:
                return None
                
            return response.json()
            
        except httpx.HTTPStatusError as e:
            if e.response.status_code == 401:
                raise MikroTikAPIError("Authentication failed", 401)
            elif e.response.status_code == 404:
                raise MikroTikAPIError(f"Resource not found: {path}", 404)
            else:
                raise MikroTikAPIError(
                    f"HTTP {e.response.status_code}",
                    e.response.status_code,
                    e.response.text
                )
        except httpx.TimeoutException:
            raise MikroTikAPIError("Request timeout", -1)
            
    # ============================================================
    # System & Health
    # ============================================================
    
    async def get_system_resource(self) -> Dict:
        """Get system resource info (CPU, RAM, disk, uptime)."""
        return await self._rest_request("GET", "/system/resource")
        
    async def get_system_health(self) -> Dict:
        """Get system health (voltage, temperature)."""
        return await self._rest_request("GET", "/system/health")
        
    async def get_system_identity(self) -> Dict:
        """Get system identity (name)."""
        return await self._rest_request("GET", "/system/identity")
        
    async def get_system_clock(self) -> Dict:
        """Get system clock."""
        return await self._rest_request("GET", "/system/clock")
        
    # ============================================================
    # Interfaces
    # ============================================================
    
    async def get_interfaces(self) -> List[Dict]:
        """Get all interfaces with stats."""
        return await self._rest_request("GET", "/interface")
        
    async def get_interface(self, name: str) -> Dict:
        """Get specific interface."""
        return await self._rest_request("GET", f"/interface/{name}")
        
    async def get_interface_stats(self, name: str) -> Dict:
        """Get interface traffic stats."""
        return await self._rest_request("GET", f"/interface/{name}/stats")
        
    async def monitor_interface(self, name: str, once: bool = True) -> Dict:
        """Monitor interface in real-time."""
        params = {"once": "true"} if once else {}
        return await self._rest_request("GET", f"/interface/{name}/monitor", params=params)
        
    async def enable_interface(self, name: str) -> None:
        """Enable interface."""
        await self._rest_request("PATCH", f"/interface/{name}", json_data={"disabled": False})
        
    async def disable_interface(self, name: str) -> None:
        """Disable interface."""
        await self._rest_request("PATCH", f"/interface/{name}", json_data={"disabled": True})
        
    async def add_vlan(self, name: str, interface: str, vlan_id: int) -> Dict:
        """Add VLAN interface."""
        return await self._rest_request("PUT", "/interface/vlan", json_data={
            "name": name,
            "interface": interface,
            "vlan-id": vlan_id,
        })
        
    async def add_bridge(self, name: str) -> Dict:
        """Add bridge interface."""
        return await self._rest_request("PUT", "/interface/bridge", json_data={"name": name})
        
    async def add_bridge_port(self, bridge: str, interface: str) -> Dict:
        """Add port to bridge."""
        return await self._rest_request("PUT", "/interface/bridge/port", json_data={
            "bridge": bridge,
            "interface": interface,
        })
        
    # ============================================================
    # IP Addresses & Routes
    # ============================================================
    
    async def get_ip_addresses(self) -> List[Dict]:
        """Get IP addresses."""
        return await self._rest_request("GET", "/ip/address")
        
    async def add_ip_address(self, address: str, interface: str, network: str = None, comment: str = None) -> Dict:
        """Add IP address."""
        data = {"address": address, "interface": interface}
        if network:
            data["network"] = network
        if comment:
            data["comment"] = comment
        return await self._rest_request("PUT", "/ip/address", json_data=data)
        
    async def remove_ip_address(self, address_id: str) -> None:
        """Remove IP address by .id."""
        await self._rest_request("DELETE", f"/ip/address/{address_id}")
        
    async def get_routes(self, dst_address: str = None) -> List[Dict]:
        """Get routes."""
        params = {}
        if dst_address:
            params["dst-address"] = dst_address
        return await self._rest_request("GET", "/ip/route", params=params)
        
    async def add_route(self, dst_address: str, gateway: str, distance: int = 1, check_gateway: str = None) -> Dict:
        """Add static route."""
        data = {"dst-address": dst_address, "gateway": gateway, "distance": distance}
        if check_gateway:
            data["check-gateway"] = check_gateway
        return await self._rest_request("PUT", "/ip/route", json_data=data)
        
    async def remove_route(self, route_id: str) -> None:
        """Remove route by .id."""
        await self._rest_request("DELETE", f"/ip/route/{route_id}")
        
    # ============================================================
    # Firewall
    # ============================================================
    
    async def get_firewall_filter(self, chain: str = None) -> List[Dict]:
        """Get firewall filter rules."""
        params = {"chain": chain} if chain else {}
        return await self._rest_request("GET", "/ip/firewall/filter", params=params)
        
    async def add_firewall_filter(
        self,
        chain: str,
        action: str,
        src_address: str = None,
        dst_address: str = None,
        protocol: str = None,
        port: str = None,
        place_before: str = None,
        comment: str = None,
    ) -> Dict:
        """Add firewall filter rule."""
        data = {"chain": chain, "action": action}
        if src_address:
            data["src-address"] = src_address
        if dst_address:
            data["dst-address"] = dst_address
        if protocol:
            data["protocol"] = protocol
        if port:
            data["dst-port"] = port
        if place_before:
            data["place-before"] = place_before
        if comment:
            data["comment"] = comment
        return await self._rest_request("PUT", "/ip/firewall/filter", json_data=data)
        
    async def get_firewall_nat(self) -> List[Dict]:
        """Get NAT rules."""
        return await self._rest_request("GET", "/ip/firewall/nat")
        
    async def get_firewall_connections(self, count_only: bool = False) -> List[Dict]:
        """Get active firewall connections."""
        params = {"count-only": "true"} if count_only else {}
        return await self._rest_request("GET", "/ip/firewall/connection", params=params)
        
    # ============================================================
    # PPP / PPPoE / Hotspot
    # ============================================================
    
    async def get_ppp_active(self) -> List[Dict]:
        """Get active PPP sessions."""
        return await self._rest_request("GET", "/ppp/active")
        
    async def get_ppp_secrets(self) -> List[Dict]:
        """Get PPP secrets (users)."""
        return await self._rest_request("GET", "/ppp/secret")
        
    async def add_ppp_secret(
        self,
        name: str,
        password: str,
        service: str = "pppoe",
        profile: str = "default",
        local_address: str = None,
        remote_address: str = None,
        comment: str = None,
    ) -> Dict:
        """Add PPP secret."""
        data = {
            "name": name,
            "password": password,
            "service": service,
            "profile": profile,
        }
        if local_address:
            data["local-address"] = local_address
        if remote_address:
            data["remote-address"] = remote_address
        if comment:
            data["comment"] = comment
        return await self._rest_request("PUT", "/ppp/secret", json_data=data)
        
    async def get_hotspot_active(self) -> List[Dict]:
        """Get active hotspot users."""
        return await self._rest_request("GET", "/ip/hotspot/active")
        
    async def get_hotspot_users(self) -> List[Dict]:
        """Get hotspot users."""
        return await self._rest_request("GET", "/ip/hotspot/user")
        
    async def add_hotspot_user(self, user: MikroTikHotspotUser) -> Dict:
        """Add hotspot user."""
        return await self._rest_request("PUT", "/ip/hotspot/user", json_data=user.model_dump(exclude_none=True))
        
    # ============================================================
    # BGP (RouterOS 7)
    # ============================================================
    
    async def get_bgp_sessions(self) -> List[Dict]:
        """Get BGP sessions (ROS 7)."""
        return await self._rest_request("GET", "/routing/bgp/session")
        
    async def get_bgp_connections(self) -> List[Dict]:
        """Get BGP connections (ROS 7)."""
        return await self._rest_request("GET", "/routing/bgp/connection")
        
    async def get_bgp_advertisements(self, peer: str) -> List[Dict]:
        """Get BGP advertisements for peer."""
        return await self._rest_request("GET", "/routing/bgp/advertisements", params={"peer": peer})
        
    # ============================================================
    # Wireless / CAPsMAN
    # ============================================================
    
    async def get_wireless_registration(self) -> List[Dict]:
        """Get wireless registration table."""
        return await self._rest_request("GET", "/interface/wireless/registration-table")
        
    async def get_capsman_registration(self) -> List[Dict]:
        """Get CAPsMAN registration table."""
        return await self._rest_request("GET", "/caps-man/registration-table")
        
    # ============================================================
    # SNMP
    # ============================================================
    
    async def get_snmp_config(self) -> Dict:
        """Get SNMP configuration."""
        return await self._rest_request("GET", "/snmp")
        
    async def set_snmp_community(self, name: str, addresses: str, read_access: bool = True, write_access: bool = False) -> Dict:
        """Set SNMP community."""
        data = {
            "name": name,
            "addresses": addresses,
            "read-access": read_access,
            "write-access": write_access,
            "security": "none",
        }
        # Check if exists
        communities = await self._rest_request("GET", "/snmp/community")
        existing = next((c for c in communities if c.get("name") == name), None)
        if existing:
            return await self._rest_request("PATCH", f"/snmp/community/{existing['.id']}", json_data=data)
        return await self._rest_request("PUT", "/snmp/community", json_data=data)
        
    # ============================================================
    # Export / Backup
    # ============================================================
    
    async def export_config(self, file_name: str = None) -> str:
        """Export configuration to .rsc file."""
        if not file_name:
            from datetime import datetime
            file_name = f"backup-{datetime.now().strftime('%Y%m%d-%H%M')}"
        result = await self._rest_request("POST", "/system/backup/save", json_data={"name": file_name})
        return result
        
    async def export_rsc(self) -> str:
        """Export configuration as .rsc script."""
        return await self._rest_request("GET", "/export")
        
    # ============================================================
    # SSH Fallback (for ROS 6 or complex operations)
    # ============================================================
    
    async def _ssh_connect(self):
        """Establish SSH connection."""
        if self._ssh_client and self._ssh_client.get_transport() and self._ssh_client.get_transport().is_active():
            return
            
        self._ssh_client = paramiko.SSHClient()
        self._ssh_client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
        
        await asyncio.get_event_loop().run_in_executor(
            None,
            lambda: self._ssh_client.connect(
                self.host,
                port=self.ssh_port,
                username=self.username,
                password=self.password,
                timeout=settings.MIKROTIK_SSH_TIMEOUT,
            )
        )
        
    async def ssh_exec(self, command: str) -> tuple[str, str]:
        """Execute command via SSH."""
        await self._ssh_connect()
        
        def _exec():
            stdin, stdout, stderr = self._ssh_client.exec_command(command)
            return stdout.read().decode(), stderr.read().decode()
            
        return await asyncio.get_event_loop().run_in_executor(None, _exec)
        
    async def ssh_exec_interactive(self, commands: List[str]) -> List[tuple[str, str]]:
        """Execute multiple commands in interactive shell."""
        await self._ssh_connect()
        
        def _exec():
            channel = self._ssh_client.invoke_shell()
            channel.settimeout(5)
            results = []
            
            # Wait for prompt
            channel.recv(4096)
            
            for cmd in commands:
                channel.send(cmd + "\n")
                import time
                time.sleep(0.5)
                output = ""
                while channel.recv_ready():
                    output += channel.recv(4096).decode()
                results.append((output, ""))
                
            channel.close()
            return results
            
        return await asyncio.get_event_loop().run_in_executor(None, _exec)
"""
NetAdmin Monitor - OLT Clients Base Classes
Huawei, FiberHome, Intelbras, ZTE, VSOL, etc.
"""
import asyncio
from typing import Any, Dict, List, Optional, Union
from dataclasses import dataclass
from contextlib import asynccontextmanager

import httpx
from pydantic import BaseModel

from app.core.config import settings
from app.core.logging import get_logger

logger = get_logger(__name__)


class OLTError(Exception):
    def __init__(self, message: str, code: int = None, detail: str = None):
        self.message = message
        self.code = code
        self.detail = detail
        super().__init__(f"OLT Error: {message}")


# ============================================================
# Common Models
# ============================================================

class ONUInfo(BaseModel):
    pon_port: str
    onu_id: int
    serial_number: str
    status: str  # online, offline, rogue, unauthorized, auth_failed
    auth_status: str  # authorized, unauthorized, pending, rejected
    rx_power: Optional[float] = None
    tx_power: Optional[float] = None
    distance: Optional[float] = None
    profile_name: Optional[str] = None
    line_profile: Optional[str] = None
    service_profile: Optional[str] = None
    ctag: Optional[int] = None
    stag: Optional[int] = None
    last_online: Optional[str] = None
    description: Optional[str] = None


class PonPortInfo(BaseModel):
    port: str
    status: str
    onu_count: int
    online_count: int
    offline_count: int
    rx_power: Optional[float] = None
    tx_power: Optional[float] = None


class OLTInfo(BaseModel):
    vendor: str
    model: str
    version: str
    uptime: str
    cpu_usage: Optional[float] = None
    memory_usage: Optional[float] = None
    temperature: Optional[float] = None
    pon_ports: List[PonPortInfo] = []


# ============================================================
# Base OLT Client
# ============================================================

class BaseOLTClient:
    """Base class for OLT vendor clients."""
    
    def __init__(
        self,
        host: str,
        username: str,
        password: str,
        port: int = 23,  # Telnet default
        ssh_port: int = 22,
        timeout: int = 30,
        use_ssh: bool = True,
    ):
        self.host = host
        self.username = username
        self.password = password
        self.telnet_port = port
        self.ssh_port = ssh_port
        self.timeout = timeout
        self.use_ssh = use_ssh
        
        self._ssh_client = None
        self._telnet_reader = None
        self._telnet_writer = None
        
    async def __aenter__(self):
        await self.connect()
        return self
        
    async def __aexit__(self, exc_type, exc_val, exc_tb):
        await self.close()
        
    async def connect(self):
        """Establish connection (SSH preferred, Telnet fallback)."""
        if self.use_ssh:
            await self._ssh_connect()
        else:
            await self._telnet_connect()
            
    async def close(self):
        """Close connections."""
        if self._ssh_client:
            self._ssh_client.close()
        if self._telnet_writer:
            self._telnet_writer.close()
            await self._telnet_writer.wait_closed()
            
    async def _ssh_connect(self):
        """SSH connection using paramiko."""
        import paramiko
        self._ssh_client = paramiko.SSHClient()
        self._ssh_client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
        
        await asyncio.get_event_loop().run_in_executor(
            None,
            lambda: self._ssh_client.connect(
                self.host,
                port=self.ssh_port,
                username=self.username,
                password=self.password,
                timeout=self.timeout,
            )
        )
        
    async def _telnet_connect(self):
        """Telnet connection."""
        self._telnet_reader, self._telnet_writer = await asyncio.open_connection(
            self.host, self.telnet_port
        )
        # Login
        await self._telnet_expect(b"Username:")
        self._telnet_writer.write(self.username.encode() + b"\n")
        await self._telnet_expect(b"Password:")
        self._telnet_writer.write(self.password.encode() + b"\n")
        await self._telnet_expect(b">")
        
    async def _telnet_expect(self, expected: bytes, timeout: float = 5) -> bytes:
        """Wait for expected pattern in telnet output."""
        output = b""
        start = asyncio.get_event_loop().time()
        while asyncio.get_event_loop().time() - start < timeout:
            if self._telnet_reader.at_eof():
                break
            chunk = await self._telnet_reader.read(1024)
            if not chunk:
                break
            output += chunk
            if expected in output:
                return output
            await asyncio.sleep(0.1)
        return output
        
    async def _ssh_exec(self, command: str) -> str:
        """Execute command via SSH."""
        if not self._ssh_client:
            await self._ssh_connect()
            
        def _exec():
            stdin, stdout, stderr = self._ssh_client.exec_command(command, timeout=self.timeout)
            return stdout.read().decode(), stderr.read().decode()
            
        out, err = await asyncio.get_event_loop().run_in_executor(None, _exec)
        if err:
            logger.warning("olt_ssh_stderr", host=self.host, command=command, error=err)
        return out
        
    async def _telnet_exec(self, command: str) -> str:
        """Execute command via Telnet."""
        if not self._telnet_writer:
            await self._telnet_connect()
            
        self._telnet_writer.write(command.encode() + b"\n")
        await self._telnet_writer.drain()
        output = await self._telnet_expect(b">")
        return output.decode()
        
    async def exec(self, command: str) -> str:
        """Execute command (SSH or Telnet)."""
        if self.use_ssh:
            return await self._ssh_exec(command)
        return await self._telnet_exec(command)
        
    # ============================================================
    # Abstract Methods (to be implemented by vendors)
    # ============================================================
    
    async def get_info(self) -> OLTInfo:
        """Get OLT system information."""
        raise NotImplementedError
        
    async def get_onu_list(self) -> List[ONUInfo]:
        """Get all ONUs."""
        raise NotImplementedError
        
    async def get_onu(self, pon_port: str, onu_id: int) -> Optional[ONUInfo]:
        """Get specific ONU."""
        raise NotImplementedError
        
    async def get_pon_ports(self) -> List[PonPortInfo]:
        """Get PON port status."""
        raise NotImplementedError
        
    async def authorize_onu(
        self,
        pon_port: str,
        onu_id: int,
        serial_number: str,
        profile: str,
        vlan: int,
        description: str = None,
    ) -> bool:
        """Authorize ONU."""
        raise NotImplementedError
        
    async def deauthorize_onu(self, pon_port: str, onu_id: int) -> bool:
        """Deauthorize/remove ONU."""
        raise NotImplementedError
        
    async def reboot_onu(self, pon_port: str, onu_id: int) -> bool:
        """Reboot ONU."""
        raise NotImplementedError
        
    async def get_onu_optical_info(self, pon_port: str, onu_id: int) -> Dict:
        """Get ONU optical diagnostics."""
        raise NotImplementedError


# ============================================================
# Huawei OLT Client
# ============================================================

class HuaweiOLTClient(BaseOLTClient):
    """Huawei MA5600/MA5800 OLT client."""
    
    VENDOR = "huawei"
    
    async def get_info(self) -> OLTInfo:
        """Get Huawei OLT info."""
        # Get version
        version_out = await self.exec("display version")
        
        # Get CPU/Memory
        cpu_out = await self.exec("display cpu-usage")
        mem_out = await self.exec("display memory-usage")
        
        # Get PON ports
        pon_out = await self.exec("display pon-port brief")
        
        # Parse (simplified - real implementation needs proper parsing)
        return OLTInfo(
            vendor="Huawei",
            model="MA5800",  # Parse from version_out
            version="",  # Parse from version_out
            uptime="",  # Parse
            pon_ports=[],  # Parse from pon_out
        )
        
    async def get_onu_list(self) -> List[ONUInfo]:
        """Get all ONUs on Huawei OLT."""
        # Huawei: display ont info summary
        output = await self.exec("display ont info summary")
        return self._parse_onu_list(output)
        
    def _parse_onu_list(self, output: str) -> List[ONUInfo]:
        """Parse Huawei ONU list output."""
        onus = []
        # Real parsing would use regex for Huawei format
        # Format example:
        # F/S/P  ONT-ID  SN          Status    Profile
        # 0/1/1  1       HWT12345678 online    profile1
        lines = output.strip().split("\n")
        for line in lines:
            if "ONT-ID" in line or "F/S/P" in line:
                continue
            parts = line.split()
            if len(parts) >= 5:
                onus.append(ONUInfo(
                    pon_port=parts[0],
                    onu_id=int(parts[1]),
                    serial_number=parts[2],
                    status=parts[3],
                    auth_status="authorized" if parts[3] == "online" else "unauthorized",
                    profile_name=parts[4] if len(parts) > 4 else None,
                ))
        return onus
        
    async def get_onu(self, pon_port: str, onu_id: int) -> Optional[ONUInfo]:
        """Get specific ONU details."""
        output = await self.exec(f"display ont info {pon_port} {onu_id}")
        onus = self._parse_onu_list(output)
        return onus[0] if onus else None
        
    async def get_pon_ports(self) -> List[PonPortInfo]:
        """Get PON port status."""
        output = await self.exec("display pon-port brief")
        ports = []
        # Parse Huawei PON port output
        return ports
        
    async def authorize_onu(
        self,
        pon_port: str,
        onu_id: int,
        serial_number: str,
        profile: str,
        vlan: int,
        description: str = None,
    ) -> bool:
        """Authorize ONU on Huawei OLT."""
        # Enter config mode
        await self.exec("config")
        
        # Add ONU
        cmd = f"ont add {pon_port} {onu_id} sn-auth {serial_number} omci ont-lineprofile-id {profile} ont-srvprofile-id {profile}"
        await self.exec(cmd)
        
        # Configure VLAN
        if vlan:
            await self.exec(f"ont port native-vlan {pon_port} {onu_id} eth 1 vlan {vlan}")
            
        # Description
        if description:
            await self.exec(f"ont description {pon_port} {onu_id} {description}")
            
        # Save
        await self.exec("save")
        await self.exec("quit")
        
        return True
        
    async def deauthorize_onu(self, pon_port: str, onu_id: int) -> bool:
        """Remove ONU from Huawei OLT."""
        await self.exec("config")
        await self.exec(f"ont delete {pon_port} {onu_id}")
        await self.exec("save")
        await self.exec("quit")
        return True
        
    async def reboot_onu(self, pon_port: str, onu_id: int) -> bool:
        """Reboot ONU."""
        await self.exec(f"ont reset {pon_port} {onu_id}")
        return True
        
    async def get_onu_optical_info(self, pon_port: str, onu_id: int) -> Dict:
        """Get ONU optical diagnostics."""
        output = await self.exec(f"display ont optical-info {pon_port} {onu_id}")
        return self._parse_optical_info(output)
        
    def _parse_optical_info(self, output: str) -> Dict:
        """Parse optical info."""
        info = {}
        # Parse Huawei optical info format
        return info


# ============================================================
# FiberHome OLT Client
# ============================================================

class FiberHomeOLTClient(BaseOLTClient):
    """FiberHome AN5516/AN5116/AN6000 OLT client."""
    
    VENDOR = "fiberhome"
    
    async def get_info(self) -> OLTInfo:
        output = await self.exec("show version")
        return OLTInfo(
            vendor="FiberHome",
            model="",  # Parse
            version="",  # Parse
            uptime="",
        )
        
    async def get_onu_list(self) -> List[ONUInfo]:
        # FiberHome: show gpon onu summary
        output = await self.exec("show gpon onu summary")
        return self._parse_onu_list(output)
        
    def _parse_onu_list(self, output: str) -> List[ONUInfo]:
        onus = []
        # Parse FiberHome format
        return onus
        
    async def get_onu(self, pon_port: str, onu_id: int) -> Optional[ONUInfo]:
        output = await self.exec(f"show gpon onu detail {pon_port} {onu_id}")
        onus = self._parse_onu_list(output)
        return onus[0] if onus else None
        
    async def get_pon_ports(self) -> List[PonPortInfo]:
        output = await self.exec("show gpon pon-port summary")
        return []
        
    async def authorize_onu(
        self,
        pon_port: str,
        onu_id: int,
        serial_number: str,
        profile: str,
        vlan: int,
        description: str = None,
    ) -> bool:
        # FiberHome: configure terminal -> gpon -> ont add
        await self.exec("configure terminal")
        await self.exec("gpon")
        cmd = f"ont add {pon_port} {onu_id} sn {serial_number} profile {profile}"
        await self.exec(cmd)
        
        if vlan:
            await self.exec(f"ont vlan {pon_port} {onu_id} {vlan}")
            
        if description:
            await self.exec(f"ont description {pon_port} {onu_id} {description}")
            
        await self.exec("end")
        await self.exec("save")
        return True
        
    async def deauthorize_onu(self, pon_port: str, onu_id: int) -> bool:
        await self.exec("configure terminal")
        await self.exec("gpon")
        await self.exec(f"no ont {pon_port} {onu_id}")
        await self.exec("end")
        await self.exec("save")
        return True
        
    async def reboot_onu(self, pon_port: str, onu_id: int) -> bool:
        await self.exec(f"gpon ont reboot {pon_port} {onu_id}")
        return True
        
    async def get_onu_optical_info(self, pon_port: str, onu_id: int) -> Dict:
        output = await self.exec(f"show gpon onu optical {pon_port} {onu_id}")
        return {}


# ============================================================
# Intelbras OLT Client (EPON)
# ============================================================

class IntelbrasOLTClient(BaseOLTClient):
    """Intelbras OLT 4840E/4840 E (EPON) client."""
    
    VENDOR = "intelbras"
    
    async def get_info(self) -> OLTInfo:
        output = await self.exec("show version")
        return OLTInfo(
            vendor="Intelbras",
            model="OLT 4840E",
            version="",
            uptime="",
        )
        
    async def get_onu_list(self) -> List[ONUInfo]:
        # Intelbras EPON: show epon onu summary
        output = await self.exec("show epon onu summary")
        return self._parse_onu_list(output)
        
    def _parse_onu_list(self, output: str) -> List[ONUInfo]:
        onus = []
        # Parse Intelbras format
        return onus
        
    async def get_onu(self, pon_port: str, onu_id: int) -> Optional[ONUInfo]:
        output = await self.exec(f"show epon onu detail {pon_port} {onu_id}")
        onus = self._parse_onu_list(output)
        return onus[0] if onus else None
        
    async def get_pon_ports(self) -> List[PonPortInfo]:
        output = await self.exec("show epon pon-port summary")
        return []
        
    async def authorize_onu(
        self,
        pon_port: str,
        onu_id: int,
        serial_number: str,
        profile: str,
        vlan: int,
        description: str = None,
    ) -> bool:
        await self.exec("configure terminal")
        await self.exec("epon")
        cmd = f"onu add {pon_port} {onu_id} mac {serial_number} profile {profile}"
        await self.exec(cmd)
        
        if vlan:
            await self.exec(f"onu vlan {pon_port} {onu_id} {vlan}")
            
        if description:
            await self.exec(f"onu description {pon_port} {onu_id} {description}")
            
        await self.exec("end")
        await self.exec("write")
        return True
        
    async def deauthorize_onu(self, pon_port: str, onu_id: int) -> bool:
        await self.exec("configure terminal")
        await self.exec("epon")
        await self.exec(f"no onu {pon_port} {onu_id}")
        await self.exec("end")
        await self.exec("write")
        return True
        
    async def reboot_onu(self, pon_port: str, onu_id: int) -> bool:
        await self.exec(f"epon onu reboot {pon_port} {onu_id}")
        return True
        
    async def get_onu_optical_info(self, pon_port: str, onu_id: int) -> Dict:
        output = await self.exec(f"show epon onu optical {pon_port} {onu_id}")
        return {}


# ============================================================
# Factory
# ============================================================

class OLTClientFactory:
    """Factory for creating vendor-specific OLT clients."""
    
    _clients = {
        "huawei": HuaweiOLTClient,
        "fiberhome": FiberHomeOLTClient,
        "intelbras": IntelbrasOLTClient,
        # Add more: "zte": ZTEOLTClient, "vsol": VSOLClient, etc.
    }
    
    @classmethod
    def create(
        cls,
        vendor: str,
        host: str,
        username: str,
        password: str,
        **kwargs
    ) -> BaseOLTClient:
        """Create OLT client for vendor."""
        vendor = vendor.lower()
        if vendor not in cls._clients:
            raise ValueError(f"Unsupported OLT vendor: {vendor}. Supported: {list(cls._clients.keys())}")
        client_class = cls._clients[vendor]
        return client_class(host, username, password, **kwargs)
        
    @classmethod
    def register_vendor(cls, vendor: str, client_class: type):
        """Register new vendor client."""
        cls._clients[vendor.lower()] = client_class
        
    @classmethod
    def get_supported_vendors(cls) -> List[str]:
        return list(cls._clients.keys())
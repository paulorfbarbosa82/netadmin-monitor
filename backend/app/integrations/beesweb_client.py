"""
NetAdmin Monitor - Beesweb ISP Client
Based on beesweb-isp-ops skill patterns for browser automation and read-first approach
"""
import asyncio
import re
from typing import Any, Dict, List, Optional, Union
from dataclasses import dataclass
from datetime import datetime
from contextlib import asynccontextmanager

import httpx
from pydantic import BaseModel, Field

from app.core.config import settings
from app.core.logging import get_logger

logger = get_logger(__name__)


class BeeswebError(Exception):
    def __init__(self, message: str, code: int = None, detail: str = None):
        self.message = message
        self.code = code
        self.detail = detail
        super().__init__(f"Beesweb Error: {message}")


# ============================================================
# Data Models
# ============================================================

class BeeswebClient(BaseModel):
    beesweb_client_id: int
    beesweb_contract_id: Optional[int] = None
    beesweb_auth_id: Optional[int] = None
    name: Optional[str] = None
    document: Optional[str] = None  # CPF/CNPJ (masked in logs)
    email: Optional[str] = None
    phone: Optional[str] = None
    address: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    zip_code: Optional[str] = None
    plan_name: Optional[str] = None
    plan_speed_down: Optional[int] = None
    plan_speed_up: Optional[int] = None
    contract_status: Optional[str] = None
    billing_day: Optional[int] = None
    pppoe_username: Optional[str] = None
    pppoe_password_hash: Optional[str] = None
    hotspot_username: Optional[str] = None
    hotspot_password_hash: Optional[str] = None
    static_ip: Optional[str] = None
    static_mac: Optional[str] = None
    olt_id: Optional[str] = None
    onu_serial: Optional[str] = None
    onu_port: Optional[str] = None
    cto_id: Optional[str] = None
    cto_port: Optional[str] = None
    connection_status: Optional[str] = None
    last_seen: Optional[datetime] = None
    has_pending_invoice: bool = False
    last_invoice_due: Optional[datetime] = None
    raw_data: Dict = {}


class BeeswebContract(BaseModel):
    id: int
    client_id: int
    plan_id: int
    plan_name: str
    status: str
    billing_day: int
    start_date: Optional[datetime] = None
    end_date: Optional[datetime] = None
    value: Optional[float] = None
    discount: Optional[float] = None


class BeeswebAuthentication(BaseModel):
    id: int
    client_id: int
    contract_id: int
    type: str  # pppoe, hotspot, both
    login: str
    password_hash: Optional[str] = None
    server_id: int
    server_name: str
    plan_id: int
    plan_name: str
    ip_fixed: Optional[str] = None
    mac_fixed: Optional[str] = None
    status: str  # active, inactive
    tags: List[str] = []


class BeeswebInvoice(BaseModel):
    id: int
    client_id: int
    contract_id: int
    value: float
    due_date: datetime
    status: str  # pending, paid, overdue, cancelled
    payment_method: Optional[str] = None
    paid_at: Optional[datetime] = None
    observation: Optional[str] = None
    observation_date: Optional[datetime] = None


class BeeswebTicket(BaseModel):
    id: int
    client_id: int
    category: str  # instalacao, suporte, financeiro, outros
    priority: str  # baixa, media, alta
    subject: str
    message: str
    responsible_id: Optional[int] = None
    responsible_name: Optional[str] = None
    status: str  # aberto, em_andamento, resolvido, fechado
    created_at: datetime
    updated_at: datetime


class BeeswebCTO(BaseModel):
    id: int
    name: str
    address: str
    ports_total: int
    ports_used: int
    ports_free: int
    latitude: Optional[float] = None
    longitude: Optional[float] = None


class BeeswebOLT(BaseModel):
    id: int
    name: str
    ip: str
    port: int
    manufacturer: str  # huawei, fiberhome, zte, intelbras, etc.
    status: str  # online, offline
    username: str
    last_sync: Optional[datetime] = None


class BeeswebServer(BaseModel):
    id: int
    name: str
    ip: str
    api_port: int = 8728
    status: str  # connected, disconnected
    last_sync: Optional[datetime] = None
    mikrotik_version: Optional[str] = None


# ============================================================
# Client
# ============================================================

class BeeswebClient:
    """
    Beesweb ISP Management System Client.
    
    IMPORTANT: As per beesweb-isp-ops skill, there is NO public API documentation.
    This client supports:
    1. Browser automation (when authenticated session provided)
    2. API integration (if provider provides private API docs)
    3. Read-only mode by default
    
    For production use, prefer API integration if available.
    Browser automation should only be used in controlled context with human operator logged in.
    """
    
    def __init__(
        self,
        base_url: str = None,
        api_url: str = None,
        token: str = None,
        read_only: bool = True,
        timeout: int = None,
        session_cookie: str = None,
    ):
        self.base_url = base_url or settings.BEESWEB_BASE_URL
        self.api_url = api_url or settings.BEESWEB_API_URL
        self.token = token or settings.BEESWEB_TOKEN
        self.read_only = read_only or settings.BEESWEB_READ_ONLY
        self.timeout = timeout or settings.BEESWEB_TIMEOUT
        self.session_cookie = session_cookie
        
        self._http_client: Optional[httpx.AsyncClient] = None
        self._browser_session: Any = None  # For browser automation
        
    async def __aenter__(self):
        await self.connect()
        return self
        
    async def __aexit__(self, exc_type, exc_val, exc_tb):
        await self.close()
        
    async def connect(self):
        """Initialize HTTP client."""
        headers = {}
        if self.token:
            headers["Authorization"] = f"Bearer {self.token}"
        if self.session_cookie:
            headers["Cookie"] = self.session_cookie
            
        self._http_client = httpx.AsyncClient(
            base_url=self.api_url or self.base_url,
            headers=headers,
            timeout=httpx.Timeout(self.timeout),
            follow_redirects=True,
        )
        
    async def close(self):
        """Close connections."""
        if self._http_client:
            await self._http_client.aclose()
        if self._browser_session:
            await self._browser_session.close()
            
    def _check_write_permission(self, operation: str):
        """Check if write operations are allowed."""
        if self.read_only:
            raise BeeswebError(
                f"Write operation '{operation}' not allowed in read-only mode. "
                "Set BEESWEB_READ_ONLY=false and provide proper authentication.",
                code=403
            )
            
    # ============================================================
    # Client Lookup (Read Operations)
    # ============================================================
    
    async def lookup_client(
        self,
        phone: str = None,
        document: str = None,
        contract: str = None,
        login: str = None,
    ) -> List[BeeswebClient]:
        """
        Lookup client by phone, CPF/CNPJ, contract number, or PPPoE login.
        At least one parameter required.
        """
        if not any([phone, document, contract, login]):
            raise BeeswebError("At least one search parameter required")
            
        # Normalize inputs
        if phone:
            phone = re.sub(r"\D", "", phone)
        if document:
            document = re.sub(r"\D", "", document)
            
        params = {}
        if phone:
            params["telefone"] = phone
        if document:
            params["cpf_cnpj"] = document
        if contract:
            params["contrato"] = contract
        if login:
            params["login"] = login
            
        # Try API first
        if self.api_url and self.token:
            try:
                return await self._api_lookup_client(params)
            except Exception as e:
                logger.warning("beesweb_api_lookup_failed", error=str(e))
                
        # Fallback to browser automation (requires session)
        if self.session_cookie:
            return await self._browser_lookup_client(params)
            
        raise BeeswebError(
            "No API token or browser session available for client lookup",
            code=401
        )
        
    async def _api_lookup_client(self, params: Dict) -> List[BeeswebClient]:
        """Lookup via API (if available)."""
        response = await self._http_client.get("/api/clientes/busca", params=params)
        response.raise_for_status()
        data = response.json()
        return [BeeswebClient(**item) for item in data.get("results", [])]
        
    async def _browser_lookup_client(self, params: Dict) -> List[BeeswebClient]:
        """Lookup via browser automation."""
        # This would use browser_exec tool in practice
        # For now, return empty - requires actual browser session
        logger.warning("browser_lookup_not_implemented", params=params)
        return []
        
    async def get_client_by_id(self, client_id: int) -> Optional[BeeswebClient]:
        """Get client details by ID."""
        if self.api_url and self.token:
            response = await self._http_client.get(f"/api/clientes/{client_id}")
            if response.status_code == 404:
                return None
            response.raise_for_status()
            return BeeswebClient(**response.json())
            
        return None
        
    # ============================================================
    # Contract Operations
    # ============================================================
    
    async def get_client_contracts(self, client_id: int) -> List[BeeswebContract]:
        """Get contracts for a client."""
        if self.api_url and self.token:
            response = await self._http_client.get(f"/api/clientes/{client_id}/contratos")
            response.raise_for_status()
            data = response.json()
            return [BeeswebContract(**item) for item in data.get("results", [])]
        return []
        
    async def get_contract(self, contract_id: int) -> Optional[BeeswebContract]:
        """Get contract by ID."""
        if self.api_url and self.token:
            response = await self._http_client.get(f"/api/contratos/{contract_id}")
            if response.status_code == 404:
                return None
            response.raise_for_status()
            return BeeswebContract(**response.json())
        return None
        
    # ============================================================
    # Authentication (PPPoE/Hotspot)
    # ============================================================
    
    async def get_client_authentications(self, client_id: int) -> List[BeeswebAuthentication]:
        """Get PPPoE/Hotspot authentications for a client."""
        if self.api_url and self.token:
            response = await self._http_client.get(f"/api/clientes/{client_id}/autenticacoes")
            response.raise_for_status()
            data = response.json()
            return [BeeswebAuthentication(**item) for item in data.get("results", [])]
        return []
        
    async def get_authentication_by_login(self, login: str) -> Optional[BeeswebAuthentication]:
        """Get authentication by PPPoE/Hotspot login."""
        if self.api_url and self.token:
            response = await self._http_client.get("/api/autenticacoes/busca", params={"login": login})
            response.raise_for_status()
            data = response.json()
            results = data.get("results", [])
            return BeeswebAuthentication(**results[0]) if results else None
        return None
        
    # ============================================================
    # Financial
    # ============================================================
    
    async def get_client_invoices(
        self,
        client_id: int,
        status: str = None,
        limit: int = 50,
    ) -> List[BeeswebInvoice]:
        """Get invoices for a client."""
        if self.api_url and self.token:
            params = {"limit": limit}
            if status:
                params["status"] = status
            response = await self._http_client.get(f"/api/clientes/{client_id}/faturas", params=params)
            response.raise_for_status()
            data = response.json()
            return [BeeswebInvoice(**item) for item in data.get("results", [])]
        return []
        
    async def get_pending_invoices(self, client_id: int) -> List[BeeswebInvoice]:
        """Get pending/overdue invoices."""
        return await self.get_client_invoices(client_id, status="pending")
        
    async def release_client_by_observation(
        self,
        invoice_id: int,
        observation_date: datetime,
        reason: str,
        operator: str,
    ) -> bool:
        """
        Release client by observation (confiança).
        REQUIRES write permission and human approval.
        """
        self._check_write_permission("release_client")
        
        if self.api_url and self.token:
            response = await self._http_client.patch(
                f"/api/faturas/{invoice_id}",
                json={
                    "situacao": "observacao",
                    "data_observacao": observation_date.isoformat(),
                    "observacao": f"Liberação por confiança: {reason}. Operador: {operator}",
                }
            )
            response.raise_for_status()
            return True
        return False
        
    # ============================================================
    # Tickets / Work Orders
    # ============================================================
    
    async def create_ticket(
        self,
        client_id: int,
        category: str,
        priority: str,
        subject: str,
        message: str,
        responsible_id: int = None,
    ) -> Optional[BeeswebTicket]:
        """
        Create a ticket/work order.
        REQUIRES write permission and human approval.
        """
        self._check_write_permission("create_ticket")
        
        if self.api_url and self.token:
            response = await self._http_client.post(
                "/api/chamados",
                json={
                    "cliente_id": client_id,
                    "categoria": category,
                    "prioridade": priority,
                    "assunto": subject,
                    "mensagem": message,
                    "responsavel_id": responsible_id,
                }
            )
            response.raise_for_status()
            return BeeswebTicket(**response.json())
        return None
        
    async def get_client_tickets(
        self,
        client_id: int,
        status: str = None,
        limit: int = 50,
    ) -> List[BeeswebTicket]:
        """Get tickets for a client."""
        if self.api_url and self.token:
            params = {"limit": limit}
            if status:
                params["status"] = status
            response = await self._http_client.get(f"/api/clientes/{client_id}/chamados", params=params)
            response.raise_for_status()
            data = response.json()
            return [BeeswebTicket(**item) for item in data.get("results", [])]
        return []
        
    # ============================================================
    # Network / Servers
    # ============================================================
    
    async def get_servers(self) -> List[BeeswebServer]:
        """Get MikroTik servers configured in Beesweb."""
        if self.api_url and self.token:
            response = await self._http_client.get("/api/rede/servidores")
            response.raise_for_status()
            data = response.json()
            return [BeeswebServer(**item) for item in data.get("results", [])]
        return []
        
    async def get_server_status(self, server_id: int) -> Optional[BeeswebServer]:
        """Get server connection status."""
        if self.api_url and self.token:
            response = await self._http_client.get(f"/api/rede/servidores/{server_id}/status")
            if response.status_code == 404:
                return None
            response.raise_for_status()
            return BeeswebServer(**response.json())
        return None
        
    # ============================================================
    # OLT / ONU
    # ============================================================
    
    async def get_olts(self) -> List[BeeswebOLT]:
        """Get OLTs configured in Beesweb."""
        if self.api_url and self.token:
            response = await self._http_client.get("/api/rede/olts")
            response.raise_for_status()
            data = response.json()
            return [BeeswebOLT(**item) for item in data.get("results", [])]
        return []
        
    async def get_olt_onus(self, olt_id: int) -> List[Dict]:
        """Get ONUs authorized on an OLT."""
        if self.api_url and self.token:
            response = await self._http_client.get(f"/api/rede/olts/{olt_id}/onus")
            response.raise_for_status()
            return response.json().get("results", [])
        return []
        
    async def authorize_onu(
        self,
        olt_id: int,
        pon_port: str,
        onu_id: int,
        serial_number: str,
        profile: str,
        vlan: int,
        client_id: int = None,
    ) -> bool:
        """
        Authorize ONU on OLT.
        REQUIRES write permission and human approval.
        """
        self._check_write_permission("authorize_onu")
        
        if self.api_url and self.token:
            response = await self._http_client.post(
                f"/api/rede/olts/{olt_id}/onus",
                json={
                    "pon_port": pon_port,
                    "onu_id": onu_id,
                    "serial_number": serial_number,
                    "profile": profile,
                    "vlan": vlan,
                    "cliente_id": client_id,
                }
            )
            response.raise_for_status()
            return True
        return False
        
    # ============================================================
    # CTO
    # ============================================================
    
    async def get_ctos(self) -> List[BeeswebCTO]:
        """Get CTOs."""
        if self.api_url and self.token:
            response = await self._http_client.get("/api/rede/ctos")
            response.raise_for_status()
            data = response.json()
            return [BeeswebCTO(**item) for item in data.get("results", [])]
        return []
        
    async def get_cto_ports(self, cto_id: int) -> List[Dict]:
        """Get CTO port occupancy."""
        if self.api_url and self.token:
            response = await self._http_client.get(f"/api/rede/ctos/{cto_id}/portas")
            response.raise_for_status()
            return response.json().get("results", [])
        return []
        
    async def assign_cto_port(
        self,
        cto_id: int,
        port: str,
        login: str,
    ) -> bool:
        """Assign client login to CTO port."""
        self._check_write_permission("assign_cto_port")
        
        if self.api_url and self.token:
            response = await self._http_client.post(
                f"/api/rede/ctos/{cto_id}/portas/{port}/associar",
                json={"login": login}
            )
            response.raise_for_status()
            return True
        return False
        
    # ============================================================
    # Logs / Monitoring
    # ============================================================
    
    async def get_connection_logs(
        self,
        client_id: int = None,
        login: str = None,
        start_date: datetime = None,
        end_date: datetime = None,
        limit: int = 100,
    ) -> List[Dict]:
        """Get connection logs (PPPoE sessions, radius logs)."""
        if self.api_url and self.token:
            params = {"limit": limit}
            if client_id:
                params["cliente_id"] = client_id
            if login:
                params["login"] = login
            if start_date:
                params["data_inicio"] = start_date.isoformat()
            if end_date:
                params["data_fim"] = end_date.isoformat()
            response = await self._http_client.get("/api/monitoramento/logs-conexao", params=params)
            response.raise_for_status()
            return response.json().get("results", [])
        return []
        
    async def get_online_clients(self) -> List[Dict]:
        """Get currently online clients (Monitoramento > Clientes On/Off)."""
        if self.api_url and self.token:
            response = await self._http_client.get("/api/monitoramento/clientes-online")
            response.raise_for_status()
            return response.json().get("results", [])
        return []
        
    # ============================================================
    # Browser Automation Helpers (for when no API)
    # ============================================================
    
    async def set_browser_session(self, browser_session: Any):
        """Set browser session for automation (from browser_exec tool)."""
        self._browser_session = browser_session
        
    async def browser_navigate_to_client(self, client_id: int) -> bool:
        """Navigate to client page in browser."""
        if not self._browser_session:
            raise BeeswebError("No browser session available")
        # Implementation would use browser_exec tool
        return False
        
    async def browser_navigate_to_contract(self, contract_id: int) -> bool:
        """Navigate to contract page in browser."""
        if not self._browser_session:
            raise BeeswebError("No browser session available")
        return False
        
    def mask_document(self, document: str) -> str:
        """Mask CPF/CNPJ for logging."""
        doc = re.sub(r"\D", "", document)
        if len(doc) == 11:  # CPF
            return f"{doc[:3]}.xxx.xxx-{doc[-2:]}"
        elif len(doc) == 14:  # CNPJ
            return f"{doc[:2]}.xxx.xxx/{doc[8:12]}-{doc[-2:]}"
        return "xxx"
        
    def mask_phone(self, phone: str) -> str:
        """Mask phone for logging."""
        phone = re.sub(r"\D", "", phone)
        if len(phone) >= 10:
            return f"({phone[:2]}) xxxx-{phone[-4:]}"
        return "xxx"
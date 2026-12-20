"""
NetAdmin Monitor - Zabbix API Client
Based on zabbix-ops skill patterns for rate limiting and batch operations
"""
import asyncio
import time
from typing import Any, Dict, List, Optional, Union
from uuid import UUID

import httpx
from pydantic import BaseModel

from app.core.config import settings
from app.core.logging import get_logger

logger = get_logger(__name__)


class ZabbixAPIError(Exception):
    def __init__(self, code: int, message: str, data: str = ""):
        self.code = code
        self.message = message
        self.data = data
        super().__init__(f"Zabbix API Error {code}: {message} - {data}")


class ZabbixHost(BaseModel):
    hostid: Optional[str] = None
    host: str
    name: str
    status: int = 0  # 0=enabled, 1=disabled
    interfaces: List[Dict] = []
    groups: List[Dict] = []
    templates: List[Dict] = []
    macros: List[Dict] = []
    inventory_mode: int = 0


class ZabbixProblem(BaseModel):
    eventid: str
    name: str
    severity: int
    clock: int
    hosts: List[Dict]
    acknowledged: bool = False


class ZabbixTemplate(BaseModel):
    templateid: Optional[str] = None
    host: str
    name: str
    groups: List[Dict] = []


class ZabbixItem(BaseModel):
    itemid: Optional[str] = None
    name: str
    key_: str
    hostid: str
    type: int = 0
    value_type: int = 3
    delay: str = "1m"
    history: str = "7d"
    trends: str = "365d"
    interfaceid: Optional[str] = None


class ZabbixTrigger(BaseModel):
    triggerid: Optional[str] = None
    description: str
    expression: str
    priority: int = 2
    hostid: str


class ZabbixClient:
    """
    Async Zabbix API client with rate limiting and batch operations.
    Follows zabbix-ops skill patterns:
    - Max 5 parallel requests (PHP-FPM workers)
    - Batch items in groups of 50
    - Batch triggers in groups of 30
    - 200ms throttle between batches
    - Exponential backoff on -32500/-32603 errors
    """
    
    def __init__(
        self,
        url: str = None,
        token: str = None,
        user: str = None,
        password: str = None,
        timeout: int = None,
    ):
        self.url = url or settings.ZABBIX_URL
        self.token = token or settings.ZABBIX_TOKEN
        self.user = user or settings.ZABBIX_USER
        self.password = password or settings.ZABBIX_PASS
        self.timeout = timeout or settings.ZABBIX_TIMEOUT
        self.batch_size = settings.ZABBIX_BATCH_SIZE
        self.throttle_ms = settings.ZABBIX_THROTTLE_MS
        
        self._client: Optional[httpx.AsyncClient] = None
        self._auth_token: Optional[str] = None
        self._semaphore = asyncio.Semaphore(5)  # Max 5 concurrent requests
        
    async def __aenter__(self):
        await self.connect()
        return self
        
    async def __aexit__(self, exc_type, exc_val, exc_tb):
        await self.close()
        
    async def connect(self):
        """Initialize HTTP client and authenticate."""
        self._client = httpx.AsyncClient(
            timeout=httpx.Timeout(self.timeout),
            limits=httpx.Limits(max_connections=10, max_keepalive_connections=5),
        )
        await self._authenticate()
        
    async def close(self):
        """Close HTTP client."""
        if self._client:
            await self._client.aclose()
            self._client = None
            
    async def _authenticate(self):
        """Authenticate with Zabbix API."""
        if self.token:
            # Use API token (Zabbix 5.4+)
            self._auth_token = self.token
            # Verify token works
            await self._call("user.checkAuthentication", {"token": self.token})
        else:
            # Use user/password login
            result = await self._call("user.login", {
                "username": self.user,
                "password": self.password,
            })
            self._auth_token = result
            
    def _get_headers(self) -> Dict[str, str]:
        headers = {"Content-Type": "application/json-rpc"}
        if self._auth_token:
            headers["Authorization"] = f"Bearer {self._auth_token}"
        return headers
        
    async def _call(
        self,
        method: str,
        params: Dict[str, Any],
        max_retries: int = 5,
    ) -> Any:
        """Make JSON-RPC call with rate limiting and retry logic."""
        if not self._client:
            await self.connect()
            
        async with self._semaphore:
            payload = {
                "jsonrpc": "2.0",
                "method": method,
                "params": params,
                "id": 1,
            }
            
            # Zabbix >= 6.4/7.0: credentials go only in the Authorization: Bearer header
            # (see _get_headers); "auth"/"sessionid" in the body are rejected.
            delay = 1
            for attempt in range(max_retries):
                try:
                    response = await self._client.post(
                        self.url,
                        json=payload,
                        headers=self._get_headers(),
                    )
                    response.raise_for_status()
                    data = response.json()
                    
                    if "error" in data:
                        error = data["error"]
                        code = error.get("code", -32603)
                        message = error.get("message", "Unknown error")
                        data_str = error.get("data", "")
                        
                        # Rate limit / lock errors - retry with backoff
                        if code in (-32500, -32603):
                            logger.warning(
                                "zabbix_rate_limit",
                                code=code,
                                message=message,
                                attempt=attempt + 1,
                                delay=delay,
                            )
                            await asyncio.sleep(delay)
                            delay *= 2
                            continue
                            
                        raise ZabbixAPIError(code, message, data_str)
                        
                    return data.get("result")
                    
                except httpx.TimeoutException:
                    logger.warning("zabbix_timeout", method=method, attempt=attempt + 1)
                    if attempt == max_retries - 1:
                        raise ZabbixAPIError(-32603, "Request timeout")
                    await asyncio.sleep(delay)
                    delay *= 2
                    
                except httpx.HTTPStatusError as e:
                    if e.response.status_code == 504:
                        # PHP-FPM timeout
                        logger.warning("zabbix_gateway_timeout", method=method, attempt=attempt + 1)
                        if attempt == max_retries - 1:
                            raise ZabbixAPIError(-32603, "Gateway timeout")
                        await asyncio.sleep(delay)
                        delay *= 2
                        continue
                    raise
                    
            raise ZabbixAPIError(-32603, "Max retries exceeded")
            
    async def _throttle(self):
        """Throttle between batches."""
        await asyncio.sleep(self.throttle_ms / 1000)
        
    # ============================================================
    # Host Operations
    # ============================================================
    
    async def get_hosts(
        self,
        filter_: Dict = None,
        output: List[str] = None,
        select_groups: str = "extend",
        select_templates: str = "extend",
        select_interfaces: str = "extend",
        select_macros: str = "extend",
        select_inventory: str = "extend",
    ) -> List[Dict]:
        """Get hosts with optional filters."""
        params = {
            "output": output or ["hostid", "host", "name", "status"],
            "selectGroups": select_groups,
            "selectTemplates": select_templates,
            "selectInterfaces": select_interfaces,
            "selectMacros": select_macros,
            "selectInventory": select_inventory,
        }
        if filter_:
            params["filter"] = filter_
            
        return await self._call("host.get", params)
        
    async def create_host(self, host: ZabbixHost) -> str:
        """Create a single host."""
        result = await self._call("host.create", host.model_dump(exclude_none=True))
        return result["hostids"][0]
        
    async def create_hosts_batch(self, hosts: List[ZabbixHost]) -> List[str]:
        """Create multiple hosts in batches."""
        host_dicts = [h.model_dump(exclude_none=True) for h in hosts]
        return await self._batch_create("host.create", host_dicts)
        
    async def update_host(self, hostid: str, **kwargs) -> bool:
        """Update a host."""
        params = {"hostid": hostid, **kwargs}
        result = await self._call("host.update", params)
        return bool(result.get("hostids"))
        
    async def delete_host(self, hostid: str) -> bool:
        """Delete a host."""
        result = await self._call("host.delete", [hostid])
        return bool(result.get("hostids"))
        
    async def mass_add_templates(self, templateids: List[str], hostids: List[str]) -> bool:
        """Link templates to multiple hosts efficiently (template.massadd)."""
        result = await self._call("template.massadd", {
            "templates": [{"templateid": tid} for tid in templateids],
            "hosts": [{"hostid": hid} for hid in hostids],
        })
        return True
        
    # ============================================================
    # Template Operations
    # ============================================================
    
    async def get_templates(
        self,
        filter_: Dict = None,
        output: List[str] = None,
    ) -> List[Dict]:
        """Get templates."""
        params = {
            "output": output or ["templateid", "host", "name"],
        }
        if filter_:
            params["filter"] = filter_
        return await self._call("template.get", params)
        
    async def create_template(self, template: ZabbixTemplate) -> str:
        """Create a template."""
        result = await self._call("template.create", template.model_dump(exclude_none=True))
        return result["templateids"][0]
        
    # ============================================================
    # Item Operations (with batching)
    # ============================================================
    
    async def create_items_batch(self, items: List[ZabbixItem]) -> List[str]:
        """Create items in batches of 50."""
        item_dicts = [i.model_dump(exclude_none=True) for i in items]
        return await self._batch_create("item.create", item_dicts, batch_size=50)
        
    async def get_items(
        self,
        hostids: List[str] = None,
        filter_: Dict = None,
        output: List[str] = None,
    ) -> List[Dict]:
        """Get items."""
        params = {
            "output": output or ["itemid", "name", "key_", "hostid", "delay"],
        }
        if hostids:
            params["hostids"] = hostids
        if filter_:
            params["filter"] = filter_
        return await self._call("item.get", params)
        
    # ============================================================
    # Trigger Operations (with batching)
    # ============================================================
    
    async def create_triggers_batch(self, triggers: List[ZabbixTrigger]) -> List[str]:
        """Create triggers in batches of 30."""
        trigger_dicts = [t.model_dump(exclude_none=True) for t in triggers]
        return await self._batch_create("trigger.create", trigger_dicts, batch_size=30)
        
    async def get_triggers(
        self,
        hostids: List[str] = None,
        filter_: Dict = None,
        output: List[str] = None,
        select_last_event: str = "extend",
    ) -> List[Dict]:
        """Get triggers."""
        params = {
            "output": output or ["triggerid", "description", "priority", "status", "value"],
            "selectLastEvent": select_last_event,
        }
        if hostids:
            params["hostids"] = hostids
        if filter_:
            params["filter"] = filter_
        return await self._call("trigger.get", params)
        
    # ============================================================
    # Problem/Alert Operations
    # ============================================================
    
    async def get_problems(
        self,
        hostids: List[str] = None,
        severities: List[int] = None,
        recent: bool = False,
        limit: int = 50,
    ) -> List[Dict]:
        """Get active problems."""
        params = {
            "output": "extend",
            "selectAcknowledges": "extend",
            "recent": recent,
            "sortfield": ["eventid"],
            "sortorder": "DESC",
            "limit": limit,
        }
        if hostids:
            params["hostids"] = hostids
        if severities:
            params["severities"] = severities
            
        return await self._call("problem.get", params)
        
    async def acknowledge_problem(
        self,
        eventids: List[str],
        message: str = "Acknowledged via NetAdmin",
        action: int = 6,  # 2=acknowledge + 4=add message
    ) -> bool:
        """Acknowledge problem(s)."""
        result = await self._call("event.acknowledge", {
            "eventids": eventids,
            "action": action,
            "message": message,
        })
        return bool(result.get("eventids"))
        
    # ============================================================
    # Maintenance Windows
    # ============================================================
    
    async def create_maintenance(
        self,
        name: str,
        hostids: List[str],
        active_since: int,
        active_till: int,
        timeperiods: List[Dict] = None,
    ) -> str:
        """Create maintenance window."""
        params = {
            "name": name,
            "hosts": [{"hostid": hid} for hid in hostids],
            "active_since": active_since,
            "active_till": active_till,
            "timeperiods": timeperiods or [{
                "timeperiod_type": 0,
                "start_date": active_since,
                "period": active_till - active_since,
            }],
        }
        result = await self._call("maintenance.create", params)
        return result["maintenanceids"][0]
        
    # ============================================================
    # History/Metrics
    # ============================================================
    
    async def get_history(
        self,
        itemids: List[str],
        time_from: int,
        time_till: int = None,
        history_type: int = 0,  # 0=float, 1=str, 2=log, 3=uint, 4=text
        limit: int = 1000,
    ) -> List[Dict]:
        """Get metric history."""
        params = {
            "itemids": itemids,
            "time_from": time_from,
            "history": history_type,
            "limit": limit,
            "sortfield": "clock",
            "sortorder": "ASC",
        }
        if time_till:
            params["time_till"] = time_till
        return await self._call("history.get", params)
        
    # ============================================================
    # Discovery
    # ============================================================
    
    async def get_discovery_rules(self) -> List[Dict]:
        """Get discovery rules."""
        return await self._call("discoveryrule.get", {"output": "extend"})
        
    # ============================================================
    # Import/Export
    # ============================================================
    
    async def import_configuration(
        self,
        source: str,  # base64 encoded XML/YAML
        format: str = "xml",
        rules: Dict = None,
    ) -> Dict:
        """Import configuration from XML/YAML."""
        params = {
            "format": format,
            "source": source,
            "rules": rules or {
                "templates": {"createMissing": True, "updateExisting": True},
                "items": {"createMissing": True, "updateExisting": True},
                "triggers": {"createMissing": True, "updateExisting": True},
                "hosts": {"createMissing": True, "updateExisting": True},
            },
        }
        return await self._call("configuration.import", params)
        
    async def export_configuration(
        self,
        hostids: List[str] = None,
        templateids: List[str] = None,
        format: str = "xml",
    ) -> str:
        """Export configuration to XML/YAML."""
        params = {"format": format, "options": {}}
        if hostids:
            params["options"]["hosts"] = hostids
        if templateids:
            params["options"]["templates"] = templateids
        result = await self._call("configuration.export", params)
        return result  # base64 encoded
        
    # ============================================================
    # Internal Helpers
    # ============================================================
    
    async def _batch_create(
        self,
        method: str,
        items: List[Dict],
        batch_size: int = None,
    ) -> List[str]:
        """Create items in batches with throttling."""
        batch_size = batch_size or self.batch_size
        all_ids = []
        
        for i in range(0, len(items), batch_size):
            batch = items[i:i + batch_size]
            logger.info(f"zabbix_batch_create", method=method, batch=i // batch_size + 1, size=len(batch))
            
            result = await self._call(method, batch)
            ids = result.get(f"{method.split('.')[0]}ids", [])
            all_ids.extend(ids)
            
            if i + batch_size < len(items):
                await self._throttle()
                
        return all_ids
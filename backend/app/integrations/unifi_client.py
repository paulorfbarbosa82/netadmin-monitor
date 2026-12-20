"""
NetAdmin Monitor - UniFi / Ubiquiti Integration Client

Supports:
- UniFi OS consoles (UDM/UDM-Pro/UDM-SE/UCG/Cloud Key Gen2+): login at /api/auth/login,
  Network API proxied under /proxy/network/...
- Standalone UniFi Network Controller (self-hosted): login at /api/login, API at /api/...

Authentication uses a local management account (username/password). The session cookie
(and CSRF token when provided by UniFi OS) is reused for subsequent requests.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Optional
from urllib.parse import urlsplit

import httpx


class UnifiAuthError(Exception):
    pass


@dataclass
class UnifiLoginResult:
    mode: str  # "unifi_os" | "controller"
    base_api: str
    site: str


def _normalize_base_url(url: str) -> str:
    url = (url or "").strip().rstrip("/")
    if not url:
        raise ValueError("URL base é obrigatória")
    if "://" not in url:
        url = f"https://{url}"
    parts = urlsplit(url)
    if not parts.scheme or not parts.netloc:
        raise ValueError("URL base inválida")
    return f"{parts.scheme}://{parts.netloc}"


class UniFiClient:
    def __init__(
        self,
        base_url: str,
        username: str,
        password: str,
        site: str = "default",
        verify_ssl: bool = False,
        timeout: int = 20,
    ):
        self.base_url = _normalize_base_url(base_url)
        self.username = username
        self.password = password
        self.site = site or "default"
        self.verify_ssl = verify_ssl
        self.timeout = timeout
        self._client: Optional[httpx.AsyncClient] = None
        self._mode: Optional[str] = None  # unifi_os | controller
        self._csrf_token: Optional[str] = None

    async def __aenter__(self) -> "UniFiClient":
        self._client = httpx.AsyncClient(
            base_url=self.base_url,
            verify=self.verify_ssl,
            timeout=self.timeout,
            follow_redirects=True,
            headers={"Accept": "application/json"},
        )
        await self.login()
        return self

    async def __aexit__(self, exc_type, exc_val, exc_tb) -> None:
        try:
            await self.logout()
        finally:
            if self._client:
                await self._client.aclose()
                self._client = None

    @property
    def client(self) -> httpx.AsyncClient:
        if not self._client:
            raise RuntimeError("Client not initialized (use 'async with')")
        return self._client

    def _headers(self) -> dict[str, str]:
        headers: dict[str, str] = {}
        if self._csrf_token:
            headers["x-csrf-token"] = self._csrf_token
        return headers

    def _capture_csrf(self, response: httpx.Response) -> None:
        token = response.headers.get("x-csrf-token") or response.headers.get("X-CSRF-Token")
        if not token:
            try:
                payload = response.json()
                if isinstance(payload, dict):
                    token = payload.get("csrfToken") or payload.get("csrf_token") or payload.get("token")
            except Exception:
                pass
        if token:
            self._csrf_token = str(token)
        # UniFi OS also returns token cookie name variations; header/body token is the reliable one.
        cookie_token = response.cookies.get("TOKEN")  # not csrf, but indicates session
        _ = cookie_token

    async def login(self) -> UnifiLoginResult:
        """Authenticate against UniFi OS first, then fall back to standalone controller."""
        # UniFi OS (UDM/UCG/UCK Gen2+)
        os_err: Optional[str] = None
        try:
            r = await self.client.post(
                "/api/auth/login",
                json={"username": self.username, "password": self.password, "rememberMe": False},
            )
            if r.status_code == 200:
                self._capture_csrf(r)
                self._mode = "unifi_os"
                # confirm session works
                return UnifiLoginResult(mode=self._mode, base_api=self._api_prefix(), site=self.site)
            # 401/403 means endpoint exists but creds bad; don't fall back silently
            if r.status_code in (401, 403):
                detail = self._extract_error(r)
                raise UnifiAuthError(f"Falha de autenticação UniFi OS: {detail}")
            os_err = f"HTTP {r.status_code}"
        except UnifiAuthError:
            raise
        except Exception as e:
            os_err = str(e)

        # Standalone Network Controller
        r = await self.client.post(
            "/api/login",
            json={"username": self.username, "password": self.password, "remember": False},
        )
        if r.status_code == 200:
            self._capture_csrf(r)
            self._mode = "controller"
            return UnifiLoginResult(mode=self._mode, base_api=self._api_prefix(), site=self.site)
        if r.status_code in (401, 403):
            detail = self._extract_error(r)
            raise UnifiAuthError(f"Falha de autenticação UniFi Controller: {detail}")

        raise UnifiAuthError(
            f"Não foi possível autenticar (UniFi OS: {os_err}; Controller: HTTP {r.status_code})"
        )

    async def logout(self) -> None:
        if not self._client or not self._mode:
            return
        try:
            if self._mode == "unifi_os":
                await self.client.post("/api/auth/logout", headers=self._headers())
            else:
                await self.client.post("/api/logout", headers=self._headers())
        except Exception:
            pass

    def _api_prefix(self) -> str:
        if self._mode == "unifi_os":
            return f"/proxy/network/api/s/{self.site}"
        return f"/api/s/{self.site}"

    def _extract_error(self, response: httpx.Response) -> str:
        try:
            data = response.json()
            if isinstance(data, dict):
                for key in ("message", "error", "detail", "msg"):
                    val = data.get(key)
                    if isinstance(val, str) and val:
                        return val
                meta = data.get("meta")
                if isinstance(meta, dict) and meta.get("msg"):
                    return str(meta["msg"])
        except Exception:
            pass
        text = (response.text or "").strip()
        return text[:200] if text else f"HTTP {response.status_code}"

    def _unwrap(self, response: httpx.Response) -> Any:
        response.raise_for_status()
        data = response.json()
        if isinstance(data, dict) and "data" in data:
            # UniFi API wraps payload as {"meta": {...}, "data": [...]}
            meta = data.get("meta")
            if isinstance(meta, dict) and meta.get("rc") == "error":
                raise RuntimeError(str(meta.get("msg") or "Erro na API UniFi"))
            return data["data"]
        return data

    async def get(self, path: str, params: Optional[dict[str, Any]] = None) -> Any:
        """GET a Network API path (relative to site prefix), e.g. '/stat/health'."""
        if not self._mode:
            raise RuntimeError("Not authenticated")
        url = f"{self._api_prefix()}{path}"
        r = await self.client.get(url, params=params, headers=self._headers())
        if r.status_code == 401:
            # one re-auth attempt
            await self.login()
            r = await self.client.get(url, params=params, headers=self._headers())
        self._capture_csrf(r)
        return self._unwrap(r)

    async def get_self(self) -> dict[str, Any]:
        """Return info about the logged-in account (works on both modes)."""
        if not self._mode:
            raise RuntimeError("Not authenticated")
        if self._mode == "unifi_os":
            r = await self.client.get("/api/users/self", headers=self._headers())
            self._capture_csrf(r)
            r.raise_for_status()
            data = r.json()
            return data if isinstance(data, dict) else {"data": data}
        # controller: /api/self
        r = await self.client.get("/api/self", headers=self._headers())
        self._capture_csrf(r)
        return self._unwrap(r)

    async def get_sites(self) -> list[dict[str, Any]]:
        """List sites (uses non-site-scoped endpoint)."""
        if not self._mode:
            raise RuntimeError("Not authenticated")
        if self._mode == "unifi_os":
            url = "/proxy/network/api/self/sites"
        else:
            url = "/api/self/sites"
        r = await self.client.get(url, headers=self._headers())
        self._capture_csrf(r)
        data = self._unwrap(r)
        return data if isinstance(data, list) else []

    async def get_health(self) -> list[dict[str, Any]]:
        data = await self.get("/stat/health")
        return data if isinstance(data, list) else []

    async def get_devices(self) -> list[dict[str, Any]]:
        data = await self.get("/stat/device")
        return data if isinstance(data, list) else []

    async def get_clients(self) -> list[dict[str, Any]]:
        data = await self.get("/stat/sta")
        return data if isinstance(data, list) else []

    async def get_sysinfo(self) -> dict[str, Any]:
        data = await self.get("/stat/sysinfo")
        if isinstance(data, list):
            return data[0] if data else {}
        return data if isinstance(data, dict) else {}

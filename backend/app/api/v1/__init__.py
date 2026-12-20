"""
NetAdmin Monitor - API v1 Router
Every router (except /auth) requires an authenticated user holding <resource>:read (GET) or <resource>:write (others).
"""
from fastapi import APIRouter, Depends

from app.api.v1 import alerts, auth, catalog, config, devices, integrations, interfaces, monitoring, snmp, topology, users
from app.core.authz import require_perm

api_router = APIRouter()
api_router.include_router(auth.router, prefix="/auth", tags=["auth"])


def _guard(resource: str):
    return [Depends(require_perm(resource))]


api_router.include_router(users.router, prefix="", tags=["users"], dependencies=_guard("users"))
api_router.include_router(catalog.sites_router, prefix="/sites", tags=["sites"], dependencies=_guard("devices"))
api_router.include_router(catalog.device_types_router, prefix="/device-types", tags=["device-types"], dependencies=_guard("devices"))
api_router.include_router(snmp.router, prefix="/snmp", tags=["snmp"], dependencies=_guard("snmp"))
api_router.include_router(devices.router, prefix="/devices", tags=["devices"], dependencies=_guard("devices"))
api_router.include_router(interfaces.router, prefix="/interfaces", tags=["interfaces"], dependencies=_guard("devices"))
api_router.include_router(monitoring.router, prefix="/monitoring", tags=["monitoring"], dependencies=_guard("monitoring"))
api_router.include_router(config.router, prefix="/config", tags=["config"], dependencies=_guard("config"))
api_router.include_router(integrations.router, prefix="/integrations", tags=["integrations"], dependencies=_guard("integrations"))
api_router.include_router(topology.router, prefix="/topology", tags=["topology"], dependencies=_guard("topology"))
api_router.include_router(alerts.router, prefix="/alerts", tags=["alerts"], dependencies=_guard("alerts"))

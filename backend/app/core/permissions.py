"""
Permission catalog. A permission is "<resource>:read" or "<resource>:write"; "*" = everything.
Write implies read. Each API router is mapped to one resource (see api/v1/__init__.py).
"""
RESOURCES = {
    "devices": "Dispositivos, interfaces, sites e modelos",
    "monitoring": "Monitoramento e regras de alerta",
    "alerts": "Alertas",
    "topology": "Topologia",
    "config": "Configuração (backups, mudanças, templates)",
    "integrations": "Integrações (Zabbix, NetBox, MikroTik, OLT...)",
    "snmp": "Descoberta SNMP e communities",
    "users": "Usuários e grupos de permissões",
}

ALL_PERMISSIONS = [f"{r}:{a}" for r in RESOURCES for a in ("read", "write")]


def has_permission(perms: set, resource: str, write: bool) -> bool:
    if "*" in perms:
        return True
    if write:
        return f"{resource}:write" in perms
    return f"{resource}:read" in perms or f"{resource}:write" in perms


def is_valid_permission(code: str) -> bool:
    return code == "*" or code in ALL_PERMISSIONS

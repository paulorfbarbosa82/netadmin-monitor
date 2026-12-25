"""
Device management access detection and launch option builder.

Profiles:
  switch    -> L2/L3 switches: SSH or browser (HTTP/HTTPS)
  mikrotik  -> RouterOS: WinBox or WebFig (plus SSH fallback)
  windows   -> Windows servers: RDP
  linux     -> Linux/UNIX servers: SSH
  other     -> generic: SSH, RDP, browser

Credentials (passwords) are never stored or embedded in links.
"""
import enum
from typing import Any, Dict, List, Optional
from urllib.parse import quote


class AccessProfile(str, enum.Enum):
    AUTO = "auto"
    SWITCH = "switch"
    MIKROTIK = "mikrotik"
    WINDOWS = "windows"
    LINUX = "linux"
    OTHER = "other"


PROFILE_LABELS: Dict[str, str] = {
    "auto": "Automático",
    "switch": "Switch L2/L3",
    "mikrotik": "MikroTik (RouterOS)",
    "windows": "Servidor Windows",
    "linux": "Servidor Linux",
    "other": "Genérico",
}

_LINUX_KEYS = ("linux", "ubuntu", "debian", "centos", "redhat", "rocky", "alpine", "fedora", "freebsd", "net-snmp", "snmpd")
_WINDOWS_KEYS = ("windows", "microsoft", "win32", "win64", "server 201", "server 202")
_SWITCH_KEYS = ("switch", "catalyst", "nexus", "crs", "arubaos", "arista", "junos", "fortiswitch")
_NON_SSH_PORTS = {161, 80, 443, 8291, 3389}


def detect_platform_from_snmp(sys_descr: Optional[str], vendor: Optional[str] = None) -> Optional[str]:
    """Best-effort OS/platform hint from SNMP sysDescr / vendor."""
    text = " ".join(filter(None, [sys_descr, vendor])).lower()
    if "routeros" in text or "mikrotik" in text:
        return "routeros"
    if any(k in text for k in _WINDOWS_KEYS):
        return "windows"
    if any(k in text for k in _LINUX_KEYS):
        return "linux"
    if any(k in text for k in ("cisco", "ios", "nx-os")):
        return "ios"
    if "fortigate" in text:
        return "fortios"
    if "huawei" in text:
        return "vrp"
    return None


def detect_access_profile(
    *,
    access_profile: Optional[str] = "auto",
    role: Optional[str] = "",
    platform: Optional[str] = "",
    vendor: Optional[str] = "",
    manufacturer: Optional[str] = "",
    model: Optional[str] = "",
    sys_descr: Optional[str] = "",
) -> str:
    """Return the effective profile, honoring an explicit manual choice."""
    if access_profile and access_profile != AccessProfile.AUTO.value:
        return access_profile
    text = " ".join(filter(None, [platform, vendor, manufacturer, model, sys_descr, role])).lower()
    if "routeros" in text or "mikrotik" in text:
        return AccessProfile.MIKROTIK.value
    if any(k in text for k in _WINDOWS_KEYS):
        return AccessProfile.WINDOWS.value
    if any(k in text for k in _SWITCH_KEYS) or role == "switch":
        return AccessProfile.SWITCH.value
    if any(k in text for k in _LINUX_KEYS):
        return AccessProfile.LINUX.value
    return AccessProfile.OTHER.value


def _user_prefix(username: Optional[str]) -> str:
    return f"{quote(username, safe='')}@" if username else ""


def _option(
    id_: str,
    label: str,
    kind: str,
    url: str,
    command: str,
    hint: str,
    port: Optional[int] = None,
) -> Dict[str, Any]:
    return {
        "id": id_,
        "label": label,
        "kind": kind,
        "url": url,
        "command": command,
        "hint": hint,
        "port": port,
    }


def build_access_info(device: Any) -> Dict[str, Any]:
    """Build the access options for a device."""
    ip = str(device.management_ip) if device.management_ip else None
    raw_role = getattr(device, "role", None)
    role = raw_role.value if isinstance(raw_role, enum.Enum) else (raw_role or "")
    device_type = getattr(device, "device_type", None)
    manufacturer = getattr(device_type, "manufacturer", "") or ""
    model = getattr(device_type, "model", "") or ""

    profile = detect_access_profile(
        access_profile=getattr(device, "access_profile", "auto"),
        role=role,
        platform=getattr(device, "platform", ""),
        vendor="",
        manufacturer=manufacturer,
        model=model,
        sys_descr=getattr(device, "description", ""),
    )
    explicit = bool(getattr(device, "access_profile", "auto") and device.access_profile != "auto")
    info: Dict[str, Any] = {
        "device_id": str(device.id),
        "name": device.name,
        "management_ip": ip,
        "profile": profile,
        "profile_label": PROFILE_LABELS.get(profile, profile),
        "source": "manual" if explicit else "detectado",
        "options": [],
        "message": None,
    }
    if not ip:
        info["message"] = "Cadastre o IP de gerência do equipamento para habilitar o acesso."
        return info

    username = getattr(device, "access_username", None)
    user = _user_prefix(username)
    plain_user = f"{username}@" if username else ""

    mgmt_port = getattr(device, "management_port", None)
    ssh_port = getattr(device, "ssh_port", None) or (
        mgmt_port if mgmt_port and mgmt_port not in _NON_SSH_PORTS else 22
    )
    winbox_port = getattr(device, "winbox_port", None) or 8291
    rdp_port = getattr(device, "rdp_port", None) or 3389
    scheme = getattr(device, "web_scheme", None) or "https"
    web_port = getattr(device, "web_port", None)
    port_part = f":{web_port}" if web_port else ""

    options: List[Dict[str, Any]] = []

    def add_ssh():
        ssh_cmd = f"ssh {plain_user}{ip}" + ("" if ssh_port == 22 else f" -p {ssh_port}")
        options.append(_option(
            "ssh", "SSH", "ssh",
            f"ssh://{user}{ip}:{ssh_port}",
            ssh_cmd,
            "Abre o cliente SSH do sistema; se não houver associação, copie o comando.",
            ssh_port,
        ))

    def add_web(label: str, s: str):
        override = getattr(device, "web_url", None)
        url = override if (override and s == scheme) else f"{s}://{ip}{port_part}"
        options.append(_option(
            f"web-{s}", label, "web", url, url,
            "Abre a interface de gerenciamento no navegador.",
            web_port or (443 if s == "https" else 80),
        ))

    def add_rdp():
        rdp_url = f"rdp://full%20address=s:{ip}:{rdp_port}"
        if username:
            rdp_url += f"&username=s:{quote(username, safe='')}"
        options.append(_option(
            "rdp", "RDP (Área de Trabalho Remota)", "rdp",
            rdp_url,
            f"mstsc /v:{ip}:{rdp_port}",
            "No Windows usa o mstsc; no Linux use xfreerdp /v:" + f"{ip}:{rdp_port}" + ".",
            rdp_port,
        ))

    def add_winbox():
        options.append(_option(
            "winbox", "WinBox", "winbox",
            f"winbox://{ip}:{winbox_port}",
            f"winbox {ip}:{winbox_port}",
            "Requer o WinBox instalado e associado ao protocolo winbox://.",
            winbox_port,
        ))

    if profile == AccessProfile.SWITCH.value:
        add_ssh()
        add_web("Navegador (HTTPS)" if scheme == "https" else "Navegador (HTTP)", scheme)
        add_web("Navegador (HTTP)" if scheme == "https" else "Navegador (HTTPS)", "http" if scheme == "https" else "https")
    elif profile == AccessProfile.MIKROTIK.value:
        add_winbox()
        add_web("WebFig (HTTP)" if scheme == "http" else "WebFig (HTTPS)", scheme)
        add_web("WebFig (HTTPS)" if scheme == "http" else "WebFig (HTTP)", "https" if scheme == "http" else "http")
        add_ssh()
    elif profile == AccessProfile.WINDOWS.value:
        add_rdp()
    elif profile == AccessProfile.LINUX.value:
        add_ssh()
    else:
        add_ssh()
        add_rdp()
        add_web("Navegador (HTTPS)" if scheme == "https" else "Navegador (HTTP)", scheme)
        add_web("Navegador (HTTP)" if scheme == "https" else "Navegador (HTTPS)", "http" if scheme == "https" else "https")

    info["options"] = options
    return info

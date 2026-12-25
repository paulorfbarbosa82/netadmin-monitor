"""
NetAdmin Monitor - SNMP v1/v2c client and network discovery engine (pysnmp 7, asyncio)
"""
import asyncio
import ipaddress
import logging
from dataclasses import dataclass
from typing import AsyncIterator, Dict, Iterable, List, Optional

from pyasn1.type.univ import ObjectIdentifier
from pysnmp.hlapi.v3arch.asyncio import (
    CommunityData, ContextData, ObjectIdentity, ObjectType, SnmpEngine, UdpTransportTarget, bulk_cmd, get_cmd, next_cmd,
)

logger = logging.getLogger(__name__)

MAX_HOSTS = 4096

SYS_OIDS = {
    "sys_descr": "1.3.6.1.2.1.1.1.0",
    "sys_object_id": "1.3.6.1.2.1.1.2.0",
    "sys_uptime": "1.3.6.1.2.1.1.3.0",
    "sys_contact": "1.3.6.1.2.1.1.4.0",
    "sys_name": "1.3.6.1.2.1.1.5.0",
    "sys_location": "1.3.6.1.2.1.1.6.0",
}

# IANA enterprise numbers (1.3.6.1.4.1.<n>)
ENTERPRISES: Dict[int, str] = {
    9: "Cisco", 11: "HP", 171: "D-Link", 311: "Microsoft", 674: "Dell", 890: "Zyxel",
    2011: "Huawei", 2636: "Juniper", 5875: "FiberHome", 8072: "Net-SNMP", 11863: "TP-Link",
    12356: "Fortinet", 14823: "Aruba", 14988: "MikroTik", 41112: "Ubiquiti",
}


@dataclass
class SnmpTarget:
    version: str = "v2c"        # "v1" | "v2c"
    community: str = "public"
    port: int = 161
    timeout: float = 2.0
    retries: int = 1


@dataclass
class SnmpSystemInfo:
    ip: str
    sys_name: Optional[str] = None
    sys_descr: Optional[str] = None
    sys_object_id: Optional[str] = None
    sys_uptime_seconds: Optional[int] = None
    sys_location: Optional[str] = None
    sys_contact: Optional[str] = None
    vendor: Optional[str] = None
    suggested_role: str = "other"


def expand_targets(spec: str) -> List[str]:
    """'10.0.0.0/24, 10.0.1.5, 10.0.2.1-10.0.2.20, 10.0.3.1-50' -> list of IPv4 strings (deduplicated)."""
    out: Dict[str, None] = {}
    tokens = [t for t in spec.replace(";", ",").replace("\n", ",").replace(" ", ",").split(",") if t.strip()]
    if not tokens:
        raise ValueError("Informe ao menos um alvo (IP, faixa ou CIDR)")
    for tok in tokens:
        tok = tok.strip()
        try:
            if "/" in tok:
                net = ipaddress.ip_network(tok, strict=False)
                if net.version != 4:
                    raise ValueError("somente IPv4")
                if net.num_addresses > MAX_HOSTS * 2:
                    raise ValueError(f"rede grande demais (máx. {MAX_HOSTS} hosts)")
                hosts = list(net.hosts()) if net.prefixlen < 31 else list(net)
                for h in hosts:
                    out[str(h)] = None
            elif "-" in tok:
                start_s, end_s = tok.split("-", 1)
                start = ipaddress.IPv4Address(start_s)
                end = ipaddress.IPv4Address(end_s) if "." in end_s else ipaddress.IPv4Address(
                    ".".join(start_s.split(".")[:3] + [end_s]))
                if int(end) < int(start):
                    raise ValueError("faixa invertida")
                if int(end) - int(start) + 1 > MAX_HOSTS:
                    raise ValueError(f"faixa grande demais (máx. {MAX_HOSTS} hosts)")
                for n in range(int(start), int(end) + 1):
                    out[str(ipaddress.IPv4Address(n))] = None
            else:
                out[str(ipaddress.IPv4Address(tok))] = None
        except ValueError as exc:
            raise ValueError(f"Alvo inválido '{tok}': {exc}") from exc
        if len(out) > MAX_HOSTS:
            raise ValueError(f"Alvos demais (máx. {MAX_HOSTS} hosts por varredura)")
    return list(out)


def vendor_from_oid(sys_object_id: Optional[str]) -> Optional[str]:
    if not sys_object_id:
        return None
    parts = sys_object_id.strip(".").split(".")
    if parts[:6] == ["1", "3", "6", "1", "4", "1"] and len(parts) > 6 and parts[6].isdigit():
        return ENTERPRISES.get(int(parts[6]))
    return None


def vendor_from_descr(descr: Optional[str]) -> Optional[str]:
    d = (descr or "").lower()
    for key, vendor in (("routeros", "MikroTik"), ("mikrotik", "MikroTik"), ("cisco", "Cisco"), ("huawei", "Huawei"),
                        ("fortigate", "Fortinet"), ("juniper", "Juniper"), ("ubiquiti", "Ubiquiti"), ("edgeos", "Ubiquiti"),
                        ("airos", "Ubiquiti"), ("fiberhome", "FiberHome"), ("tp-link", "TP-Link"), ("zyxel", "Zyxel")):
        if key in d:
            return vendor
    return None


def suggest_role(descr: Optional[str], vendor: Optional[str]) -> str:
    d = (descr or "").lower()
    if any(k in d for k in ("olt", "ma5800", "ma5680", "ma5683", "an5516", "an6000")):
        return "olt"
    if any(k in d for k in ("fortigate", "firewall", "pfsense", "opnsense", "sophos")):
        return "firewall"
    if any(k in d for k in ("access point", "airos", "unifi", "wireless ap")):
        return "access_point"
    if "routeros" in d or "router" in d or vendor == "MikroTik":
        return "router"
    if "switch" in d or "catalyst" in d or "crs" in d:
        return "switch"
    if any(k in d for k in ("linux", "windows", "freebsd", "ubuntu", "debian")):
        return "server"
    return "other"


def _text(value) -> Optional[str]:
    try:
        if isinstance(value, (ObjectIdentifier, ObjectIdentity)):   # keep the numeric OID, not the MIB-resolved name
            return str(value)
        text = str(value.prettyPrint()) if value is not None else None
    except Exception:  # noqa: BLE001
        return None
    if text is None or text.startswith(("No Such", "noSuch", "No such")):
        return None
    return text.strip() or None


async def snmp_get_system(engine: SnmpEngine, ip: str, t: SnmpTarget) -> Optional[SnmpSystemInfo]:
    """Return system info, or None when the host does not answer / community is wrong."""
    try:
        transport = await UdpTransportTarget.create((ip, t.port), timeout=t.timeout, retries=t.retries)
        err_ind, err_stat, _idx, binds = await get_cmd(
            engine,
            CommunityData(t.community, mpModel=0 if t.version == "v1" else 1),
            transport,
            ContextData(),
            *[ObjectType(ObjectIdentity(oid)) for oid in SYS_OIDS.values()],
        )
    except Exception as exc:  # noqa: BLE001  (DNS/socket errors)
        logger.debug("snmp_error ip=%s err=%s", ip, exc)
        return None
    if err_ind or err_stat:
        return None
    raw = {name: _text(vb[1]) for name, vb in zip(SYS_OIDS, binds)}
    if not any(raw.values()):
        return None
    uptime = None
    try:
        uptime = int(binds[2][1]) // 100 if raw["sys_uptime"] else None
    except Exception:  # noqa: BLE001
        pass
    oid = (raw["sys_object_id"] or "").lstrip(".")
    vendor = vendor_from_oid(oid) or vendor_from_descr(raw["sys_descr"])
    return SnmpSystemInfo(
        ip=ip, sys_name=raw["sys_name"], sys_descr=raw["sys_descr"], sys_object_id=oid or None,
        sys_uptime_seconds=uptime, sys_location=raw["sys_location"], sys_contact=raw["sys_contact"],
        vendor=vendor, suggested_role=suggest_role(raw["sys_descr"], vendor),
    )


_IF_TABLE_PREFIX = "1.3.6.1.2.1.2.2.1"
_IF_COLUMNS = {
    "2": "name",            # ifDescr
    "3": "if_type",         # ifType
    "4": "mtu",             # ifMtu
    "5": "speed",           # ifSpeed
    "6": "mac_address",     # ifPhysAddress
    "7": "admin_status",    # ifAdminStatus
    "8": "oper_status",     # ifOperStatus
}


def _normalize_mac(raw: Optional[str]) -> Optional[str]:
    """Convert a SNMP ifPhysAddress prettyPrint value to 'aa:bb:cc:dd:ee:ff'."""
    if not raw:
        return None
    hex_str = raw.strip().lower().removeprefix("0x").replace(":", "").replace(" ", "")
    if not hex_str or len(hex_str) % 2 or len(hex_str) > 12 or any(c not in "0123456789abcdef" for c in hex_str):
        return None
    mac = ":".join(hex_str[i:i + 2] for i in range(0, len(hex_str), 2))
    return None if mac == "00:00:00:00:00:00" else mac


async def snmp_get_interfaces(engine: SnmpEngine, ip: str, t: SnmpTarget) -> List[Dict]:
    """Walk IF-MIB ifTable and return normalized interface rows, or [] on failure."""
    try:
        transport = await UdpTransportTarget.create((ip, t.port), timeout=t.timeout, retries=t.retries)
        community = CommunityData(t.community, mpModel=0 if t.version == "v1" else 1)
        oid = ObjectIdentity(_IF_TABLE_PREFIX)
        rows: Dict[str, Dict] = {}
        for _ in range(100):
            if t.version == "v1":
                err_ind, err_stat, _idx, binds = await next_cmd(
                    engine, community, transport, ContextData(), ObjectType(oid)
                )
            else:
                err_ind, err_stat, _idx, binds = await bulk_cmd(
                    engine, community, transport, ContextData(), 0, 30, ObjectType(oid)
                )
            if err_ind or err_stat or not binds:
                break
            done = False
            for name, value in binds:
                oid_str = str(name).lstrip(".")
                if not oid_str.startswith(_IF_TABLE_PREFIX + "."):
                    done = True
                    break
                if "endOfMibView" in value.prettyPrint():
                    done = True
                    break
                rest = oid_str[len(_IF_TABLE_PREFIX) + 1:]
                column, _, index = rest.partition(".")
                if column in _IF_COLUMNS and index and index.replace(".", "").isdigit():
                    rows.setdefault(index, {})[_IF_COLUMNS[column]] = _text(value)
                oid = ObjectIdentity(oid_str)
            if done:
                break
    except Exception as exc:  # noqa: BLE001 (DNS/socket errors)
        logger.debug("snmp_interfaces_error ip=%s err=%s", ip, exc)
        return []

    out = []
    for index, row in sorted(rows.items(), key=lambda kv: [int(p) for p in kv[0].split(".")]):
        name = (row.get("name") or "").strip()
        if not name:
            continue
        out.append({
            "if_index": index,
            "name": name,
            "type": _map_if_type(row.get("if_type"), name),
            "enabled": row.get("admin_status") != "2",
            "oper_status": row.get("oper_status"),
            "mtu": _to_int(row.get("mtu"), 1500),
            "speed": _to_int(row.get("speed")),
            "mac_address": _normalize_mac(row.get("mac_address")),
        })
    return out


def _to_int(value: Optional[str], default: Optional[int] = None) -> Optional[int]:
    try:
        return int(value) if value is not None else default
    except (TypeError, ValueError):
        return default


def _map_if_type(if_type: Optional[str], name: str) -> str:
    """Map IANA ifType (and name hints) to the local InterfaceType enum values."""
    codes = {
        "6": "ethernet", "7": "ethernet", "17": "ethernet", "62": "ethernet",
        "24": "loopback", "53": "virtual", "71": "wireless", "135": "vlan",
        "136": "vlan", "161": "lag", "209": "bridge", "23": "ppp", "9": "ppp",
        "131": "tunnel", "166": "virtual", "199": "vxlan", "205": "virtual",
    }
    value = codes.get((if_type or "").strip(), "other")
    n = name.lower()
    if value in ("other", "ethernet"):
        if n.startswith(("sfp", "qsfp")) or "sfp+" in n:
            return "sfp+" if "sfp+" in n or "qsfp" in n else "sfp"
        if n.startswith(("vlan", "veth")) or ".vlan" in n:
            return "vlan"
        if n.startswith(("bridge", "br-")):
            return "bridge"
        if n.startswith(("bond", "lag", "ae")):
            return "lag"
        if n.startswith(("lo", "loopback")):
            return "loopback"
        if "pppoe" in n:
            return "pppoe"
        if n.startswith(("ppp", "wg", "zerotier")):
            return "virtual"
        if n.startswith(("wlan", "wifi")):
            return "wireless"
    return value


async def snmp_interfaces_for_host(ip: str, t: SnmpTarget) -> List[Dict]:
    """Convenience helper with its own SnmpEngine lifecycle."""
    engine = SnmpEngine()
    try:
        return await snmp_get_interfaces(engine, ip, t)
    finally:
        try:
            engine.close_dispatcher()
        except Exception:  # noqa: BLE001
            pass


_IF_COUNTERS = {
    "in_octets": "1.3.6.1.2.1.2.2.1.10",    # ifInOctets
    "out_octets": "1.3.6.1.2.1.2.2.1.16",   # ifOutOctets
    "in_errors": "1.3.6.1.2.1.2.2.1.14",    # ifInErrors
    "out_errors": "1.3.6.1.2.1.2.2.1.20",   # ifOutErrors
    "oper_status": "1.3.6.1.2.1.2.2.1.8",   # ifOperStatus
}


async def snmp_get_interface_counters(
    engine: SnmpEngine, ip: str, t: SnmpTarget, if_index: int
) -> Optional[Dict[str, float]]:
    """Read IF-MIB counters for one ifIndex; return None on SNMP error."""
    try:
        transport = await UdpTransportTarget.create((ip, t.port), timeout=t.timeout, retries=t.retries)
        binds = [
            ObjectType(ObjectIdentity(f"{base}.{if_index}"))
            for base in _IF_COUNTERS.values()
        ]
        err_ind, err_stat, _idx, result = await get_cmd(
            engine,
            CommunityData(t.community, mpModel=0 if t.version == "v1" else 1),
            transport,
            ContextData(),
            *binds,
        )
        if err_ind or err_stat or len(result) < len(_IF_COUNTERS):
            return None
        out: Dict[str, float] = {}
        for key, (_name, value) in zip(_IF_COUNTERS, result):
            text = _text(value)
            if text is None:
                continue
            num = _to_int(text)
            if num is not None:
                out[key] = float(num)
        return out or None
    except Exception as exc:  # noqa: BLE001 (DNS/socket errors)
        logger.debug("snmp_interface_counters_error ip=%s if=%s err=%s", ip, if_index, exc)
        return None


async def snmp_interface_counters_for_host(
    ip: str, t: SnmpTarget, if_index: int
) -> Optional[Dict[str, float]]:
    """Convenience helper with its own SnmpEngine lifecycle."""
    engine = SnmpEngine()
    try:
        return await snmp_get_interface_counters(engine, ip, t, if_index)
    finally:
        try:
            engine.close_dispatcher()
        except Exception:  # noqa: BLE001
            pass


async def discover(
    hosts: Iterable[str],
    profiles: List[tuple],            # [(profile_id, SnmpTarget)] tried in order per host
    concurrency: int = 64,
) -> AsyncIterator[tuple]:
    """Yield (ip, profile_id|None, SnmpSystemInfo|None) as each host finishes."""
    engine = SnmpEngine()
    sem = asyncio.Semaphore(concurrency)
    queue: asyncio.Queue = asyncio.Queue()

    async def probe(ip: str):
        async with sem:
            for pid, target in profiles:
                info = await snmp_get_system(engine, ip, target)
                if info:
                    await queue.put((ip, pid, info))
                    return
            await queue.put((ip, None, None))

    host_list = list(hosts)
    tasks = [asyncio.create_task(probe(ip)) for ip in host_list]
    try:
        for _ in host_list:
            yield await queue.get()
    finally:
        for task in tasks:
            task.cancel()
        try:
            engine.close_dispatcher()
        except Exception:  # noqa: BLE001
            pass

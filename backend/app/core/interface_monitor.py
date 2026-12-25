"""
SNMP IF-MIB metric collection for interfaces marked as monitored.
"""
import asyncio
import logging
from datetime import datetime, timezone
from typing import Dict, Optional

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import decrypt_secret
from app.core.database import db
from app.integrations.snmp_client import SnmpTarget, snmp_interface_counters_for_host, snmp_interfaces_for_host
from app.models.inventory import Device, Interface
from app.models.monitoring import Metric, MetricQuality, MetricType
from app.models.snmp import SnmpProfile

logger = logging.getLogger(__name__)


async def snmp_target_for(
    session: AsyncSession,
    community: Optional[str] = None,
    timeout: float = 1.5,
    retries: int = 0,
) -> SnmpTarget:
    """Use the first configured SNMP profile (or the public default)."""
    try:
        row = (await session.execute(select(SnmpProfile).order_by(SnmpProfile.name).limit(1))).scalar_one_or_none()
        if row:
            return SnmpTarget(
                version=row.version,
                community=community or decrypt_secret(row.community_enc) or "public",
                port=row.port,
                timeout=timeout,
                retries=retries,
            )
    except Exception:  # noqa: BLE001
        pass
    return SnmpTarget(community=community or "public", timeout=timeout, retries=retries)


def _add_metric(
    session: AsyncSession,
    device_id,
    interface_id,
    name: str,
    value: float,
    unit: str,
    metric_type: MetricType,
    interface_name: str,
    ts: datetime,
) -> None:
    session.add(Metric(
        time=ts,
        device_id=device_id,
        interface_id=interface_id,
        metric_name=name,
        metric_type=metric_type,
        value=float(value),
        unit=unit,
        labels={"interface": interface_name},
        source="snmp",
        quality=MetricQuality.GOOD,
    ))


async def collect_interface_metrics(
    session: AsyncSession,
    interface: Interface,
    device: Device,
    target: SnmpTarget,
    sample_interval: float = 0.8,
) -> Dict:
    """Collect one SNMP sample (two counter reads for bitrate) and store metric rows."""
    if not device.management_ip:
        return {"status": "error", "error": "Equipamento sem IP de gerência"}

    ip = str(device.management_ip)
    if_index = interface.snmp_if_index
    if if_index is None:
        rows = await snmp_interfaces_for_host(ip, target)
        match = next((r for r in rows if r.get("name") == interface.name), None)
        if not match:
            return {"status": "error", "error": f"Interface {interface.name} não encontrada via SNMP"}
        if_index = int(match["if_index"])
        interface.snmp_if_index = if_index

    t1 = datetime.now(timezone.utc)
    s1 = await snmp_interface_counters_for_host(ip, target, if_index)
    await asyncio.sleep(sample_interval)
    t2 = datetime.now(timezone.utc)
    s2 = await snmp_interface_counters_for_host(ip, target, if_index)
    if not s1 or not s2:
        return {"status": "error", "error": "SNMP não respondeu aos contadores IF-MIB"}

    dt = max(0.2, (t2 - t1).total_seconds())
    collected: Dict[str, float] = {}
    for counter, name in (("in_octets", "interface_traffic_in"), ("out_octets", "interface_traffic_out")):
        a, b = s1.get(counter), s2.get(counter)
        if a is not None and b is not None and b >= a:
            bps = (b - a) * 8 / dt
            _add_metric(session, device.id, interface.id, name, bps, "bps", MetricType.COUNTER, interface.name, t2)
            collected[name] = round(bps / 1_000_000, 2)  # Mbps

    for counter, name in (("in_errors", "interface_errors_in"), ("out_errors", "interface_errors_out")):
        if counter in s2:
            _add_metric(session, device.id, interface.id, name, s2[counter], "errors", MetricType.COUNTER, interface.name, t2)
            collected[name] = s2[counter]

    if "oper_status" in s2:
        _add_metric(session, device.id, interface.id, "interface_oper_status", s2["oper_status"], "", MetricType.GAUGE, interface.name, t2)
        collected["interface_oper_status"] = s2["oper_status"]

    if not collected:
        return {"status": "error", "error": "Contadores IF-MIB indisponíveis para esta interface"}
    return {"status": "ok", "metrics": collected}


async def collect_all_monitored() -> int:
    """Collect metrics for all monitored interfaces (called periodically)."""
    count = 0
    async with db.session() as session:
        rows = (await session.execute(
            select(Interface, Device)
            .join(Device, Interface.device_id == Device.id)
            .where(Interface.monitored.is_(True), Device.management_ip.isnot(None))
            .limit(50)
        )).all()
        if not rows:
            return 0
        target = await snmp_target_for(session, timeout=1.2, retries=0)
        for interface, device in rows:
            try:
                result = await collect_interface_metrics(session, interface, device, target)
                if result.get("status") == "ok":
                    count += 1
            except Exception as exc:  # noqa: BLE001
                logger.debug("interface_monitor_error id=%s err=%s", interface.id, exc)
    return count


async def monitor_loop(interval: float = 60.0) -> None:
    """Background loop that collects metrics for monitored interfaces."""
    while True:
        await asyncio.sleep(interval)
        try:
            await collect_all_monitored()
        except asyncio.CancelledError:
            raise
        except Exception as exc:  # noqa: BLE001
            logger.warning("interface_monitor_loop_error err=%s", exc)

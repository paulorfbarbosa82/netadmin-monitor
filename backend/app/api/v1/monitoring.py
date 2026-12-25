"""
NetAdmin Monitor - Monitoring API
"""
from typing import List, Optional
from uuid import UUID
from datetime import datetime, time, timedelta

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from sqlalchemy import literal, select, func, and_, text, union
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db_session
from app.core.metric_import import DEFAULT_METRIC_NAMES, normalize_definition, normalize_metric, parse_rows
from app.models.monitoring import (
    Metric, MetricDefinition, AlertRule, ActiveAlert, MaintenanceWindow,
    MetricType, AlertSeverity, AlertStatus, MaintenanceType, MaintenanceStatus
)
from app.models.inventory import Device, Interface
from app.integrations.zabbix_client import ZabbixClient

router = APIRouter()


def _parse_hhmm(value):
    if value in (None, ""):
        return None
    if isinstance(value, time):
        return value
    try:
        return time.fromisoformat(value)
    except ValueError:
        raise HTTPException(422, f"Hora inválida: {value!r} (use HH:MM)")


def _parse_duration(value: str | None) -> timedelta | None:
    """'30s' / '5m' / '2h' / '1d' -> timedelta (asyncpg needs timedelta for INTERVAL)."""
    if not value:
        return None
    units = {"s": "seconds", "m": "minutes", "h": "hours", "d": "days"}
    try:
        return timedelta(**{units[value[-1]]: int(value[:-1])})
    except (KeyError, ValueError):
        raise HTTPException(422, f"Duração inválida: {value!r} (use ex: 30s, 5m, 2h, 1d)")


# ============================================================
# Schemas
# ============================================================

from pydantic import BaseModel, ConfigDict


class MetricPoint(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    
    time: datetime
    value: float


class MetricSeries(BaseModel):
    metric_name: str
    unit: Optional[str]
    device_id: UUID
    interface_id: Optional[UUID]
    points: List[MetricPoint]


class MetricQuery(BaseModel):
    device_ids: List[UUID]
    metric_names: List[str]
    interface_ids: Optional[List[UUID]] = None
    time_from: datetime
    time_to: Optional[datetime] = None
    interval: Optional[str] = None  # e.g., "1m", "5m", "1h"
    limit: int = 1000


class AlertRuleCreate(BaseModel):
    name: str
    description: Optional[str] = None
    device_type_id: Optional[UUID] = None
    site_id: Optional[UUID] = None
    device_tags: List[str] = []
    interface_tags: List[str] = []
    condition_type: str = "threshold"
    metric_name: str
    operator: str = ">"
    threshold_value: float
    threshold_duration: str = "5m"
    expression: Optional[str] = None
    severity: AlertSeverity = AlertSeverity.WARNING
    notification_channels: List[dict] = []
    notification_template: Optional[str] = None
    auto_resolve: bool = True
    resolve_condition: Optional[str] = None
    active_days: List[str] = ["mon","tue","wed","thu","fri","sat","sun"]
    active_time_start: time = time(0, 0)
    active_time_end: time = time(23, 59)


class AlertRuleResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    
    id: UUID
    name: str
    description: Optional[str]
    device_type_id: Optional[UUID]
    site_id: Optional[UUID]
    metric_name: str
    operator: str
    threshold_value: Optional[float]
    severity: AlertSeverity
    enabled: bool
    created_at: datetime


class ActiveAlertResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    
    id: UUID
    rule_id: UUID
    device_id: UUID
    interface_id: Optional[UUID]
    severity: AlertSeverity
    message: str
    value: Optional[float]
    status: AlertStatus
    started_at: datetime
    acknowledged_at: Optional[datetime]
    resolved_at: Optional[datetime]


class MaintenanceWindowCreate(BaseModel):
    name: str
    description: Optional[str] = None
    device_ids: List[UUID] = []
    site_ids: List[UUID] = []
    device_tags: List[str] = []
    start_time: datetime
    end_time: datetime
    recurrence_rule: Optional[str] = None
    type: MaintenanceType = MaintenanceType.DISABLE_ALERTS


class MaintenanceWindowResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    
    id: UUID
    name: str
    description: Optional[str]
    start_time: datetime
    end_time: datetime
    type: MaintenanceType
    status: MaintenanceStatus
    created_at: datetime


# ============================================================
# Routes
# ============================================================

@router.post("/metrics/query", response_model=List[MetricSeries])
async def query_metrics(
    query: MetricQuery,
    db: AsyncSession = Depends(get_db_session),
):
    """Query metrics for devices/interfaces."""
    time_to = query.time_to or datetime.utcnow()
    
    # Build base query
    stmt = select(Metric).where(
        and_(
            Metric.device_id.in_(query.device_ids),
            Metric.metric_name.in_(query.metric_names),
            Metric.time >= query.time_from,
            Metric.time <= time_to,
        )
    )
    
    if query.interface_ids:
        stmt = stmt.where(Metric.interface_id.in_(query.interface_ids))
        
    stmt = stmt.order_by(Metric.time).limit(query.limit)
    
    result = await db.execute(stmt)
    metrics = result.scalars().all()
    
    # Group by metric/device/interface
    series_map = {}
    for m in metrics:
        key = (m.device_id, m.interface_id, m.metric_name)
        if key not in series_map:
            series_map[key] = MetricSeries(
                metric_name=m.metric_name,
                unit=m.unit,
                device_id=m.device_id,
                interface_id=m.interface_id,
                points=[],
            )
        series_map[key].points.append(MetricPoint(time=m.time, value=m.value))
        
    return list(series_map.values())


@router.get("/metrics/latest")
async def get_latest_metrics(
    device_ids: List[UUID] = Query(...),
    metric_names: List[str] = Query(...),
    db: AsyncSession = Depends(get_db_session),
):
    """Get latest metric value for each device/metric."""
    # Subquery for latest time per device/metric
    subq = select(
        Metric.device_id,
        Metric.interface_id,
        Metric.metric_name,
        func.max(Metric.time).label("max_time")
    ).where(
        and_(
            Metric.device_id.in_(device_ids),
            Metric.metric_name.in_(metric_names),
        )
    ).group_by(
        Metric.device_id,
        Metric.interface_id,
        Metric.metric_name
    ).subquery()
    
    stmt = select(Metric).join(
        subq,
        and_(
            Metric.device_id == subq.c.device_id,
            Metric.interface_id.is_not_distinct_from(subq.c.interface_id),
            Metric.metric_name == subq.c.metric_name,
            Metric.time == subq.c.max_time,
        )
    )
    
    result = await db.execute(stmt)
    metrics = result.scalars().all()
    
    return [
        {
            "device_id": str(m.device_id),
            "interface_id": str(m.interface_id) if m.interface_id else None,
            "metric_name": m.metric_name,
            "value": m.value,
            "unit": m.unit,
            "time": m.time.isoformat(),
            "quality": m.quality,
        }
        for m in metrics
    ]


@router.get("/metric-names", response_model=List[str])
async def list_metric_names(
    db: AsyncSession = Depends(get_db_session),
):
    """Unique metric names from imported definitions, readings and existing alert rules."""
    stmt = union(
        select(MetricDefinition.name),
        select(AlertRule.metric_name),
        select(Metric.metric_name),
        *(select(literal(name)) for name in DEFAULT_METRIC_NAMES),
    )
    result = await db.execute(stmt.order_by(text("1")))
    return [row[0] for row in result.all() if row[0]]


@router.get("/definitions", response_model=List[dict])
async def list_metric_definitions(
    device_type_id: Optional[UUID] = None,
    enabled: Optional[bool] = True,
    db: AsyncSession = Depends(get_db_session),
):
    """List metric definitions."""
    stmt = select(MetricDefinition)
    if device_type_id:
        stmt = stmt.where(MetricDefinition.device_type_id == device_type_id)
    if enabled is not None:
        stmt = stmt.where(MetricDefinition.enabled == enabled)
        
    result = await db.execute(stmt.order_by(MetricDefinition.name))
    return [{"id": str(d.id), "name": d.name, "type": d.metric_type, "unit": d.unit} for d in result.scalars().all()]


@router.post("/definitions/import")
async def import_metric_definitions(
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db_session),
):
    """Import metric definitions from CSV or JSON (upsert by name)."""
    try:
        rows = parse_rows(await file.read(), file.filename or "")
    except ValueError as exc:
        raise HTTPException(400, str(exc))

    created = updated = 0
    errors: List[dict] = []
    seen = set()
    for idx, row in enumerate(rows, start=1):
        try:
            values = normalize_definition(row)
            if values["name"] in seen:
                continue
            seen.add(values["name"])
            existing = (
                await db.execute(
                    select(MetricDefinition).where(
                        MetricDefinition.name == values["name"],
                        MetricDefinition.device_type_id.is_(None),
                    )
                )
            ).scalar_one_or_none()
            if existing:
                for key, val in values.items():
                    if key != "name":
                        setattr(existing, key, val)
                updated += 1
            else:
                db.add(MetricDefinition(**values, device_type_id=None))
                created += 1
        except ValueError as exc:
            errors.append({"line": idx, "error": str(exc)})
    await db.commit()
    return {"total": len(rows), "created": created, "updated": updated, "errors": errors}


@router.post("/metrics/import")
async def import_metric_values(
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db_session),
):
    """Import metric readings (time series) from CSV or JSON."""
    try:
        rows = parse_rows(await file.read(), file.filename or "")
    except ValueError as exc:
        raise HTTPException(400, str(exc))

    devices = (await db.execute(select(Device))).scalars().all()
    device_by_key = {}
    for d in devices:
        device_by_key[str(d.id).lower()] = d.id
        device_by_key[d.name.lower()] = d.id
        if d.slug:
            device_by_key[d.slug.lower()] = d.id

    interfaces = (await db.execute(select(Interface))).scalars().all()
    iface_by_key = {}
    for iface in interfaces:
        iface_by_key[(str(iface.device_id).lower(), str(iface.id).lower())] = iface.id
        iface_by_key[(str(iface.device_id).lower(), iface.name.lower())] = iface.id

    def resolve_device(ref: str):
        return device_by_key.get(ref.strip().lower())

    def resolve_interface(ref: str, device_id: UUID):
        return iface_by_key.get((str(device_id).lower(), ref.strip().lower()))

    created = updated = 0
    errors: List[dict] = []
    for idx, row in enumerate(rows, start=1):
        try:
            values = normalize_metric(row, resolve_device, resolve_interface)
            existing = (
                await db.execute(
                    select(Metric).where(
                        Metric.time == values["time"],
                        Metric.device_id == values["device_id"],
                        Metric.metric_name == values["metric_name"],
                    )
                )
            ).scalar_one_or_none()
            if existing:
                for key, val in values.items():
                    if key not in ("time", "device_id", "metric_name"):
                        setattr(existing, key, val)
                updated += 1
            else:
                db.add(Metric(**values))
                created += 1
        except ValueError as exc:
            errors.append({"line": idx, "error": str(exc)})
    await db.commit()
    return {"total": len(rows), "created": created, "updated": updated, "errors": errors}


# ============================================================
# Alert Rules
# ============================================================

@router.get("/alerts/rules", response_model=List[AlertRuleResponse])
async def list_alert_rules(
    enabled: Optional[bool] = None,
    severity: Optional[AlertSeverity] = None,
    db: AsyncSession = Depends(get_db_session),
):
    """List alert rules."""
    stmt = select(AlertRule)
    if enabled is not None:
        stmt = stmt.where(AlertRule.enabled == enabled)
    if severity:
        stmt = stmt.where(AlertRule.severity == severity)
        
    result = await db.execute(stmt.order_by(AlertRule.name))
    return [AlertRuleResponse.model_validate(r) for r in result.scalars().all()]


@router.post("/alerts/rules", response_model=AlertRuleResponse, status_code=201)
async def create_alert_rule(
    rule: AlertRuleCreate,
    db: AsyncSession = Depends(get_db_session),
):
    """Create alert rule."""
    data = rule.model_dump()
    data["threshold_duration"] = _parse_duration(data.get("threshold_duration"))
    for _k in ("active_time_start", "active_time_end"):
        data[_k] = _parse_hhmm(data.get(_k))
    db_rule = AlertRule(**data)
    db.add(db_rule)
    await db.commit()
    await db.refresh(db_rule)
    return AlertRuleResponse.model_validate(db_rule)


@router.get("/alerts/rules/{rule_id}", response_model=AlertRuleResponse)
async def get_alert_rule(
    rule_id: UUID,
    db: AsyncSession = Depends(get_db_session),
):
    """Get alert rule by ID."""
    result = await db.execute(select(AlertRule).where(AlertRule.id == rule_id))
    rule = result.scalar_one_or_none()
    if not rule:
        raise HTTPException(404, "Alert rule not found")
    return AlertRuleResponse.model_validate(rule)


@router.patch("/alerts/rules/{rule_id}", response_model=AlertRuleResponse)
async def update_alert_rule(
    rule_id: UUID,
    updates: dict,
    db: AsyncSession = Depends(get_db_session),
):
    """Update alert rule."""
    result = await db.execute(select(AlertRule).where(AlertRule.id == rule_id))
    rule = result.scalar_one_or_none()
    if not rule:
        raise HTTPException(404, "Alert rule not found")
        
    if "threshold_duration" in updates:
        updates["threshold_duration"] = _parse_duration(updates["threshold_duration"])
    for _k in ("active_time_start", "active_time_end"):
        if _k in updates:
            updates[_k] = _parse_hhmm(updates[_k])
    for key, value in updates.items():
        if hasattr(rule, key):
            setattr(rule, key, value)
            
    await db.commit()
    await db.refresh(rule)
    return AlertRuleResponse.model_validate(rule)


@router.delete("/alerts/rules/{rule_id}", status_code=204)
async def delete_alert_rule(
    rule_id: UUID,
    db: AsyncSession = Depends(get_db_session),
):
    """Delete alert rule."""
    result = await db.execute(select(AlertRule).where(AlertRule.id == rule_id))
    rule = result.scalar_one_or_none()
    if not rule:
        raise HTTPException(404, "Alert rule not found")
    await db.delete(rule)
    await db.commit()


# ============================================================
# Active Alerts
# ============================================================

@router.get("/alerts/active", response_model=List[ActiveAlertResponse])
async def list_active_alerts(
    status: Optional[AlertStatus] = None,
    severity: Optional[AlertSeverity] = None,
    device_id: Optional[UUID] = None,
    limit: int = Query(100, le=500),
    db: AsyncSession = Depends(get_db_session),
):
    """List active alerts."""
    stmt = select(ActiveAlert).order_by(ActiveAlert.started_at.desc()).limit(limit)
    
    if status:
        stmt = stmt.where(ActiveAlert.status == status)
    if severity:
        stmt = stmt.where(ActiveAlert.severity == severity)
    if device_id:
        stmt = stmt.where(ActiveAlert.device_id == device_id)
        
    result = await db.execute(stmt)
    return [ActiveAlertResponse.model_validate(a) for a in result.scalars().all()]


@router.post("/alerts/active/{alert_id}/acknowledge")
async def acknowledge_alert(
    alert_id: UUID,
    acknowledged_by: str,
    db: AsyncSession = Depends(get_db_session),
):
    """Acknowledge an active alert."""
    result = await db.execute(select(ActiveAlert).where(ActiveAlert.id == alert_id))
    alert = result.scalar_one_or_none()
    if not alert:
        raise HTTPException(404, "Alert not found")
        
    alert.status = AlertStatus.ACKNOWLEDGED
    alert.acknowledged_by = acknowledged_by
    alert.acknowledged_at = datetime.utcnow()
    await db.commit()
    
    # Also acknowledge in Zabbix if correlated
    if alert.zabbix_event_id:
        try:
            async with ZabbixClient() as zbx:
                await zbx.acknowledge_problem(
                    [str(alert.zabbix_event_id)],
                    message=f"Acknowledged by {acknowledged_by} via NetAdmin"
                )
        except Exception as e:
            # Log but don't fail
            pass
            
    return {"status": "acknowledged"}


@router.post("/alerts/active/{alert_id}/resolve")
async def resolve_alert(
    alert_id: UUID,
    db: AsyncSession = Depends(get_db_session),
):
    """Manually resolve an active alert."""
    result = await db.execute(select(ActiveAlert).where(ActiveAlert.id == alert_id))
    alert = result.scalar_one_or_none()
    if not alert:
        raise HTTPException(404, "Alert not found")
        
    alert.status = AlertStatus.RESOLVED
    alert.resolved_at = datetime.utcnow()
    await db.commit()
    return {"status": "resolved"}


# ============================================================
# Maintenance Windows
# ============================================================

@router.get("/maintenance", response_model=List[MaintenanceWindowResponse])
async def list_maintenance_windows(
    status: Optional[MaintenanceStatus] = None,
    db: AsyncSession = Depends(get_db_session),
):
    """List maintenance windows."""
    stmt = select(MaintenanceWindow).order_by(MaintenanceWindow.start_time.desc())
    if status:
        stmt = stmt.where(MaintenanceWindow.status == status)
    result = await db.execute(stmt)
    return [MaintenanceWindowResponse.model_validate(m) for m in result.scalars().all()]


@router.post("/maintenance", response_model=MaintenanceWindowResponse, status_code=201)
async def create_maintenance_window(
    window: MaintenanceWindowCreate,
    db: AsyncSession = Depends(get_db_session),
):
    """Create maintenance window."""
    db_window = MaintenanceWindow(**window.model_dump())
    db.add(db_window)
    await db.commit()
    await db.refresh(db_window)
    
    # Create in Zabbix if devices specified
    if window.device_ids:
        try:
            async with ZabbixClient() as zbx:
                start_ts = int(window.start_time.timestamp())
                end_ts = int(window.end_time.timestamp())
                zabbix_id = await zbx.create_maintenance(
                    name=window.name,
                    hostids=[str(d) for d in window.device_ids],
                    active_since=start_ts,
                    active_till=end_ts,
                )
                db_window.zabbix_maintenance_id = zabbix_id
                await db.commit()
        except Exception:
            pass  # Log but don't fail
            
    return MaintenanceWindowResponse.model_validate(db_window)


@router.delete("/maintenance/{window_id}", status_code=204)
async def delete_maintenance_window(
    window_id: UUID,
    db: AsyncSession = Depends(get_db_session),
):
    """Delete maintenance window."""
    result = await db.execute(select(MaintenanceWindow).where(MaintenanceWindow.id == window_id))
    window = result.scalar_one_or_none()
    if not window:
        raise HTTPException(404, "Maintenance window not found")
        
    # Delete from Zabbix if exists
    if window.zabbix_maintenance_id:
        try:
            async with ZabbixClient() as zbx:
                # Zabbix API doesn't have direct delete for maintenance, would need maintenance.delete
                pass
        except Exception:
            pass
            
    await db.delete(window)
    await db.commit()


# ============================================================
# Zabbix Sync
# ============================================================

@router.post("/sync/zabbix/{device_id}")
async def sync_device_zabbix(
    device_id: UUID,
    db: AsyncSession = Depends(get_db_session),
):
    """Sync single device with Zabbix."""
    result = await db.execute(select(Device).where(Device.id == device_id))
    device = result.scalar_one_or_none()
    if not device:
        raise HTTPException(404, "Device not found")
        
    # This would trigger the sync job
    return {"device_id": str(device_id), "status": "sync_queued"}
"""
NetAdmin Monitor - Alerts API (Extended)
"""
from typing import List, Optional
from uuid import UUID
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select, func, and_, or_
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db_session
from app.models.monitoring import (
    ActiveAlert, AlertHistory, AlertRule,
    AlertSeverity, AlertStatus
)
from app.models.inventory import Device
from app.integrations.zabbix_client import ZabbixClient

router = APIRouter()


# ============================================================
# Schemas
# ============================================================

from pydantic import BaseModel, ConfigDict


class AlertHistoryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    
    id: UUID
    rule_id: Optional[UUID]
    device_id: UUID
    interface_id: Optional[UUID]
    severity: AlertSeverity
    message: str
    status: AlertStatus
    started_at: datetime
    ended_at: Optional[datetime]
    duration: Optional[str]
    acknowledged_by: Optional[str]


class AlertSummary(BaseModel):
    total: int
    by_severity: dict
    by_status: dict
    recent_24h: int


class ZabbixProblemResponse(BaseModel):
    eventid: str
    name: str
    severity: int
    clock: int
    host: str
    acknowledged: bool
    age: str


# ============================================================
# Routes
# ============================================================

@router.get("/summary", response_model=AlertSummary)
async def get_alert_summary(
    db: AsyncSession = Depends(get_db_session),
):
    """Get alert summary statistics."""
    # Active alerts
    active_result = await db.execute(
        select(ActiveAlert.severity, ActiveAlert.status, func.count(ActiveAlert.id))
        .group_by(ActiveAlert.severity, ActiveAlert.status)
    )
    
    by_severity = {}
    by_status = {}
    total = 0
    
    for severity, status, count in active_result:
        by_severity[severity.value] = by_severity.get(severity.value, 0) + count
        by_status[status.value] = by_status.get(status.value, 0) + count
        total += count
        
    # Recent 24h
    day_ago = datetime.utcnow() - timedelta(hours=24)
    recent_result = await db.execute(
        select(func.count(AlertHistory.id))
        .where(AlertHistory.started_at >= day_ago)
    )
    recent_24h = recent_result.scalar() or 0
    
    return AlertSummary(
        total=total,
        by_severity=by_severity,
        by_status=by_status,
        recent_24h=recent_24h,
    )


@router.get("/history", response_model=List[AlertHistoryResponse])
async def list_alert_history(
    device_id: Optional[UUID] = None,
    severity: Optional[AlertSeverity] = None,
    status: Optional[AlertStatus] = None,
    time_from: Optional[datetime] = None,
    time_to: Optional[datetime] = None,
    limit: int = Query(100, le=500),
    db: AsyncSession = Depends(get_db_session),
):
    """List alert history."""
    stmt = select(AlertHistory).order_by(AlertHistory.started_at.desc()).limit(limit)
    
    if device_id:
        stmt = stmt.where(AlertHistory.device_id == device_id)
    if severity:
        stmt = stmt.where(AlertHistory.severity == severity)
    if status:
        stmt = stmt.where(AlertHistory.status == status)
    if time_from:
        stmt = stmt.where(AlertHistory.started_at >= time_from)
    if time_to:
        stmt = stmt.where(AlertHistory.started_at <= time_to)
        
    result = await db.execute(stmt)
    return [AlertHistoryResponse.model_validate(a) for a in result.scalars().all()]


@router.get("/zabbix/problems", response_model=List[ZabbixProblemResponse])
async def get_zabbix_problems(
    hostids: Optional[List[str]] = Query(None),
    severities: Optional[List[int]] = Query(None),
    recent: bool = False,
    limit: int = Query(50, le=200),
):
    """Get active problems from Zabbix directly."""
    async with ZabbixClient() as zbx:
        problems = await zbx.get_problems(
            hostids=hostids,
            severities=severities,
            recent=recent,
            limit=limit,
        )
        
    result = []
    for p in problems:
        host_name = p.get("hosts", [{}])[0].get("name", "Unknown")
        clock = p.get("clock", 0)
        age_seconds = int(datetime.utcnow().timestamp()) - clock
        
        if age_seconds < 60:
            age = f"{age_seconds}s"
        elif age_seconds < 3600:
            age = f"{age_seconds // 60}m"
        elif age_seconds < 86400:
            age = f"{age_seconds // 3600}h"
        else:
            age = f"{age_seconds // 86400}d"
            
        result.append(ZabbixProblemResponse(
            eventid=str(p.get("eventid")),
            name=p.get("name", ""),
            severity=p.get("severity", 0),
            clock=clock,
            host=host_name,
            acknowledged=p.get("acknowledged", False),
            age=age,
        ))
        
    return result


@router.post("/zabbix/problems/{eventid}/acknowledge")
async def acknowledge_zabbix_problem(
    eventid: str,
    message: str = "Acknowledged via NetAdmin",
):
    """Acknowledge problem in Zabbix."""
    async with ZabbixClient() as zbx:
        success = await zbx.acknowledge_problem([eventid], message=message)
    return {"success": success, "eventid": eventid}


@router.get("/devices/{device_id}/alerts")
async def get_device_alerts(
    device_id: UUID,
    include_history: bool = False,
    limit: int = Query(50, le=200),
    db: AsyncSession = Depends(get_db_session),
):
    """Get all alerts for a specific device."""
    # Active alerts
    active_stmt = select(ActiveAlert).where(ActiveAlert.device_id == device_id).order_by(ActiveAlert.started_at.desc()).limit(limit)
    active_result = await db.execute(active_stmt)
    active = [
        {
            "id": str(a.id),
            "rule_id": str(a.rule_id),
            "severity": a.severity.value,
            "message": a.message,
            "value": a.value,
            "status": a.status.value,
            "started_at": a.started_at.isoformat(),
            "acknowledged_at": a.acknowledged_at.isoformat() if a.acknowledged_at else None,
        }
        for a in active_result.scalars().all()
    ]
    
    result = {"active": active, "active_count": len(active)}
    
    if include_history:
        history_stmt = select(AlertHistory).where(AlertHistory.device_id == device_id).order_by(AlertHistory.started_at.desc()).limit(limit)
        history_result = await db.execute(history_stmt)
        result["history"] = [
            {
                "id": str(h.id),
                "severity": h.severity.value,
                "message": h.message,
                "status": h.status.value,
                "started_at": h.started_at.isoformat(),
                "ended_at": h.ended_at.isoformat() if h.ended_at else None,
                "duration": str(h.duration) if h.duration else None,
            }
            for h in history_result.scalars().all()
        ]
        
    return result


@router.get("/rules/{rule_id}/triggered")
async def get_rule_triggered_alerts(
    rule_id: UUID,
    limit: int = Query(50, le=200),
    db: AsyncSession = Depends(get_db_session),
):
    """Get alerts triggered by a specific rule."""
    # Active
    active_stmt = select(ActiveAlert).where(ActiveAlert.rule_id == rule_id).order_by(ActiveAlert.started_at.desc()).limit(limit)
    active_result = await db.execute(active_stmt)
    
    # History
    history_stmt = select(AlertHistory).where(AlertHistory.rule_id == rule_id).order_by(AlertHistory.started_at.desc()).limit(limit)
    history_result = await db.execute(history_stmt)
    
    return {
        "active": [
            {
                "id": str(a.id),
                "device_id": str(a.device_id),
                "severity": a.severity.value,
                "message": a.message,
                "value": a.value,
                "status": a.status.value,
                "started_at": a.started_at.isoformat(),
            }
            for a in active_result.scalars().all()
        ],
        "history": [
            {
                "id": str(h.id),
                "device_id": str(h.device_id),
                "severity": h.severity.value,
                "message": h.message,
                "status": h.status.value,
                "started_at": h.started_at.isoformat(),
                "ended_at": h.ended_at.isoformat() if h.ended_at else None,
            }
            for h in history_result.scalars().all()
        ],
    }
"""
NetAdmin Monitor - SQLAlchemy Models (Monitoring)
"""
import enum
from datetime import time as dtime, datetime
from typing import List, Optional
from uuid import UUID, uuid4

from sqlalchemy import (
    String, Text, Integer, BigInteger, Boolean, DateTime, Enum, ForeignKey,
    Index, UniqueConstraint, JSON, ARRAY, Time, func, text
)
from sqlalchemy.dialects.postgresql import UUID as PG_UUID, INET, JSONB, DOUBLE_PRECISION, INTERVAL
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.ext.asyncio import AsyncAttrs

from app.models.base import Base, pg_enum
from app.models.integrations import SyncStatus


class MetricType(str, enum.Enum):
    COUNTER = "counter"
    GAUGE = "gauge"
    HISTOGRAM = "histogram"
    SUMMARY = "summary"


class MetricQuality(str, enum.Enum):
    GOOD = "good"
    ESTIMATED = "estimated"
    INTERPOLATED = "interpolated"
    BAD = "bad"


class AlertSeverity(str, enum.Enum):
    INFO = "info"
    WARNING = "warning"
    CRITICAL = "critical"
    DISASTER = "disaster"


class AlertStatus(str, enum.Enum):
    FIRING = "firing"
    ACKNOWLEDGED = "acknowledged"
    RESOLVED = "resolved"


class MaintenanceType(str, enum.Enum):
    DISABLE_ALERTS = "disable_alerts"
    READ_ONLY = "read_only"
    DATA_COLLECTION = "data_collection"


class MaintenanceStatus(str, enum.Enum):
    SCHEDULED = "scheduled"
    ACTIVE = "active"
    COMPLETED = "completed"
    CANCELLED = "cancelled"


class Metric(Base):
    __tablename__ = "metrics"
    __table_args__ = (
        Index("idx_metrics_device_time", "device_id", "time", postgresql_using="btree"),
        Index("idx_metrics_interface_time", "interface_id", "time"),
        Index("idx_metrics_name_time", "metric_name", "time"),
        Index("idx_metrics_labels", "labels", postgresql_using="gin"),
        {"schema": "monitoring"}
    )

    # TimescaleDB hypertable - time is the partition column
    time: Mapped[datetime] = mapped_column(DateTime(timezone=True), primary_key=True)
    device_id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("inventory.devices.id", ondelete="CASCADE"), primary_key=True)
    interface_id: Mapped[Optional[UUID]] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("inventory.interfaces.id", ondelete="SET NULL"))
    metric_name: Mapped[str] = mapped_column(String(100), primary_key=True)
    metric_type: Mapped[MetricType] = mapped_column(pg_enum(MetricType, "metric_type", "monitoring"), default=MetricType.GAUGE)
    value: Mapped[float] = mapped_column(DOUBLE_PRECISION, nullable=False)
    unit: Mapped[Optional[str]] = mapped_column(String(20))
    labels: Mapped[dict] = mapped_column(JSONB, default=dict)
    source: Mapped[str] = mapped_column(String(50), default="zabbix")
    source_item_id: Mapped[Optional[str]] = mapped_column(String(100))
    quality: Mapped[MetricQuality] = mapped_column(pg_enum(MetricQuality), default=MetricQuality.GOOD)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class MetricDefinition(Base):
    __tablename__ = "metric_definitions"
    __table_args__ = (
        Index("idx_metric_defs_device_type", "device_type_id"),
        UniqueConstraint("device_type_id", "name", name="uq_metric_defs_type_name"),
        {"schema": "monitoring"}
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    device_type_id: Mapped[Optional[UUID]] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("inventory.device_types.id", ondelete="CASCADE"))
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    display_name: Mapped[Optional[str]] = mapped_column(String(100))
    metric_type: Mapped[MetricType] = mapped_column(pg_enum(MetricType, "metric_type", "monitoring"), default=MetricType.GAUGE)
    unit: Mapped[Optional[str]] = mapped_column(String(20))
    description: Mapped[Optional[str]] = mapped_column(Text)
    collection_method: Mapped[str] = mapped_column(String(50), default="snmp")
    collection_params: Mapped[dict] = mapped_column(JSONB, default=dict)
    interval_seconds: Mapped[int] = mapped_column(Integer, default=60)
    retention_days: Mapped[int] = mapped_column(Integer, default=30)
    warning_threshold: Mapped[Optional[float]] = mapped_column(DOUBLE_PRECISION)
    critical_threshold: Mapped[Optional[float]] = mapped_column(DOUBLE_PRECISION)
    transform_expression: Mapped[Optional[str]] = mapped_column(Text)
    tags: Mapped[List[str]] = mapped_column(ARRAY(String), default=list)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class AlertRule(Base):
    __tablename__ = "alert_rules"
    __table_args__ = (
        Index("idx_alert_rules_device_type", "device_type_id"),
        Index("idx_alert_rules_site", "site_id"),
        Index("idx_alert_rules_enabled", "enabled"),
        {"schema": "monitoring"}
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text)
    device_type_id: Mapped[Optional[UUID]] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("inventory.device_types.id"))
    site_id: Mapped[Optional[UUID]] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("inventory.sites.id"))
    device_tags: Mapped[List[str]] = mapped_column(ARRAY(String), default=list)
    interface_tags: Mapped[List[str]] = mapped_column(ARRAY(String), default=list)
    condition_type: Mapped[str] = mapped_column(String(20), default="threshold")
    metric_name: Mapped[str] = mapped_column(String(100), nullable=False)
    operator: Mapped[str] = mapped_column(String(10), default=">")
    threshold_value: Mapped[Optional[float]] = mapped_column(DOUBLE_PRECISION)
    threshold_duration: Mapped[Optional[str]] = mapped_column(INTERVAL)
    expression: Mapped[Optional[str]] = mapped_column(Text)
    severity: Mapped[AlertSeverity] = mapped_column(pg_enum(AlertSeverity), default=AlertSeverity.WARNING)
    notification_channels: Mapped[dict] = mapped_column(JSONB, default=list)
    notification_template: Mapped[Optional[str]] = mapped_column(Text)
    auto_resolve: Mapped[bool] = mapped_column(Boolean, default=True)
    resolve_condition: Mapped[Optional[str]] = mapped_column(Text)
    active_days: Mapped[List[str]] = mapped_column(ARRAY(String), default=lambda: ["mon","tue","wed","thu","fri","sat","sun"])
    active_time_start: Mapped[Optional[dtime]] = mapped_column(Time)
    active_time_end: Mapped[Optional[dtime]] = mapped_column(Time)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
    created_by: Mapped[Optional[str]] = mapped_column(String(100))


class ActiveAlert(Base):
    __tablename__ = "active_alerts"
    __table_args__ = (
        Index("idx_active_alerts_device", "device_id"),
        Index("idx_active_alerts_status", "status"),
        Index("idx_active_alerts_severity", "severity"),
        Index("idx_active_alerts_zabbix", "zabbix_event_id"),
        {"schema": "monitoring"}
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    rule_id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("monitoring.alert_rules.id", ondelete="CASCADE"))
    device_id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("inventory.devices.id", ondelete="CASCADE"))
    interface_id: Mapped[Optional[UUID]] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("inventory.interfaces.id", ondelete="SET NULL"))
    severity: Mapped[AlertSeverity] = mapped_column(pg_enum(AlertSeverity), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    value: Mapped[Optional[float]] = mapped_column(DOUBLE_PRECISION)
    threshold_value: Mapped[Optional[float]] = mapped_column(DOUBLE_PRECISION)
    labels: Mapped[dict] = mapped_column(JSONB, default=dict)
    status: Mapped[AlertStatus] = mapped_column(pg_enum(AlertStatus), default=AlertStatus.FIRING)
    acknowledged_by: Mapped[Optional[str]] = mapped_column(String(100))
    acknowledged_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    resolved_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    zabbix_event_id: Mapped[Optional[int]] = mapped_column(BigInteger)
    zabbix_trigger_id: Mapped[Optional[int]] = mapped_column(BigInteger)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    last_update: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class AlertHistory(Base):
    __tablename__ = "alert_history"
    __table_args__ = (
        Index("idx_alert_history_device", "device_id"),
        Index("idx_alert_history_started", "started_at"),
        {"schema": "monitoring"}
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    rule_id: Mapped[Optional[UUID]] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("monitoring.alert_rules.id"))
    device_id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("inventory.devices.id", ondelete="CASCADE"))
    interface_id: Mapped[Optional[UUID]] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("inventory.interfaces.id", ondelete="SET NULL"))
    severity: Mapped[AlertSeverity] = mapped_column(pg_enum(AlertSeverity), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    value: Mapped[Optional[float]] = mapped_column(DOUBLE_PRECISION)
    threshold_value: Mapped[Optional[float]] = mapped_column(DOUBLE_PRECISION)
    labels: Mapped[dict] = mapped_column(JSONB, default=dict)
    status: Mapped[AlertStatus] = mapped_column(pg_enum(AlertStatus), nullable=False)
    acknowledged_by: Mapped[Optional[str]] = mapped_column(String(100))
    acknowledged_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    resolved_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    ended_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    duration: Mapped[Optional[str]] = mapped_column(INTERVAL)
    zabbix_event_id: Mapped[Optional[int]] = mapped_column(BigInteger)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class MaintenanceWindow(Base):
    __tablename__ = "maintenance_windows"
    __table_args__ = (
        Index("idx_maint_windows_time", "start_time", "end_time"),
        Index("idx_maint_windows_status", "status"),
        {"schema": "monitoring"}
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text)
    device_ids: Mapped[List[UUID]] = mapped_column(ARRAY(PG_UUID(as_uuid=True)), default=list)
    site_ids: Mapped[List[UUID]] = mapped_column(ARRAY(PG_UUID(as_uuid=True)), default=list)
    device_tags: Mapped[List[str]] = mapped_column(ARRAY(String), default=list)
    start_time: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    end_time: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    recurrence_rule: Mapped[Optional[str]] = mapped_column(Text)
    type: Mapped[MaintenanceType] = mapped_column(pg_enum(MaintenanceType), default=MaintenanceType.DISABLE_ALERTS)
    status: Mapped[MaintenanceStatus] = mapped_column(pg_enum(MaintenanceStatus), default=MaintenanceStatus.SCHEDULED)
    zabbix_maintenance_id: Mapped[Optional[str]] = mapped_column(String(50))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
    created_by: Mapped[Optional[str]] = mapped_column(String(100))


class ZabbixSyncLog(Base):
    __tablename__ = "zabbix_sync_log"
    __table_args__ = (
        Index("idx_zabbix_sync_device", "device_id"),
        Index("idx_zabbix_sync_time", "created_at"),
        {"schema": "monitoring"}
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    operation: Mapped[str] = mapped_column(String(50), nullable=False)
    object_type: Mapped[Optional[str]] = mapped_column(String(50))
    object_id: Mapped[Optional[str]] = mapped_column(String(100))
    device_id: Mapped[Optional[UUID]] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("inventory.devices.id"))
    status: Mapped[SyncStatus] = mapped_column(pg_enum(SyncStatus, "sync_status", "integrations"), nullable=False)
    request: Mapped[dict] = mapped_column(JSONB, default=dict)
    response: Mapped[dict] = mapped_column(JSONB, default=dict)
    error: Mapped[Optional[str]] = mapped_column(Text)
    duration_ms: Mapped[Optional[int]] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
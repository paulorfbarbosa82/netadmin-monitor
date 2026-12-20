"""
NetAdmin Monitor - SQLAlchemy Models (Config Management)
"""
import enum
from datetime import datetime
from typing import Optional, List
from uuid import UUID, uuid4

from sqlalchemy import (
    String, Text, Integer, BigInteger, Boolean, DateTime, Enum, ForeignKey,
    Index, UniqueConstraint, ARRAY, JSON, func
)
from sqlalchemy.dialects.postgresql import UUID as PG_UUID, JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, pg_enum


class ConfigStatus(str, enum.Enum):
    PENDING = "pending"
    IN_PROGRESS = "in_progress"
    COMPLETED = "completed"
    FAILED = "failed"
    ROLLED_BACK = "rolled_back"


class BackupType(str, enum.Enum):
    SCHEDULED = "scheduled"
    MANUAL = "manual"
    PRE_CHANGE = "pre_change"
    POST_CHANGE = "post_change"


class BackupStorage(str, enum.Enum):
    DATABASE = "database"
    GIT = "git"
    S3 = "s3"
    FILE = "file"


class Backup(Base):
    __tablename__ = "backups"
    __table_args__ = (
        Index("idx_backups_device", "device_id"),
        Index("idx_backups_hash", "content_hash"),
        Index("idx_backups_time", "created_at"),
        Index("idx_backups_type", "backup_type"),
        {"schema": "config"}
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    device_id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("inventory.devices.id", ondelete="CASCADE"), nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    content_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    format: Mapped[str] = mapped_column(String(20), default="text")
    backup_type: Mapped[BackupType] = mapped_column(pg_enum(BackupType), default=BackupType.SCHEDULED)
    triggered_by: Mapped[Optional[str]] = mapped_column(String(100))
    change_id: Mapped[Optional[UUID]] = mapped_column(PG_UUID(as_uuid=True))
    version: Mapped[Optional[str]] = mapped_column(String(50))
    label: Mapped[Optional[str]] = mapped_column(String(100))
    description: Mapped[Optional[str]] = mapped_column(Text)
    stored_in: Mapped[BackupStorage] = mapped_column(pg_enum(BackupStorage), default=BackupStorage.DATABASE)
    storage_path: Mapped[Optional[str]] = mapped_column(String(500))
    size_bytes: Mapped[Optional[int]] = mapped_column(BigInteger)
    status: Mapped[str] = mapped_column(String(20), default="completed")
    error: Mapped[Optional[str]] = mapped_column(Text)
    started_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    completed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Change(Base):
    __tablename__ = "changes"
    __table_args__ = (
        Index("idx_changes_status", "status"),
        Index("idx_changes_scheduled", "scheduled_at"),
        Index("idx_changes_created", "created_at"),
        {"schema": "config"}
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text)
    device_ids: Mapped[List[UUID]] = mapped_column(ARRAY(PG_UUID(as_uuid=True)), default=list, nullable=False)
    change_type: Mapped[str] = mapped_column(String(50), nullable=False)
    source_type: Mapped[str] = mapped_column(String(20), default="git")
    source_ref: Mapped[Optional[str]] = mapped_column(String(500))
    content: Mapped[Optional[str]] = mapped_column(Text)
    variables: Mapped[dict] = mapped_column(JSONB, default=dict)
    status: Mapped[ConfigStatus] = mapped_column(pg_enum(ConfigStatus, "config_status", "config"), default=ConfigStatus.PENDING)
    execution_mode: Mapped[str] = mapped_column(String(20), default="parallel")
    rollback_on_failure: Mapped[bool] = mapped_column(Boolean, default=True)
    requires_approval: Mapped[bool] = mapped_column(Boolean, default=True)
    approved_by: Mapped[Optional[str]] = mapped_column(String(100))
    approved_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    scheduled_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    started_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    completed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    results: Mapped[dict] = mapped_column(JSONB, default=list)
    summary: Mapped[dict] = mapped_column(JSONB, default=dict)
    error: Mapped[Optional[str]] = mapped_column(Text)
    rollback_id: Mapped[Optional[UUID]] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("config.changes.id"))
    rolled_back_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    created_by: Mapped[str] = mapped_column(String(100), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class ChangeDeviceResult(Base):
    __tablename__ = "change_device_results"
    __table_args__ = (
        Index("idx_change_results_change", "change_id"),
        Index("idx_change_results_device", "device_id"),
        Index("idx_change_results_status", "status"),
        {"schema": "config"}
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    change_id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("config.changes.id", ondelete="CASCADE"))
    device_id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("inventory.devices.id", ondelete="CASCADE"))
    status: Mapped[ConfigStatus] = mapped_column(pg_enum(ConfigStatus, "config_status", "config"), default=ConfigStatus.PENDING)
    pre_backup_id: Mapped[Optional[UUID]] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("config.backups.id"))
    pre_hash: Mapped[Optional[str]] = mapped_column(String(64))
    post_backup_id: Mapped[Optional[UUID]] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("config.backups.id"))
    post_hash: Mapped[Optional[str]] = mapped_column(String(64))
    diff: Mapped[Optional[str]] = mapped_column(Text)
    diff_summary: Mapped[dict] = mapped_column(JSONB, default=dict)
    started_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    completed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    duration_ms: Mapped[Optional[int]] = mapped_column(Integer)
    output: Mapped[Optional[str]] = mapped_column(Text)
    error: Mapped[Optional[str]] = mapped_column(Text)
    rolled_back: Mapped[bool] = mapped_column(Boolean, default=False)
    rollback_output: Mapped[Optional[str]] = mapped_column(Text)
    rollback_error: Mapped[Optional[str]] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Template(Base):
    __tablename__ = "templates"
    __table_args__ = (
        Index("idx_templates_device_type", "device_type_id"),
        Index("idx_templates_active", "is_active"),
        UniqueConstraint("slug", name="uq_templates_slug"),
        {"schema": "config"}
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    slug: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text)
    device_type_id: Mapped[Optional[UUID]] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("inventory.device_types.id"))
    content: Mapped[str] = mapped_column(Text, nullable=False)
    content_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    variables_schema: Mapped[dict] = mapped_column(JSONB, default=dict)
    version: Mapped[str] = mapped_column(String(50), default="1.0")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    tags: Mapped[List[str]] = mapped_column(ARRAY(String), default=list)
    created_by: Mapped[Optional[str]] = mapped_column(String(100))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class GoldenConfig(Base):
    __tablename__ = "golden_configs"
    __table_args__ = (
        Index("idx_golden_device_type", "device_type_id"),
        {"schema": "config"}
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text)
    device_type_id: Mapped[Optional[UUID]] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("inventory.device_types.id"))
    rules: Mapped[dict] = mapped_column(JSONB, default=list, nullable=False)
    compliance_threshold: Mapped[float] = mapped_column(default=100.0)
    check_interval_hours: Mapped[int] = mapped_column(Integer, default=24)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    last_check: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    created_by: Mapped[Optional[str]] = mapped_column(String(100))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class ComplianceResult(Base):
    __tablename__ = "compliance_results"
    __table_args__ = (
        Index("idx_compliance_device", "device_id"),
        Index("idx_compliance_golden", "golden_config_id"),
        Index("idx_compliance_checked", "checked_at"),
        {"schema": "config"}
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    golden_config_id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("config.golden_configs.id", ondelete="CASCADE"))
    device_id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("inventory.devices.id", ondelete="CASCADE"))
    backup_id: Mapped[Optional[UUID]] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("config.backups.id"))
    status: Mapped[str] = mapped_column(String(20), nullable=False)
    score: Mapped[Optional[float]] = mapped_column()
    passed_rules: Mapped[int] = mapped_column(Integer, default=0)
    failed_rules: Mapped[int] = mapped_column(Integer, default=0)
    total_rules: Mapped[int] = mapped_column(Integer, default=0)
    violations: Mapped[dict] = mapped_column(JSONB, default=list)
    checked_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
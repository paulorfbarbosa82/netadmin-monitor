"""
NetAdmin Monitor - SQLAlchemy Models (Integrations & Audit)
"""
import enum
from datetime import date, datetime
from typing import Optional, List
from uuid import UUID, uuid4

from sqlalchemy import (
    Date,
    String, Text, Integer, BigInteger, Boolean, DateTime, Enum, ForeignKey,
    Index, UniqueConstraint, ARRAY, JSON, func
)
from sqlalchemy.dialects.postgresql import UUID as PG_UUID, INET, MACADDR, CIDR, JSONB, INTERVAL
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, pg_enum


class IntegrationType(str, enum.Enum):
    ZABBIX = "zabbix"
    NETBOX = "netbox"
    BEESWEB = "beesweb"
    MIKROTIK = "mikrotik"
    HUAWEI_OLT = "huawei_olt"
    FIBERHOME_OLT = "fiberhome_olt"
    INTELBRAS_OLT = "intelbras_olt"
    UNIFI = "unifi"
    GENERIC = "generic"


class IntegrationStatus(str, enum.Enum):
    ACTIVE = "active"
    INACTIVE = "inactive"
    ERROR = "error"
    MAINTENANCE = "maintenance"


class SyncStatus(str, enum.Enum):
    SUCCESS = "success"
    PARTIAL = "partial"
    FAILED = "failed"
    PENDING = "pending"


class SyncTrigger(str, enum.Enum):
    SCHEDULED = "scheduled"
    MANUAL = "manual"
    WEBHOOK = "webhook"
    EVENT = "event"


class Source(Base):
    __tablename__ = "sources"
    __table_args__ = (
        Index("idx_sources_type", "type"),
        Index("idx_sources_status", "status"),
        Index("idx_sources_sync", "sync_enabled", "last_sync"),
        {"schema": "integrations"}
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    slug: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    type: Mapped[IntegrationType] = mapped_column(pg_enum(IntegrationType), nullable=False)
    base_url: Mapped[Optional[str]] = mapped_column(String(500))
    api_endpoint: Mapped[Optional[str]] = mapped_column(String(500))
    auth_type: Mapped[str] = mapped_column(String(20), default="token")
    credentials: Mapped[dict] = mapped_column(JSONB, default=dict)
    config: Mapped[dict] = mapped_column(JSONB, default=dict)
    sync_enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    sync_interval_minutes: Mapped[int] = mapped_column(Integer, default=60)
    last_sync: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    last_sync_status: Mapped[SyncStatus] = mapped_column(pg_enum(SyncStatus, "sync_status", "integrations"), default=SyncStatus.PENDING)
    last_sync_error: Mapped[Optional[str]] = mapped_column(Text)
    last_sync_stats: Mapped[dict] = mapped_column(JSONB, default=dict)
    status: Mapped[IntegrationStatus] = mapped_column(pg_enum(IntegrationStatus), default=IntegrationStatus.ACTIVE)
    description: Mapped[Optional[str]] = mapped_column(Text)
    tags: Mapped[List[str]] = mapped_column(ARRAY(String), default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class SyncJob(Base):
    __tablename__ = "sync_jobs"
    __table_args__ = (
        Index("idx_sync_jobs_source", "source_id"),
        Index("idx_sync_jobs_status", "status"),
        Index("idx_sync_jobs_started", "started_at"),
        {"schema": "integrations"}
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    source_id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("integrations.sources.id", ondelete="CASCADE"))
    job_type: Mapped[str] = mapped_column(String(50), nullable=False)
    trigger: Mapped[SyncTrigger] = mapped_column(pg_enum(SyncTrigger), default=SyncTrigger.SCHEDULED)
    status: Mapped[SyncStatus] = mapped_column(pg_enum(SyncStatus, "sync_status", "integrations"), default=SyncStatus.PENDING)
    total_items: Mapped[int] = mapped_column(Integer, default=0)
    processed_items: Mapped[int] = mapped_column(Integer, default=0)
    created_items: Mapped[int] = mapped_column(Integer, default=0)
    updated_items: Mapped[int] = mapped_column(Integer, default=0)
    deleted_items: Mapped[int] = mapped_column(Integer, default=0)
    error_items: Mapped[int] = mapped_column(Integer, default=0)
    stats: Mapped[dict] = mapped_column(JSONB, default=dict)
    errors: Mapped[dict] = mapped_column(JSONB, default=list)
    started_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    completed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    duration_ms: Mapped[Optional[int]] = mapped_column(Integer)
    triggered_by: Mapped[Optional[str]] = mapped_column(String(100))
    trigger_payload: Mapped[dict] = mapped_column(JSONB, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class EntityMapping(Base):
    __tablename__ = "entity_mappings"
    __table_args__ = (
        Index("idx_entity_mappings_external", "source_id", "external_id"),
        Index("idx_entity_mappings_our", "entity_type", "entity_id"),
        Index("idx_entity_mappings_status", "status"),
        UniqueConstraint("source_id", "entity_type", "entity_id", name="uq_entity_mappings"),
        {"schema": "integrations"}
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    source_id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("integrations.sources.id", ondelete="CASCADE"))
    entity_type: Mapped[str] = mapped_column(String(50), nullable=False)
    entity_id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), nullable=False)
    external_id: Mapped[str] = mapped_column(String(200), nullable=False)
    external_type: Mapped[Optional[str]] = mapped_column(String(50))
    external_data: Mapped[dict] = mapped_column(JSONB, default=dict)
    confidence: Mapped[float] = mapped_column(default=1.0)
    mapping_method: Mapped[str] = mapped_column(String(20), default="auto")
    last_synced: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    sync_hash: Mapped[Optional[str]] = mapped_column(String(64))
    status: Mapped[str] = mapped_column(String(20), default="active")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class BeeswebClient(Base):
    __tablename__ = "beesweb_clients"
    __table_args__ = (
        Index("idx_beesweb_device", "device_id"),
        Index("idx_beesweb_pppoe", "pppoe_username"),
        Index("idx_beesweb_onu", "onu_serial"),
        Index("idx_beesweb_status", "connection_status"),
        UniqueConstraint("source_id", "beesweb_client_id", name="uq_beesweb_client"),
        {"schema": "integrations"}
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    source_id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("integrations.sources.id", ondelete="CASCADE"))
    beesweb_client_id: Mapped[int] = mapped_column(BigInteger, nullable=False)
    beesweb_contract_id: Mapped[Optional[int]] = mapped_column(BigInteger)
    beesweb_auth_id: Mapped[Optional[int]] = mapped_column(BigInteger)
    device_id: Mapped[Optional[UUID]] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("inventory.devices.id"))
    interface_id: Mapped[Optional[UUID]] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("inventory.interfaces.id"))
    name: Mapped[Optional[str]] = mapped_column(String(200))
    document: Mapped[Optional[str]] = mapped_column(String(20))
    email: Mapped[Optional[str]] = mapped_column(String(200))
    phone: Mapped[Optional[str]] = mapped_column(String(30))
    address: Mapped[Optional[str]] = mapped_column(Text)
    city: Mapped[Optional[str]] = mapped_column(String(100))
    state: Mapped[Optional[str]] = mapped_column(String(2))
    zip_code: Mapped[Optional[str]] = mapped_column(String(10))
    plan_name: Mapped[Optional[str]] = mapped_column(String(100))
    plan_speed_down: Mapped[Optional[int]] = mapped_column(BigInteger)
    plan_speed_up: Mapped[Optional[int]] = mapped_column(BigInteger)
    contract_status: Mapped[Optional[str]] = mapped_column(String(20))
    billing_day: Mapped[Optional[int]] = mapped_column(Integer)
    pppoe_username: Mapped[Optional[str]] = mapped_column(String(100))
    pppoe_password_hash: Mapped[Optional[str]] = mapped_column(String(100))
    hotspot_username: Mapped[Optional[str]] = mapped_column(String(100))
    hotspot_password_hash: Mapped[Optional[str]] = mapped_column(String(100))
    static_ip: Mapped[Optional[str]] = mapped_column(INET)
    static_mac: Mapped[Optional[str]] = mapped_column(MACADDR)
    olt_id: Mapped[Optional[UUID]] = mapped_column(PG_UUID(as_uuid=True))
    onu_serial: Mapped[Optional[str]] = mapped_column(String(100))
    onu_port: Mapped[Optional[str]] = mapped_column(String(50))
    cto_id: Mapped[Optional[UUID]] = mapped_column(PG_UUID(as_uuid=True))
    cto_port: Mapped[Optional[str]] = mapped_column(String(50))
    connection_status: Mapped[Optional[str]] = mapped_column(String(20))
    last_seen: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    last_sync: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    sync_hash: Mapped[Optional[str]] = mapped_column(String(64))
    has_pending_invoice: Mapped[bool] = mapped_column(Boolean, default=False)
    last_invoice_due: Mapped[Optional[date]] = mapped_column(Date)
    raw_data: Mapped[dict] = mapped_column(JSONB, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class MikroTikSession(Base):
    __tablename__ = "mikrotik_sessions"
    __table_args__ = (
        Index("idx_mikrotik_device", "device_id"),
        Index("idx_mikrotik_username", "username"),
        Index("idx_mikrotik_interface", "interface_id"),
        Index("idx_mikrotik_status", "status"),
        {"schema": "integrations"}
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    source_id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("integrations.sources.id", ondelete="CASCADE"))
    device_id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("inventory.devices.id", ondelete="CASCADE"))
    session_id: Mapped[str] = mapped_column(String(100), nullable=False)
    username: Mapped[str] = mapped_column(String(100), nullable=False)
    service: Mapped[str] = mapped_column(String(20), nullable=False)
    ip: Mapped[Optional[str]] = mapped_column(INET)
    ipv6_prefix: Mapped[Optional[str]] = mapped_column(INET)
    caller_id: Mapped[Optional[str]] = mapped_column(MACADDR)
    interface_name: Mapped[Optional[str]] = mapped_column(String(100))
    interface_id: Mapped[Optional[UUID]] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("inventory.interfaces.id"))
    uptime: Mapped[Optional[str]] = mapped_column(INTERVAL)
    idle_time: Mapped[Optional[str]] = mapped_column(INTERVAL)
    bytes_in: Mapped[int] = mapped_column(BigInteger, default=0)
    bytes_out: Mapped[int] = mapped_column(BigInteger, default=0)
    packets_in: Mapped[int] = mapped_column(BigInteger, default=0)
    packets_out: Mapped[int] = mapped_column(BigInteger, default=0)
    rate_limit_down: Mapped[Optional[int]] = mapped_column(BigInteger)
    rate_limit_up: Mapped[Optional[int]] = mapped_column(BigInteger)
    status: Mapped[str] = mapped_column(String(20), default="active")
    last_update: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
    raw_data: Mapped[dict] = mapped_column(JSONB, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class OltOnu(Base):
    __tablename__ = "olt_onus"
    __table_args__ = (
        Index("idx_olt_onus_device", "device_id"),
        Index("idx_olt_onus_serial", "serial_number"),
        Index("idx_olt_onus_status", "status"),
        Index("idx_olt_onus_beesweb", "beesweb_client_id"),
        UniqueConstraint("source_id", "pon_port", "onu_id", name="uq_olt_onus"),
        {"schema": "integrations"}
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    source_id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("integrations.sources.id", ondelete="CASCADE"))
    device_id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("inventory.devices.id", ondelete="CASCADE"))
    pon_port: Mapped[str] = mapped_column(String(50), nullable=False)
    onu_id: Mapped[int] = mapped_column(Integer, nullable=False)
    serial_number: Mapped[str] = mapped_column(String(100), nullable=False)
    status: Mapped[str] = mapped_column(String(20), default="unknown")
    auth_status: Mapped[str] = mapped_column(String(20), default="pending")
    beesweb_client_id: Mapped[Optional[UUID]] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("integrations.beesweb_clients.id"))
    rx_power: Mapped[Optional[float]] = mapped_column()
    tx_power: Mapped[Optional[float]] = mapped_column()
    distance: Mapped[Optional[float]] = mapped_column()
    profile_name: Mapped[Optional[str]] = mapped_column(String(100))
    line_profile: Mapped[Optional[str]] = mapped_column(String(100))
    service_profile: Mapped[Optional[str]] = mapped_column(String(100))
    ctag: Mapped[Optional[int]] = mapped_column(Integer)
    stag: Mapped[Optional[int]] = mapped_column(Integer)
    last_online: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    last_offline: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    registered_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    last_sync: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    raw_data: Mapped[dict] = mapped_column(JSONB, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class TopologyLink(Base):
    __tablename__ = "topology_links"
    __table_args__ = (
        Index("idx_topo_local_device", "local_device_id"),
        Index("idx_topo_remote_device", "remote_device_id"),
        Index("idx_topo_local_iface", "local_interface_id"),
        Index("idx_topo_status", "status"),
        {"schema": "integrations"}
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    source_id: Mapped[Optional[UUID]] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("integrations.sources.id"))
    local_device_id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("inventory.devices.id", ondelete="CASCADE"))
    local_interface_id: Mapped[Optional[UUID]] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("inventory.interfaces.id", ondelete="SET NULL"))
    local_interface_name: Mapped[Optional[str]] = mapped_column(String(100))
    local_chassis_id: Mapped[Optional[str]] = mapped_column(String(100))
    local_port_id: Mapped[Optional[str]] = mapped_column(String(100))
    local_port_desc: Mapped[Optional[str]] = mapped_column(String(200))
    local_sys_name: Mapped[Optional[str]] = mapped_column(String(200))
    local_sys_desc: Mapped[Optional[str]] = mapped_column(Text)
    local_mgmt_addr: Mapped[Optional[str]] = mapped_column(INET)
    remote_device_id: Mapped[Optional[UUID]] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("inventory.devices.id", ondelete="SET NULL"))
    remote_interface_id: Mapped[Optional[UUID]] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("inventory.interfaces.id", ondelete="SET NULL"))
    remote_interface_name: Mapped[Optional[str]] = mapped_column(String(100))
    remote_chassis_id: Mapped[Optional[str]] = mapped_column(String(100))
    remote_port_id: Mapped[Optional[str]] = mapped_column(String(100))
    remote_port_desc: Mapped[Optional[str]] = mapped_column(String(200))
    remote_sys_name: Mapped[Optional[str]] = mapped_column(String(200))
    remote_sys_desc: Mapped[Optional[str]] = mapped_column(Text)
    remote_mgmt_addr: Mapped[Optional[str]] = mapped_column(INET)
    remote_platform: Mapped[Optional[str]] = mapped_column(String(100))
    remote_capabilities: Mapped[dict] = mapped_column(JSONB, default=list)
    protocol: Mapped[str] = mapped_column(String(10), default="lldp")
    status: Mapped[str] = mapped_column(String(20), default="active")
    last_seen: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
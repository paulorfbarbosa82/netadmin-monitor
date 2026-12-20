"""
NetAdmin Monitor - SNMP models (profiles with encrypted community, discovery scans/results)
"""
from datetime import datetime
from typing import List, Optional
from uuid import UUID, uuid4

from sqlalchemy import BigInteger, DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import ARRAY, INET, UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class SnmpProfile(Base):
    __tablename__ = "snmp_profiles"
    __table_args__ = {"schema": "integrations"}

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    name: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    version: Mapped[str] = mapped_column(String(5), default="v2c")
    community_enc: Mapped[str] = mapped_column(Text, nullable=False)
    port: Mapped[int] = mapped_column(Integer, default=161)
    timeout_seconds: Mapped[float] = mapped_column(Float, default=2.0)
    retries: Mapped[int] = mapped_column(Integer, default=1)
    description: Mapped[Optional[str]] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class DiscoveryScan(Base):
    __tablename__ = "discovery_scans"
    __table_args__ = {"schema": "integrations"}

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    name: Mapped[Optional[str]] = mapped_column(String(150))
    targets: Mapped[str] = mapped_column(Text, nullable=False)
    profile_ids: Mapped[List[UUID]] = mapped_column(ARRAY(PG_UUID(as_uuid=True)), nullable=False)
    status: Mapped[str] = mapped_column(String(20), default="pending")
    total_hosts: Mapped[int] = mapped_column(Integer, default=0)
    scanned_hosts: Mapped[int] = mapped_column(Integer, default=0)
    found_hosts: Mapped[int] = mapped_column(Integer, default=0)
    error: Mapped[Optional[str]] = mapped_column(Text)
    started_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    finished_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class DiscoveredDevice(Base):
    __tablename__ = "discovered_devices"
    __table_args__ = (UniqueConstraint("scan_id", "ip", name="discovered_devices_scan_id_ip_key"), {"schema": "integrations"})

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    scan_id: Mapped[Optional[UUID]] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("integrations.discovery_scans.id", ondelete="CASCADE"))
    ip: Mapped[str] = mapped_column(INET, nullable=False)
    profile_id: Mapped[Optional[UUID]] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("integrations.snmp_profiles.id", ondelete="SET NULL"))
    sys_name: Mapped[Optional[str]] = mapped_column(String(255))
    sys_descr: Mapped[Optional[str]] = mapped_column(Text)
    sys_object_id: Mapped[Optional[str]] = mapped_column(String(255))
    sys_uptime_seconds: Mapped[Optional[int]] = mapped_column(BigInteger)
    sys_location: Mapped[Optional[str]] = mapped_column(String(255))
    sys_contact: Mapped[Optional[str]] = mapped_column(String(255))
    vendor: Mapped[Optional[str]] = mapped_column(String(100))
    suggested_role: Mapped[str] = mapped_column(String(30), default="other")
    status: Mapped[str] = mapped_column(String(20), default="new")
    device_id: Mapped[Optional[UUID]] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("inventory.devices.id", ondelete="SET NULL"))
    discovered_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

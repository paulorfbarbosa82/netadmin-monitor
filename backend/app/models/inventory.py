"""
NetAdmin Monitor - SQLAlchemy Models (Inventory)
"""
import enum
from datetime import datetime
from typing import Optional, List
from uuid import UUID, uuid4

from sqlalchemy import (
    String, Text, Integer, BigInteger, Boolean, DateTime, Enum, ForeignKey,
    Index, UniqueConstraint, ARRAY, JSON, func, text
)
from sqlalchemy.dialects.postgresql import UUID as PG_UUID, INET, MACADDR, CIDR, JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, pg_enum


class DeviceRole(str, enum.Enum):
    ROUTER = "router"
    SWITCH = "switch"
    FIREWALL = "firewall"
    OLT = "olt"
    ACCESS_POINT = "access_point"
    SERVER = "server"
    LOAD_BALANCER = "load_balancer"
    CONTROLLER = "controller"
    OTHER = "other"


class DeviceStatus(str, enum.Enum):
    ACTIVE = "active"
    MAINTENANCE = "maintenance"
    DECOMMISSIONED = "decommissioned"
    STAGING = "staging"
    OFFLINE = "offline"


class InterfaceType(str, enum.Enum):
    ETHERNET = "ethernet"
    SFP = "sfp"
    SFP_PLUS = "sfp+"
    QSFP = "qsfp"
    QSFP_PLUS = "qsfp+"
    QSFP28 = "qsfp28"
    WIRELESS = "wireless"
    VIRTUAL = "virtual"
    LOOPBACK = "loopback"
    VLAN = "vlan"
    BRIDGE = "bridge"
    PPP = "ppp"
    PPPOE = "pppoe"
    GRE = "gre"
    VXLAN = "vxlan"
    IPIP = "ipip"
    EOIP = "eoip"
    LAG = "lag"
    BOND = "bond"
    OTHER = "other"


class SyncStatus(str, enum.Enum):
    SUCCESS = "success"
    PARTIAL = "partial"
    FAILED = "failed"
    PENDING = "pending"


class Site(Base):
    __tablename__ = "sites"
    __table_args__ = {"schema": "inventory"}

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    slug: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    parent_id: Mapped[Optional[UUID]] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("inventory.sites.id"), nullable=True)
    status: Mapped[str] = mapped_column(String(20), default="active")
    region: Mapped[Optional[str]] = mapped_column(String(100))
    address: Mapped[Optional[str]] = mapped_column(Text)
    latitude: Mapped[Optional[float]] = mapped_column()
    longitude: Mapped[Optional[float]] = mapped_column()
    contact_name: Mapped[Optional[str]] = mapped_column(String(100))
    contact_phone: Mapped[Optional[str]] = mapped_column(String(30))
    contact_email: Mapped[Optional[str]] = mapped_column(String(100))
    description: Mapped[Optional[str]] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    # Relationships
    parent: Mapped[Optional["Site"]] = relationship(back_populates="children", remote_side=[id])
    children: Mapped[List["Site"]] = relationship(back_populates="parent")
    devices: Mapped[List["Device"]] = relationship(back_populates="site")


class DeviceType(Base):
    __tablename__ = "device_types"
    __table_args__ = {"schema": "inventory"}

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    manufacturer: Mapped[str] = mapped_column(String(100), nullable=False)
    model: Mapped[str] = mapped_column(String(100), nullable=False)
    slug: Mapped[str] = mapped_column(String(200), unique=True, nullable=False)
    part_number: Mapped[Optional[str]] = mapped_column(String(100))
    u_height: Mapped[float] = mapped_column(default=1.0)
    is_full_depth: Mapped[bool] = mapped_column(default=True)
    subdevice_role: Mapped[Optional[str]] = mapped_column(String(50))
    description: Mapped[Optional[str]] = mapped_column(Text)
    ports: Mapped[dict] = mapped_column(JSONB, default=list)
    sensors: Mapped[dict] = mapped_column(JSONB, default=list)
    capabilities: Mapped[dict] = mapped_column(JSONB, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    devices: Mapped[List["Device"]] = relationship(back_populates="device_type")


class Device(Base):
    __tablename__ = "devices"
    __table_args__ = (
        Index("idx_devices_site", "site_id"),
        Index("idx_devices_type", "device_type_id"),
        Index("idx_devices_role", "role"),
        Index("idx_devices_status", "status"),
        Index("idx_devices_mgmt_ip", "management_ip"),
        Index("idx_devices_netbox", "netbox_id"),
        Index("idx_devices_zabbix", "zabbix_hostid"),
        Index("idx_devices_tags", "tags", postgresql_using="gin"),
        UniqueConstraint("site_id", "slug", name="uq_devices_site_slug"),
        {"schema": "inventory"}
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    slug: Mapped[Optional[str]] = mapped_column(String(200))
    site_id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("inventory.sites.id"), nullable=False)
    device_type_id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("inventory.device_types.id"), nullable=False)
    role: Mapped[DeviceRole] = mapped_column(pg_enum(DeviceRole, "device_role", "inventory"), default=DeviceRole.ROUTER)
    status: Mapped[DeviceStatus] = mapped_column(pg_enum(DeviceStatus, "device_status", "inventory"), default=DeviceStatus.ACTIVE)
    management_ip: Mapped[Optional[str]] = mapped_column(INET)
    management_port: Mapped[int] = mapped_column(Integer, default=22)
    management_protocol: Mapped[str] = mapped_column(String(20), default="ssh")
    access_profile: Mapped[str] = mapped_column(String(30), default="auto")
    access_username: Mapped[Optional[str]] = mapped_column(String(100))
    ssh_port: Mapped[int] = mapped_column(Integer, default=22)
    web_scheme: Mapped[str] = mapped_column(String(5), default="https")
    web_port: Mapped[Optional[int]] = mapped_column(Integer)
    web_url: Mapped[Optional[str]] = mapped_column(Text)
    winbox_port: Mapped[int] = mapped_column(Integer, default=8291)
    rdp_port: Mapped[int] = mapped_column(Integer, default=3389)
    platform: Mapped[Optional[str]] = mapped_column(String(50))
    version: Mapped[Optional[str]] = mapped_column(String(50))
    serial_number: Mapped[Optional[str]] = mapped_column(String(100))
    asset_tag: Mapped[Optional[str]] = mapped_column(String(100))
    rack_id: Mapped[Optional[UUID]] = mapped_column(PG_UUID(as_uuid=True))
    position: Mapped[Optional[float]] = mapped_column()
    face: Mapped[str] = mapped_column(String(10), default="front")
    asn: Mapped[Optional[int]] = mapped_column(BigInteger)
    loopback_ip: Mapped[Optional[str]] = mapped_column(INET)
    router_id: Mapped[Optional[str]] = mapped_column(INET)
    netbox_id: Mapped[Optional[int]] = mapped_column(Integer)
    zabbix_hostid: Mapped[Optional[str]] = mapped_column(String(50))
    last_sync: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    sync_status: Mapped[SyncStatus] = mapped_column(pg_enum(SyncStatus, "sync_status", "integrations"), default=SyncStatus.PENDING)
    sync_error: Mapped[Optional[str]] = mapped_column(Text)
    custom_fields: Mapped[dict] = mapped_column(JSONB, default=dict)
    tags: Mapped[List[str]] = mapped_column(ARRAY(String), default=list)
    description: Mapped[Optional[str]] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
    created_by: Mapped[Optional[str]] = mapped_column(String(100))
    updated_by: Mapped[Optional[str]] = mapped_column(String(100))

    # Relationships
    site: Mapped["Site"] = relationship(back_populates="devices")
    device_type: Mapped["DeviceType"] = relationship(back_populates="devices")
    interfaces: Mapped[List["Interface"]] = relationship(back_populates="device", cascade="all, delete-orphan")


class Interface(Base):
    __tablename__ = "interfaces"
    __table_args__ = (
        Index("idx_interfaces_device", "device_id"),
        Index("idx_interfaces_lag", "lag_id"),
        Index("idx_interfaces_parent", "parent_id"),
        Index("idx_interfaces_bridge", "bridge_id"),
        Index("idx_interfaces_vlan", "vlan_id"),
        Index("idx_interfaces_netbox", "netbox_id"),
        Index("idx_interfaces_tags", "tags", postgresql_using="gin"),
        UniqueConstraint("device_id", "name", name="uq_interfaces_device_name"),
        {"schema": "inventory"}
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    device_id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("inventory.devices.id", ondelete="CASCADE"), nullable=False)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    label: Mapped[Optional[str]] = mapped_column(String(100))
    type: Mapped[InterfaceType] = mapped_column(pg_enum(InterfaceType, "interface_type", "inventory"), default=InterfaceType.ETHERNET)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    mtu: Mapped[int] = mapped_column(Integer, default=1500)
    mac_address: Mapped[Optional[str]] = mapped_column(MACADDR)
    description: Mapped[Optional[str]] = mapped_column(Text)
    speed: Mapped[Optional[int]] = mapped_column(BigInteger)
    duplex: Mapped[Optional[str]] = mapped_column(String(10))
    lag_id: Mapped[Optional[UUID]] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("inventory.interfaces.id"))
    parent_id: Mapped[Optional[UUID]] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("inventory.interfaces.id"))
    bridge_id: Mapped[Optional[UUID]] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("inventory.interfaces.id"))
    vrf: Mapped[Optional[str]] = mapped_column(String(100))
    vlan_id: Mapped[Optional[int]] = mapped_column(Integer)
    vlan_group_id: Mapped[Optional[UUID]] = mapped_column(PG_UUID(as_uuid=True))
    ssid: Mapped[Optional[str]] = mapped_column(String(100))
    wireless_channel: Mapped[Optional[int]] = mapped_column(Integer)
    poe_mode: Mapped[Optional[str]] = mapped_column(String(20))
    poe_power: Mapped[Optional[float]] = mapped_column()
    module_bay_id: Mapped[Optional[UUID]] = mapped_column(PG_UUID(as_uuid=True))
    netbox_id: Mapped[Optional[int]] = mapped_column(Integer)
    last_sync: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    monitored: Mapped[bool] = mapped_column(Boolean, default=False)
    snmp_if_index: Mapped[Optional[int]] = mapped_column(Integer)
    custom_fields: Mapped[dict] = mapped_column(JSONB, default=dict)
    tags: Mapped[List[str]] = mapped_column(ARRAY(String), default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    # Relationships
    device: Mapped["Device"] = relationship(back_populates="interfaces")
    lag: Mapped[Optional["Interface"]] = relationship(remote_side=[id], foreign_keys=[lag_id], back_populates="lag_members")
    lag_members: Mapped[List["Interface"]] = relationship(foreign_keys=[lag_id], back_populates="lag")
    parent: Mapped[Optional["Interface"]] = relationship(remote_side=[id], foreign_keys=[parent_id], back_populates="subinterfaces")
    subinterfaces: Mapped[List["Interface"]] = relationship(foreign_keys=[parent_id], back_populates="parent")
    bridge: Mapped[Optional["Interface"]] = relationship(remote_side=[id], foreign_keys=[bridge_id], back_populates="bridge_ports")
    bridge_ports: Mapped[List["Interface"]] = relationship(foreign_keys=[bridge_id], back_populates="bridge")

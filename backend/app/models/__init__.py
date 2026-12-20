"""
NetAdmin Monitor - Models Package
"""
from app.models.base import Base
from app.models.inventory import *
from app.models.monitoring import *
from app.models.config import *
from app.models.integrations import *
from app.models.audit import *

from app.models.users import User, Group
from app.models.snmp import SnmpProfile, DiscoveryScan, DiscoveredDevice

__all__ = [
    "Base",
    # Inventory
    "Site", "DeviceType", "Device", "Interface", "DeviceRole", "DeviceStatus", "InterfaceType",
    # Monitoring
    "Metric", "MetricDefinition", "AlertRule", "ActiveAlert", "AlertHistory",
    "MaintenanceWindow", "ZabbixSyncLog",
    "MetricType", "MetricQuality", "AlertSeverity", "AlertStatus",
    "MaintenanceType", "MaintenanceStatus",
    # Config
    "Backup", "Change", "ChangeDeviceResult", "Template", "GoldenConfig", "ComplianceResult",
    "ConfigStatus", "BackupType", "BackupStorage",
    # Integrations
    "Source", "SyncJob", "EntityMapping", "BeeswebClient", "MikroTikSession", "OltOnu", "TopologyLink",
    "IntegrationType", "IntegrationStatus", "SyncStatus", "SyncTrigger",
    # Users
    "User", "Group",
    # SNMP
    "SnmpProfile", "DiscoveryScan", "DiscoveredDevice",
    # Audit
    "AuditLog", "ApiKey", "SystemSetting", "FeatureFlag", "UserPreference", "Notification",
    "AuditAction", "ApiKeyStatus", "NotificationType",
]
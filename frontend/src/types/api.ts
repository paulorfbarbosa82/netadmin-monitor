export interface PaginatedResponse<T> {
  items: T[]
  total: number
  page: number
  page_size: number
}

export interface ApiError {
  detail: string
  status_code: number
}

export interface Device {
  id: string
  name: string
  slug: string | null
  site_id: string
  device_type_id: string
  role: DeviceRole
  status: DeviceStatus
  management_ip: string | null
  management_port: number
  management_protocol: string
  access_profile: AccessProfile
  access_username: string | null
  ssh_port: number
  web_scheme: 'http' | 'https'
  web_port: number | null
  web_url: string | null
  winbox_port: number
  rdp_port: number
  platform: string | null
  version: string | null
  serial_number: string | null
  asset_tag: string | null
  netbox_id: number | null
  zabbix_hostid: string | null
  last_sync: string | null
  sync_status: SyncStatus
  tags: string[]
  created_at: string
  updated_at: string
}

export type AccessProfile = 'auto' | 'switch' | 'mikrotik' | 'windows' | 'linux' | 'other'

export interface DeviceAccessOption {
  id: string
  label: string
  kind: 'ssh' | 'web' | 'winbox' | 'rdp'
  url: string
  command: string
  hint: string
  port: number | null
}

export interface DeviceAccessInfo {
  device_id: string
  name: string
  management_ip: string | null
  profile: Exclude<AccessProfile, 'auto'>
  profile_label: string
  source: 'manual' | 'detectado'
  options: DeviceAccessOption[]
  message: string | null
}

export type DeviceRole =
  | 'router'
  | 'switch'
  | 'firewall'
  | 'olt'
  | 'access_point'
  | 'server'
  | 'load_balancer'
  | 'controller'
  | 'other'

export type DeviceStatus =
  | 'active'
  | 'maintenance'
  | 'decommissioned'
  | 'staging'
  | 'offline'

export type SyncStatus = 'success' | 'partial' | 'failed' | 'pending'

export interface Site {
  id: string
  name: string
  slug: string
  status: string
  region: string | null
  address: string | null
}

export interface DeviceType {
  id: string
  manufacturer: string
  model: string
  slug: string
  u_height: number
  capabilities: Record<string, unknown>
}

export interface Interface {
  id: string
  device_id: string
  name: string
  label: string | null
  type: InterfaceType
  enabled: boolean
  mtu: number
  mac_address: string | null
  description: string | null
  speed: number | null
  duplex: string | null
  lag_id: string | null
  parent_id: string | null
  bridge_id: string | null
  vrf: string | null
  vlan_id: number | null
  netbox_id: number | null
  last_sync: string | null
  monitored: boolean
  snmp_if_index: number | null
}

export interface InterfaceMonitorResult {
  status: 'ok' | 'error'
  monitored: boolean
  metrics?: Record<string, number>
  error?: string
}

export type InterfaceType =
  | 'ethernet'
  | 'sfp'
  | 'sfp+'
  | 'qsfp'
  | 'qsfp+'
  | 'qsfp28'
  | 'wireless'
  | 'virtual'
  | 'loopback'
  | 'vlan'
  | 'bridge'
  | 'ppp'
  | 'pppoe'
  | 'gre'
  | 'vxlan'
  | 'ipip'
  | 'eoip'
  | 'lag'
  | 'bond'
  | 'other'

export interface MetricPoint {
  time: string
  value: number
}

export interface MetricSeries {
  metric_name: string
  unit: string | null
  device_id: string
  interface_id: string | null
  points: MetricPoint[]
}

export interface AlertRule {
  id: string
  name: string
  description: string | null
  device_type_id: string | null
  site_id: string | null
  metric_name: string
  operator: string
  threshold_value: number | null
  severity: AlertSeverity
  enabled: boolean
  created_at: string
}

export type AlertSeverity = 'info' | 'warning' | 'critical' | 'disaster'

export interface ActiveAlert {
  id: string
  rule_id: string
  device_id: string
  interface_id: string | null
  severity: AlertSeverity
  message: string
  value: number | null
  status: AlertStatus
  started_at: string
  acknowledged_at: string | null
  resolved_at: string | null
}

export type AlertStatus = 'firing' | 'acknowledged' | 'resolved'

export interface MaintenanceWindow {
  id: string
  name: string
  description: string | null
  start_time: string
  end_time: string
  type: MaintenanceType
  status: MaintenanceStatus
}

export type MaintenanceType = 'disable_alerts' | 'read_only' | 'data_collection'
export type MaintenanceStatus = 'scheduled' | 'active' | 'completed' | 'cancelled'

export interface Backup {
  id: string
  device_id: string
  backup_type: BackupType
  format: string
  version: string | null
  label: string | null
  size_bytes: number | null
  status: string
  started_at: string | null
  completed_at: string | null
  created_at: string
}

export type BackupType = 'scheduled' | 'manual' | 'pre_change' | 'post_change'

export interface Change {
  id: string
  name: string
  description: string | null
  device_ids: string[]
  change_type: string
  status: ConfigStatus
  execution_mode: string
  requires_approval: boolean
  approved_by: string | null
  scheduled_at: string | null
  started_at: string | null
  completed_at: string | null
  summary: Record<string, unknown>
  created_by: string
  created_at: string
}

export type ConfigStatus = 'pending' | 'in_progress' | 'completed' | 'failed' | 'rolled_back'

export interface Template {
  id: string
  name: string
  slug: string
  description: string | null
  device_type_id: string | null
  version: string
  is_active: boolean
  tags: string[]
  variables_schema?: Record<string, unknown>
  created_at: string
}

export interface Source {
  id: string
  name: string
  slug: string
  type: IntegrationType
  status: IntegrationStatus
  base_url?: string | null
  api_endpoint?: string | null
  auth_type?: string
  sync_interval_minutes?: number
  sync_enabled: boolean
  last_sync: string | null
  last_sync_status: SyncStatus
}

export type IntegrationType =
  | 'zabbix'
  | 'netbox'
  | 'beesweb'
  | 'mikrotik'
  | 'huawei_olt'
  | 'fiberhome_olt'
  | 'intelbras_olt'
  | 'unifi'
  | 'generic'

export type IntegrationStatus = 'active' | 'inactive' | 'error' | 'maintenance'

export interface SyncJob {
  id: string
  source_id: string
  job_type: string
  trigger: SyncTrigger
  status: SyncStatus
  total_items: number
  processed_items: number
  created_items: number
  updated_items: number
  error_items: number
  started_at: string | null
  completed_at: string | null
}

export type SyncTrigger = 'scheduled' | 'manual' | 'webhook' | 'event'

export interface BeeswebClient {
  id: string
  source_id: string
  beesweb_client_id: number
  name: string | null
  document: string | null
  contract_status: string | null
  connection_status: string | null
  pppoe_username: string | null
  onu_serial: string | null
  plan_name?: string | null
  last_sync?: string | null
  [key: string]: unknown
}

export interface MikroTikSession {
  username: string
  service: string
  ip: string | null
  caller_id: string | null
  uptime: string | null
  bytes_in: number
  bytes_out: number
  status: string
}

export interface OltOnu {
  id?: string
  pon_port: string
  onu_id: number
  serial_number: string
  status: string
  auth_status: string
  rx_power: number | null
  tx_power: number | null
  profile_name: string | null
  ctag: number | null
  stag: number | null
}

export interface TopologyNode {
  id: string
  name: string
  type: 'device' | 'interface'
  device_id: string | null
  interface_id: string | null
  label: string
  x: number | null
  y: number | null
  status: string
  data: Record<string, unknown>
}

export interface TopologyEdge {
  id: string
  source: string
  target: string
  source_interface: string | null
  target_interface: string | null
  protocol: string
  status: string
  data: Record<string, unknown>
}

export interface TopologyGraph {
  nodes: TopologyNode[]
  edges: TopologyEdge[]
}

export interface ZabbixProblem {
  eventid: string
  name: string
  severity: number
  clock: number
  host: string
  acknowledged: boolean
  age: string
}

// ---------- Create / Update payloads ----------
export type DeviceCreate = Partial<Omit<Device, 'id' | 'created_at' | 'updated_at'>> & { name: string; site_id: string; device_type_id: string }
export type DeviceUpdate = Partial<DeviceCreate>
export type InterfaceCreate = Partial<Omit<Interface, 'id'>> & { device_id: string; name: string }
export type InterfaceUpdate = Partial<InterfaceCreate>

export interface AlertRuleCreate {
  name: string
  description?: string
  metric_name: string
  operator: string
  threshold_value: number
  severity: AlertSeverity
  threshold_duration?: string
  enabled?: boolean
  [key: string]: unknown
}

export interface MaintenanceWindowCreate {
  name: string
  description?: string
  device_ids?: string[]
  start_time: string
  end_time: string
  type?: MaintenanceType
}

export interface BackupCreate {
  device_id: string
  backup_type?: BackupType
  label?: string
  description?: string
}

export interface ChangeCreate {
  name: string
  description?: string
  device_ids: string[]
  change_type: string
  source_type?: string
  source_ref?: string
  content?: string
  variables?: Record<string, unknown>
  execution_mode?: string
  rollback_on_failure?: boolean
  requires_approval?: boolean
  scheduled_at?: string
}

export interface TemplateCreate {
  name: string
  slug: string
  description?: string
  device_type_id?: string
  content: string
  variables_schema?: Record<string, unknown>
  version?: string
  tags?: string[]
}

export interface GoldenConfig {
  id: string
  name: string
  description: string | null
  device_type_id: string | null
  compliance_threshold: number
  check_interval_hours?: number
  enabled: boolean
  last_check: string | null
  created_at: string
  [key: string]: unknown
}

export interface GoldenConfigCreate {
  name: string
  description?: string
  device_type_id?: string
  rules: { type: string; pattern: string; severity: string; description?: string }[]
  compliance_threshold?: number
  check_interval_hours?: number
}

export interface SourceCreate {
  name: string
  slug: string
  type: IntegrationType
  base_url?: string
  api_endpoint?: string
  auth_type?: string
  credentials?: Record<string, string>
  config?: Record<string, string>
  sync_enabled?: boolean
  sync_interval_minutes?: number
}

export interface AlertHistoryResponse {
  id: string
  rule_id: string | null
  device_id: string
  severity: AlertSeverity
  message: string
  status: AlertStatus
  started_at: string
  ended_at: string | null
}

export interface MetricDefinitionItem {
  id: string
  name: string
  type?: string
  unit?: string | null
}

export interface MetricImportResult {
  total: number
  created: number
  updated: number
  errors: Array<{ line: number; error: string }>
}

export interface LatestMetric {
  device_id: string
  interface_id: string | null
  metric_name: string
  value: number
  unit: string | null
  time: string
  quality: string
}

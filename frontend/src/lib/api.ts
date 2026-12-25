import axios, { AxiosError, AxiosInstance, InternalAxiosRequestConfig } from 'axios'
import { getAuthToken, removeAuthToken } from './auth'

const API_BASE_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:8001'

class ApiClient {
  private client: AxiosInstance

  constructor() {
    this.client = axios.create({
      baseURL: API_BASE_URL,
      timeout: 30000,
      headers: {
        'Content-Type': 'application/json',
      },
    })

    this.setupInterceptors()
  }

  private setupInterceptors() {
    // Request interceptor - add auth token
    this.client.interceptors.request.use(
      (config: InternalAxiosRequestConfig) => {
        const token = getAuthToken()
        if (token && config.headers) {
          config.headers.Authorization = `Bearer ${token}`
        }
        return config
      },
      (error) => Promise.reject(error)
    )

    // Response interceptor - handle errors
    this.client.interceptors.response.use(
      (response) => response,
      (error: AxiosError) => {
        if (error.response?.status === 401) {
          removeAuthToken()
          localStorage.removeItem('netadmin-auth')   // persisted zustand session, otherwise /login redirects back to /
          window.location.href = '/login'
        }
        const detail = (error.response?.data as { detail?: unknown } | undefined)?.detail
        if (typeof detail === 'string') {
          error.message = detail
        } else if (Array.isArray(detail) && detail.length) {
          error.message = detail.map((d: { loc?: unknown[]; msg?: string }) => `${(d.loc ?? []).slice(1).join('.')}: ${d.msg}`).join('; ')
        }
        return Promise.reject(error)
      }
    )
  }

  getClient(): AxiosInstance {
    return this.client
  }

  // Generic methods
  async get<T>(url: string, params?: Record<string, unknown>) {
    const response = await this.client.get<T>(url, { params })
    return response.data
  }

  async post<T>(url: string, data?: unknown) {
    const response = await this.client.post<T>(url, data)
    return response.data
  }

  async upload<T>(url: string, formData: FormData) {
    const response = await this.client.post<T>(url, formData, {
      headers: { 'Content-Type': undefined },
    })
    return response.data
  }

  async patch<T>(url: string, data?: unknown) {
    const response = await this.client.patch<T>(url, data)
    return response.data
  }

  async put<T>(url: string, data?: unknown) {
    const response = await this.client.put<T>(url, data)
    return response.data
  }

  async delete<T>(url: string) {
    const response = await this.client.delete<T>(url)
    return response.data
  }
}

export const api = new ApiClient()

// API endpoint helpers
export interface SiteItem { id: string; name: string; slug: string; region?: string | null }
export interface DeviceTypeItem { id: string; manufacturer: string; model: string; slug: string }

export interface SnmpProfile {
  id: string; name: string; version: 'v1' | 'v2c'; port: number; timeout_seconds: number
  retries: number; description?: string | null; has_community: boolean
}
export interface SnmpProfileInput {
  name: string; community?: string; version: 'v1' | 'v2c'; port: number
  timeout_seconds: number; retries: number; description?: string
}
export interface DiscoveryScan {
  id: string; name?: string | null; targets: string; profile_ids: string[]
  status: 'pending' | 'running' | 'completed' | 'failed'
  total_hosts: number; scanned_hosts: number; found_hosts: number; error?: string | null
  started_at?: string | null; finished_at?: string | null; created_at: string
}
export interface DiscoveredDevice {
  id: string; scan_id?: string | null; ip: string; profile_id?: string | null
  sys_name?: string | null; sys_descr?: string | null; sys_object_id?: string | null
  sys_uptime_seconds?: number | null; sys_location?: string | null; vendor?: string | null
  suggested_role: string; status: 'new' | 'imported' | 'ignored'; device_id?: string | null
}

export interface AccessUser {
  id: string; username: string; full_name?: string | null; email?: string | null
  is_active: boolean; mfa_enabled: boolean; must_change_password: boolean; is_admin: boolean
  locked: boolean; last_login?: string | null; created_at: string; groups: { id: string; name: string }[]
}
export interface AccessGroup {
  id: string; name: string; description?: string | null; permissions: string[]
  require_mfa: boolean; is_system: boolean; member_count: number
}
export interface PermissionCatalog { resources: { key: string; label: string }[]; permissions: string[] }

export const endpoints = {
  access: {
    catalog: () => api.get<PermissionCatalog>('/api/v1/permissions'),
    users: () => api.get<AccessUser[]>('/api/v1/users'),
    createUser: (d: Record<string, unknown>) => api.post<AccessUser>('/api/v1/users', d),
    updateUser: ({ id, ...d }: { id: string } & Record<string, unknown>) => api.patch<AccessUser>(`/api/v1/users/${id}`, d),
    deleteUser: (id: string) => api.delete(`/api/v1/users/${id}`),
    resetPassword: ({ id, ...d }: { id: string; password: string; must_change_password: boolean }) => api.post(`/api/v1/users/${id}/password`, d),
    unlockUser: (id: string) => api.post(`/api/v1/users/${id}/unlock`),
    resetMfa: (id: string) => api.post(`/api/v1/users/${id}/mfa/reset`),
    groups: () => api.get<AccessGroup[]>('/api/v1/groups'),
    createGroup: (d: Record<string, unknown>) => api.post<AccessGroup>('/api/v1/groups', d),
    updateGroup: ({ id, ...d }: { id: string } & Record<string, unknown>) => api.patch<AccessGroup>(`/api/v1/groups/${id}`, d),
    deleteGroup: (id: string) => api.delete(`/api/v1/groups/${id}`),
  },
  snmp: {
    profiles: () => api.get<SnmpProfile[]>('/api/v1/snmp/profiles'),
    createProfile: (d: SnmpProfileInput) => api.post<SnmpProfile>('/api/v1/snmp/profiles', d),
    updateProfile: ({ id, ...d }: Partial<SnmpProfileInput> & { id: string }) => api.patch<SnmpProfile>(`/api/v1/snmp/profiles/${id}`, d),
    deleteProfile: (id: string) => api.delete(`/api/v1/snmp/profiles/${id}`),
    testProfile: ({ id, host }: { id: string; host: string }) =>
      api.post<{ ok: boolean; message: string; sys_name?: string; sys_descr?: string; vendor?: string }>(`/api/v1/snmp/profiles/${id}/test`, { host }),
    scans: () => api.get<DiscoveryScan[]>('/api/v1/snmp/scans'),
    scan: (id: string) => api.get<DiscoveryScan>(`/api/v1/snmp/scans/${id}`),
    startScan: (d: { name?: string; targets: string; profile_ids: string[] }) => api.post<DiscoveryScan>('/api/v1/snmp/scans', d),
    deleteScan: (id: string) => api.delete(`/api/v1/snmp/scans/${id}`),
    discovered: (scan_id: string) => api.get<DiscoveredDevice[]>('/api/v1/snmp/discovered', { scan_id }),
    importDiscovered: (d: { ids: string[]; site_id: string; role?: string; access_profile?: string }) =>
      api.post<{ imported: number; skipped: number; devices: { id: string; name: string; ip: string }[] }>('/api/v1/snmp/discovered/import', d),
    ignoreDiscovered: (d: { ids: string[]; ignored: boolean }) => api.post<{ updated: number }>('/api/v1/snmp/discovered/ignore', d),
  },
  sites: {
    list: () => api.get<SiteItem[]>('/api/v1/sites'),
    create: (data: { name: string }) => api.post<SiteItem>('/api/v1/sites', data),
    rename: ({ id, name }: { id: string; name: string }) => api.patch<SiteItem>(`/api/v1/sites/${id}`, { name }),
  },
  deviceTypes: {
    list: () => api.get<DeviceTypeItem[]>('/api/v1/device-types'),
    create: (data: { manufacturer: string; model: string }) => api.post<DeviceTypeItem>('/api/v1/device-types', data),
    update: ({ id, ...data }: { id: string; manufacturer: string; model: string }) => api.patch<DeviceTypeItem>(`/api/v1/device-types/${id}`, data),
  },
  devices: {
    list: (params?: Record<string, unknown>) => api.get<PaginatedResponse<Device>>('/api/v1/devices', params),
    get: (id: string) => api.get<Device>(`/api/v1/devices/${id}`),
    create: (data: DeviceCreate) => api.post<Device>('/api/v1/devices', data),
    update: (id: string, data: DeviceUpdate) => api.patch<Device>(`/api/v1/devices/${id}`, data),
    delete: (id: string) => api.delete(`/api/v1/devices/${id}`),
    sync: (id: string) => api.post(`/api/v1/devices/${id}/sync`),
    access: (id: string) => api.get<DeviceAccessInfo>(`/api/v1/devices/${id}/access`),
    interfaces: (id: string) => api.get<Interface[]>(`/api/v1/devices/${id}/interfaces`),
  },
  interfaces: {
    list: (params?: Record<string, unknown>) => api.get<Interface[]>('/api/v1/interfaces', params),
    get: (id: string) => api.get<Interface>(`/api/v1/interfaces/${id}`),
    create: (data: InterfaceCreate) => api.post<Interface>('/api/v1/interfaces', data),
    update: (id: string, data: InterfaceUpdate) => api.patch<Interface>(`/api/v1/interfaces/${id}`, data),
    delete: (id: string) => api.delete(`/api/v1/interfaces/${id}`),
    sync: (id: string) => api.post(`/api/v1/interfaces/${id}/sync`),
    monitor: (id: string, monitored?: boolean, community?: string) =>
      api.post<InterfaceMonitorResult>(`/api/v1/interfaces/${id}/monitor`, { monitored, community }),
    collectMonitored: () => api.post<{ status: string; collected: number }>(`/api/v1/interfaces/monitor/collect`),
    bulkSync: (deviceId: string) => api.post(`/api/v1/interfaces/bulk-sync`, { device_id: deviceId }),
    metrics: (id: string, params?: Record<string, unknown>) => api.get<{ metrics: unknown[] }>(`/api/v1/interfaces/${id}/metrics`, params),
  },
  monitoring: {
    metrics: {
      query: (data: { device_ids: string[]; metric_names: string[]; interface_ids?: string[]; time_from: string; time_to?: string; interval?: string; limit?: number }) =>
        api.post<MetricSeries[]>('/api/v1/monitoring/metrics/query', data),
      latest: (deviceIds: string[], metricNames: string[]) =>
        api.get<LatestMetric[]>('/api/v1/monitoring/metrics/latest', { device_ids: deviceIds, metric_names: metricNames }),
    },
    definitions: (params?: Record<string, unknown>) => api.get<MetricDefinitionItem[]>('/api/v1/monitoring/definitions', params),
    metricNames: () => api.get<string[]>('/api/v1/monitoring/metric-names'),
    importDefinitions: (file: File) => {
      const fd = new FormData(); fd.append('file', file)
      return api.upload<MetricImportResult>('/api/v1/monitoring/definitions/import', fd)
    },
    importValues: (file: File) => {
      const fd = new FormData(); fd.append('file', file)
      return api.upload<MetricImportResult>('/api/v1/monitoring/metrics/import', fd)
    },
    alertRules: {
      list: (params?: Record<string, unknown>) => api.get<AlertRule[]>('/api/v1/monitoring/alerts/rules', params),
      get: (id: string) => api.get<AlertRule>(`/api/v1/monitoring/alerts/rules/${id}`),
      create: (data: AlertRuleCreate) => api.post<AlertRule>('/api/v1/monitoring/alerts/rules', data),
      update: (id: string, data: Partial<AlertRuleCreate>) => api.patch<AlertRule>(`/api/v1/monitoring/alerts/rules/${id}`, data),
      delete: (id: string) => api.delete(`/api/v1/monitoring/alerts/rules/${id}`),
    },
    activeAlerts: {
      list: (params?: Record<string, unknown>) => api.get<ActiveAlert[]>('/api/v1/monitoring/alerts/active', params),
      acknowledge: (id: string, acknowledgedBy: string) => api.post(`/api/v1/monitoring/alerts/active/${id}/acknowledge`, { acknowledged_by: acknowledgedBy }),
      resolve: (id: string) => api.post(`/api/v1/monitoring/alerts/active/${id}/resolve`),
    },
    maintenance: {
      list: (params?: Record<string, unknown>) => api.get<MaintenanceWindow[]>('/api/v1/monitoring/maintenance', params),
      create: (data: MaintenanceWindowCreate) => api.post<MaintenanceWindow>('/api/v1/monitoring/maintenance', data),
      delete: (id: string) => api.delete(`/api/v1/monitoring/maintenance/${id}`),
    },
    sync: {
      zabbix: (deviceId: string) => api.post(`/api/v1/monitoring/sync/zabbix/${deviceId}`),
    },
  },
  config: {
    backups: {
      list: (params?: Record<string, unknown>) => api.get<Backup[]>('/api/v1/config/backups', params),
      create: (data: BackupCreate) => api.post<Backup>('/api/v1/config/backups', data),
      get: (id: string) => api.get<Backup>(`/api/v1/config/backups/${id}`),
      content: (id: string) => api.get<{ content: string; format: string; hash: string }>(`/api/v1/config/backups/${id}/content`),
      diff: (id: string, compareWithId: string) => api.post<{ diff: string; summary: unknown }>(`/api/v1/config/backups/${id}/diff`, { compare_with_id: compareWithId }),
    },
    changes: {
      list: (params?: Record<string, unknown>) => api.get<Change[]>('/api/v1/config/changes', params),
      create: (data: ChangeCreate) => api.post<Change>('/api/v1/config/changes', data),
      get: (id: string) => api.get<Change>(`/api/v1/config/changes/${id}`),
      approve: (id: string, approvedBy: string) => api.post(`/api/v1/config/changes/${id}/approve`, { approved_by: approvedBy }),
      execute: (id: string) => api.post(`/api/v1/config/changes/${id}/execute`),
    },
    templates: {
      list: (params?: Record<string, unknown>) => api.get<Template[]>('/api/v1/config/templates', params),
      create: (data: TemplateCreate) => api.post<Template>('/api/v1/config/templates', data),
    },
    goldenConfigs: {
      list: (params?: Record<string, unknown>) => api.get<GoldenConfig[]>('/api/v1/config/golden-configs', params),
      create: (data: GoldenConfigCreate) => api.post<GoldenConfig>('/api/v1/config/golden-configs', data),
      check: (id: string, deviceIds?: string[]) => api.post(`/api/v1/config/golden-configs/${id}/check`, { device_ids: deviceIds }),
    },
  },
  integrations: {
    sources: {
      list: (params?: Record<string, unknown>) => api.get<Source[]>('/api/v1/integrations/sources', params),
      create: (data: SourceCreate) => api.post<Source>('/api/v1/integrations/sources', data),
      get: (id: string) => api.get<Source>(`/api/v1/integrations/sources/${id}`),
      test: (id: string) => api.post(`/api/v1/integrations/sources/${id}/test`),
      syncJobs: (id: string, params?: Record<string, unknown>) => api.get<SyncJob[]>(`/api/v1/integrations/sources/${id}/sync-jobs`, params),
      triggerSync: (id: string, jobType?: string) => api.post(`/api/v1/integrations/sources/${id}/sync`, { job_type: jobType }),
    },
    notifications: {
      getSettings: () => api.get<{ settings: Record<string, any> }>('/api/v1/integrations/notifications/settings'),
      updateSettings: (data: Record<string, any>) => api.put<{ settings: Record<string, any>; saved: boolean }>('/api/v1/integrations/notifications/settings', data),
    },
    beesweb: {
      clients: (sourceId: string, params?: Record<string, unknown>) => api.get<BeeswebClient[]>(`/api/v1/integrations/beesweb/clients`, { source_id: sourceId, ...params }),
    },
    mikrotik: {
      sessions: (deviceId: string, params?: Record<string, unknown>) => api.get<MikroTikSession[]>(`/api/v1/integrations/mikrotik/sessions`, { device_id: deviceId, ...params }),
    },
    olt: {
      onus: (sourceId: string, params?: Record<string, unknown>) => api.get<OltOnu[]>(`/api/v1/integrations/olt/onus`, { source_id: sourceId, ...params }),
      authorize: (data: { source_id: string; pon_port: string; onu_id: number; serial_number: string; profile: string; vlan: number; description?: string }) =>
        api.post('/api/v1/integrations/olt/onus/authorize', data),
    },
  },
  topology: {
    graph: (params?: Record<string, unknown>) => api.get<TopologyGraph>('/api/v1/topology/graph', params),
    links: (params?: Record<string, unknown>) => api.get<{ id: string; local_device_id: string; remote_device_id: string }[]>('/api/v1/topology/links', params),
    neighbors: (deviceId: string) => api.get(`/api/v1/topology/devices/${deviceId}/neighbors`),
    discover: (sourceId: string) => api.post('/api/v1/topology/discover', { source_id: sourceId }),
  },
  alerts: {
    summary: () => api.get<{ total: number; by_severity: Record<string, number>; by_status: Record<string, number>; recent_24h: number }>('/api/v1/alerts/summary'),
    history: (params?: Record<string, unknown>) => api.get<AlertHistoryResponse[]>('/api/v1/alerts/history', params),
    zabbixProblems: (params?: Record<string, unknown>) => api.get<ZabbixProblem[]>('/api/v1/alerts/zabbix/problems', params),
    acknowledgeZabbix: (eventId: string, message?: string) => api.post(`/api/v1/alerts/zabbix/problems/${eventId}/acknowledge`, { message }),
    deviceAlerts: (deviceId: string, includeHistory?: boolean) => api.get(`/api/v1/alerts/devices/${deviceId}/alerts`, { include_history: includeHistory }),
    ruleTriggered: (ruleId: string) => api.get(`/api/v1/alerts/rules/${ruleId}/triggered`),
  },
  health: () => api.get<{ status: string; database: string; version: string }>('/health'),
}

// Import types for endpoints
import type {
  Device,
  DeviceAccessInfo,
  DeviceCreate,
  DeviceUpdate,
  Interface,
  InterfaceCreate,
  InterfaceUpdate,
  PaginatedResponse,
  MetricSeries,
  AlertRule,
  AlertRuleCreate,
  ActiveAlert,
  MaintenanceWindow,
  MaintenanceWindowCreate,
  Backup,
  BackupCreate,
  Change,
  ChangeCreate,
  Template,
  TemplateCreate,
  GoldenConfig,
  GoldenConfigCreate,
  Source,
  SourceCreate,
  SyncJob,
  BeeswebClient,
  MikroTikSession,
  OltOnu,
  TopologyGraph,
  ZabbixProblem,
  AlertHistoryResponse,
  LatestMetric,
  MetricDefinitionItem,
  MetricImportResult,
  InterfaceMonitorResult,
} from '@/types/api'
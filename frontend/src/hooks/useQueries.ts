import { useQuery, useMutation, useQueryClient, UseQueryOptions, UseMutationOptions } from '@tanstack/react-query'
import { endpoints } from '@/lib/api'
import type { SiteItem, DeviceTypeItem, SnmpProfile, SnmpProfileInput, DiscoveryScan, DiscoveredDevice } from '@/lib/api'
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
  LatestMetric,
  MetricDefinitionItem,
  MetricImportResult,
  InterfaceMonitorResult,
} from '@/types/api'

// ============================================================
// Query Keys
// ============================================================

export const queryKeys = {
  devices: {
    all: ['devices'] as const,
    list: (params?: Record<string, unknown>) => ['devices', 'list', params] as const,
    detail: (id: string) => ['devices', 'detail', id] as const,
    interfaces: (id: string) => ['devices', id, 'interfaces'] as const,
    access: (id: string) => ['devices', id, 'access'] as const,
  },
  interfaces: {
    all: ['interfaces'] as const,
    list: (params?: Record<string, unknown>) => ['interfaces', 'list', params] as const,
    detail: (id: string) => ['interfaces', 'detail', id] as const,
    metrics: (id: string, params?: Record<string, unknown>) => ['interfaces', id, 'metrics', params] as const,
  },
  monitoring: {
    metrics: {
      query: (data: unknown) => ['monitoring', 'metrics', 'query', data] as const,
      latest: (deviceIds: string[], metricNames: string[]) => ['monitoring', 'metrics', 'latest', deviceIds, metricNames] as const,
    },
    definitions: (params?: Record<string, unknown>) => ['monitoring', 'definitions', params] as const,
    metricNames: ['monitoring', 'metricNames'] as const,
    alertRules: {
      all: ['monitoring', 'alertRules'] as const,
      list: (params?: Record<string, unknown>) => ['monitoring', 'alertRules', 'list', params] as const,
      detail: (id: string) => ['monitoring', 'alertRules', 'detail', id] as const,
    },
    activeAlerts: {
      all: ['monitoring', 'activeAlerts'] as const,
      list: (params?: Record<string, unknown>) => ['monitoring', 'activeAlerts', 'list', params] as const,
    },
    maintenance: {
      all: ['monitoring', 'maintenance'] as const,
      list: (params?: Record<string, unknown>) => ['monitoring', 'maintenance', 'list', params] as const,
    },
  },
  config: {
    backups: {
      all: ['config', 'backups'] as const,
      list: (params?: Record<string, unknown>) => ['config', 'backups', 'list', params] as const,
      detail: (id: string) => ['config', 'backups', 'detail', id] as const,
      content: (id: string) => ['config', 'backups', 'content', id] as const,
    },
    changes: {
      all: ['config', 'changes'] as const,
      list: (params?: Record<string, unknown>) => ['config', 'changes', 'list', params] as const,
      detail: (id: string) => ['config', 'changes', 'detail', id] as const,
    },
    templates: {
      all: ['config', 'templates'] as const,
      list: (params?: Record<string, unknown>) => ['config', 'templates', 'list', params] as const,
    },
    goldenConfigs: {
      all: ['config', 'goldenConfigs'] as const,
      list: (params?: Record<string, unknown>) => ['config', 'goldenConfigs', 'list', params] as const,
    },
  },
  integrations: {
    sources: {
      all: ['integrations', 'sources'] as const,
      list: (params?: Record<string, unknown>) => ['integrations', 'sources', 'list', params] as const,
      detail: (id: string) => ['integrations', 'sources', 'detail', id] as const,
      syncJobs: (id: string, params?: Record<string, unknown>) => ['integrations', 'sources', id, 'syncJobs', params] as const,
    },
    beesweb: {
      clients: (sourceId: string, params?: Record<string, unknown>) => ['integrations', 'beesweb', 'clients', sourceId, params] as const,
    },
    mikrotik: {
      sessions: (deviceId: string, params?: Record<string, unknown>) => ['integrations', 'mikrotik', 'sessions', deviceId, params] as const,
    },
    olt: {
      onus: (sourceId: string, params?: Record<string, unknown>) => ['integrations', 'olt', 'onus', sourceId, params] as const,
    },
  },
  topology: {
    graph: (params?: Record<string, unknown>) => ['topology', 'graph', params] as const,
    links: (params?: Record<string, unknown>) => ['topology', 'links', params] as const,
    neighbors: (deviceId: string) => ['topology', 'neighbors', deviceId] as const,
  },
  alerts: {
    summary: () => ['alerts', 'summary'] as const,
    history: (params?: Record<string, unknown>) => ['alerts', 'history', params] as const,
    zabbixProblems: (params?: Record<string, unknown>) => ['alerts', 'zabbixProblems', params] as const,
    deviceAlerts: (deviceId: string, includeHistory?: boolean) => ['alerts', 'device', deviceId, includeHistory] as const,
    ruleTriggered: (ruleId: string) => ['alerts', 'ruleTriggered', ruleId] as const,
  },
  health: () => ['health'] as const,
}

// ============================================================
// Devices Hooks
// ============================================================

export function useDevices(
  params?: Record<string, unknown>,
  options?: UseQueryOptions<PaginatedResponse<Device>>
) {
  return useQuery({
    queryKey: queryKeys.devices.list(params),
    queryFn: () => endpoints.devices.list(params),
    ...options,
  })
}

export function useDevice(
  id: string,
  options?: UseQueryOptions<Device>
) {
  return useQuery({
    queryKey: queryKeys.devices.detail(id),
    queryFn: () => endpoints.devices.get(id),
    enabled: !!id,
    ...options,
  })
}

export function useDeviceInterfaces(
  deviceId: string,
  options?: UseQueryOptions<Interface[]>
) {
  return useQuery({
    queryKey: queryKeys.devices.interfaces(deviceId),
    queryFn: () => endpoints.devices.interfaces(deviceId),
    enabled: !!deviceId,
    ...options,
  })
}

export function useDeviceAccess(
  deviceId: string,
  options?: UseQueryOptions<DeviceAccessInfo>
) {
  return useQuery({
    queryKey: queryKeys.devices.access(deviceId),
    queryFn: () => endpoints.devices.access(deviceId),
    enabled: !!deviceId,
    ...options,
  })
}

export function useCreateDevice(
  options?: UseMutationOptions<Device, Error, DeviceCreate>
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: endpoints.devices.create,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.devices.all })
    },
    ...options,
  })
}

export function useUpdateDevice(
  options?: UseMutationOptions<Device, Error, { id: string; data: DeviceUpdate }>
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, data }) => endpoints.devices.update(id, data),
    onSuccess: (_, { id }) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.devices.detail(id) })
      queryClient.invalidateQueries({ queryKey: queryKeys.devices.all })
    },
    ...options,
  })
}

export function useDeleteDevice(
  options?: UseMutationOptions<unknown, Error, string>
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: endpoints.devices.delete,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.devices.all })
    },
    ...options,
  })
}

export function useSyncDevice(
  options?: UseMutationOptions<unknown, Error, string>
) {
  return useMutation({
    mutationFn: endpoints.devices.sync,
    ...options,
  })
}

// ============================================================
// Interfaces Hooks
// ============================================================

export function useInterfaces(
  params?: Record<string, unknown>,
  options?: UseQueryOptions<Interface[]>
) {
  return useQuery({
    queryKey: queryKeys.interfaces.list(params),
    queryFn: () => endpoints.interfaces.list(params),
    ...options,
  })
}

export function useInterface(
  id: string,
  options?: UseQueryOptions<Interface>
) {
  return useQuery({
    queryKey: queryKeys.interfaces.detail(id),
    queryFn: () => endpoints.interfaces.get(id),
    enabled: !!id,
    ...options,
  })
}

export function useInterfaceMetrics(
  interfaceId: string,
  params?: Record<string, unknown>,
  options?: UseQueryOptions<{ metrics: unknown[] }>
) {
  return useQuery({
    queryKey: queryKeys.interfaces.metrics(interfaceId, params),
    queryFn: () => endpoints.interfaces.metrics(interfaceId, params),
    enabled: !!interfaceId,
    ...options,
  })
}

export function useCreateInterface(
  options?: UseMutationOptions<Interface, Error, InterfaceCreate>
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: endpoints.interfaces.create,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.interfaces.all })
    },
    ...options,
  })
}

export function useUpdateInterface(
  options?: UseMutationOptions<Interface, Error, { id: string; data: InterfaceUpdate }>
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, data }) => endpoints.interfaces.update(id, data),
    onSuccess: (_, { id }) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.interfaces.detail(id) })
      queryClient.invalidateQueries({ queryKey: queryKeys.interfaces.all })
    },
    ...options,
  })
}

export function useDeleteInterface(
  options?: UseMutationOptions<unknown, Error, string>
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: endpoints.interfaces.delete,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.interfaces.all })
    },
    ...options,
  })
}

export function useSyncInterface(
  options?: UseMutationOptions<unknown, Error, string>
) {
  return useMutation({
    mutationFn: endpoints.interfaces.sync,
    ...options,
  })
}

export function useBulkSyncInterfaces(
  options?: UseMutationOptions<unknown, Error, string>
) {
  return useMutation({
    mutationFn: endpoints.interfaces.bulkSync,
    ...options,
  })
}

export function useToggleInterfaceMonitor(
  options?: UseMutationOptions<InterfaceMonitorResult, Error, { id: string; monitored?: boolean; community?: string }>
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, monitored, community }) => endpoints.interfaces.monitor(id, monitored, community),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.interfaces.all })
      queryClient.invalidateQueries({ queryKey: ['monitoring', 'metrics'] })
    },
    ...options,
  })
}

// ============================================================
// Monitoring Hooks
// ============================================================

export function useMetricsQuery(
  data: { device_ids: string[]; metric_names: string[]; interface_ids?: string[]; time_from: string; time_to?: string; interval?: string; limit?: number },
  options?: UseQueryOptions<MetricSeries[]>
) {
  return useQuery({
    queryKey: queryKeys.monitoring.metrics.query(data),
    queryFn: () => endpoints.monitoring.metrics.query(data),
    enabled: data.device_ids.length > 0 && data.metric_names.length > 0,
    ...options,
  })
}

export function useLatestMetrics(
  deviceIds: string[],
  metricNames: string[],
  options?: UseQueryOptions<LatestMetric[]>
) {
  return useQuery({
    queryKey: queryKeys.monitoring.metrics.latest(deviceIds, metricNames),
    queryFn: () => endpoints.monitoring.metrics.latest(deviceIds, metricNames),
    enabled: deviceIds.length > 0 && metricNames.length > 0,
    refetchInterval: 30000,
    ...options,
  })
}

export function useMetricDefinitions(
  params?: Record<string, unknown>,
  options?: UseQueryOptions<MetricDefinitionItem[]>
) {
  return useQuery({
    queryKey: queryKeys.monitoring.definitions(params),
    queryFn: () => endpoints.monitoring.definitions(params),
    ...options,
  })
}

export function useMetricNames(options?: UseQueryOptions<string[]>) {
  return useQuery({
    queryKey: queryKeys.monitoring.metricNames,
    queryFn: endpoints.monitoring.metricNames,
    ...options,
  })
}

export function useImportMetricDefinitions(
  options?: UseMutationOptions<MetricImportResult, Error, File>
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: endpoints.monitoring.importDefinitions,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['monitoring', 'definitions'] })
      queryClient.invalidateQueries({ queryKey: queryKeys.monitoring.metricNames })
    },
    ...options,
  })
}

export function useImportMetricValues(
  options?: UseMutationOptions<MetricImportResult, Error, File>
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: endpoints.monitoring.importValues,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['monitoring', 'metrics'] })
      queryClient.invalidateQueries({ queryKey: queryKeys.monitoring.metricNames })
    },
    ...options,
  })
}

export function useAlertRules(
  params?: Record<string, unknown>,
  options?: UseQueryOptions<AlertRule[]>
) {
  return useQuery({
    queryKey: queryKeys.monitoring.alertRules.list(params),
    queryFn: () => endpoints.monitoring.alertRules.list(params),
    ...options,
  })
}

export function useAlertRule(
  id: string,
  options?: UseQueryOptions<AlertRule>
) {
  return useQuery({
    queryKey: queryKeys.monitoring.alertRules.detail(id),
    queryFn: () => endpoints.monitoring.alertRules.get(id),
    enabled: !!id,
    ...options,
  })
}

export function useCreateAlertRule(
  options?: UseMutationOptions<AlertRule, Error, AlertRuleCreate>
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: endpoints.monitoring.alertRules.create,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.monitoring.alertRules.all })
      queryClient.invalidateQueries({ queryKey: queryKeys.monitoring.metricNames })
    },
    ...options,
  })
}

export function useUpdateAlertRule(
  options?: UseMutationOptions<AlertRule, Error, { id: string; data: Partial<AlertRuleCreate> }>
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, data }) => endpoints.monitoring.alertRules.update(id, data),
    onSuccess: (_, { id }) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.monitoring.alertRules.detail(id) })
      queryClient.invalidateQueries({ queryKey: queryKeys.monitoring.alertRules.all })
      queryClient.invalidateQueries({ queryKey: queryKeys.monitoring.metricNames })
    },
    ...options,
  })
}

export function useDeleteAlertRule(
  options?: UseMutationOptions<unknown, Error, string>
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: endpoints.monitoring.alertRules.delete,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.monitoring.alertRules.all })
      queryClient.invalidateQueries({ queryKey: queryKeys.monitoring.metricNames })
    },
    ...options,
  })
}

export function useActiveAlerts(
  params?: Record<string, unknown>,
  options?: UseQueryOptions<ActiveAlert[]>
) {
  return useQuery({
    queryKey: queryKeys.monitoring.activeAlerts.list(params),
    queryFn: () => endpoints.monitoring.activeAlerts.list(params),
    refetchInterval: 15000,
    ...options,
  })
}

export function useAcknowledgeAlert(
  options?: UseMutationOptions<unknown, Error, { id: string; acknowledgedBy: string }>
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, acknowledgedBy }) => endpoints.monitoring.activeAlerts.acknowledge(id, acknowledgedBy),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.monitoring.activeAlerts.all })
    },
    ...options,
  })
}

export function useResolveAlert(
  options?: UseMutationOptions<unknown, Error, string>
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: endpoints.monitoring.activeAlerts.resolve,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.monitoring.activeAlerts.all })
    },
    ...options,
  })
}

export function useMaintenanceWindows(
  params?: Record<string, unknown>,
  options?: UseQueryOptions<MaintenanceWindow[]>
) {
  return useQuery({
    queryKey: queryKeys.monitoring.maintenance.list(params),
    queryFn: () => endpoints.monitoring.maintenance.list(params),
    ...options,
  })
}

export function useCreateMaintenanceWindow(
  options?: UseMutationOptions<MaintenanceWindow, Error, MaintenanceWindowCreate>
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: endpoints.monitoring.maintenance.create,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.monitoring.maintenance.all })
    },
    ...options,
  })
}

export function useDeleteMaintenanceWindow(
  options?: UseMutationOptions<unknown, Error, string>
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: endpoints.monitoring.maintenance.delete,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.monitoring.maintenance.all })
    },
    ...options,
  })
}

export function useSyncZabbix(
  options?: UseMutationOptions<unknown, Error, string>
) {
  return useMutation({
    mutationFn: endpoints.monitoring.sync.zabbix,
    ...options,
  })
}

// ============================================================
// Config Hooks
// ============================================================

export function useBackups(
  params?: Record<string, unknown>,
  options?: UseQueryOptions<Backup[]>
) {
  return useQuery({
    queryKey: queryKeys.config.backups.list(params),
    queryFn: () => endpoints.config.backups.list(params),
    ...options,
  })
}

export function useBackup(
  id: string,
  options?: UseQueryOptions<Backup>
) {
  return useQuery({
    queryKey: queryKeys.config.backups.detail(id),
    queryFn: () => endpoints.config.backups.get(id),
    enabled: !!id,
    ...options,
  })
}

export function useBackupContent(
  id: string,
  options?: UseQueryOptions<{ content: string; format: string; hash: string }>
) {
  return useQuery({
    queryKey: queryKeys.config.backups.content(id),
    queryFn: () => endpoints.config.backups.content(id),
    enabled: !!id,
    ...options,
  })
}

export function useCreateBackup(
  options?: UseMutationOptions<Backup, Error, BackupCreate>
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: endpoints.config.backups.create,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.config.backups.all })
    },
    ...options,
  })
}

export function useDiffBackups(
  options?: UseMutationOptions<{ diff: string; summary: unknown }, Error, { id: string; compareWithId: string }>
) {
  return useMutation({
    mutationFn: ({ id, compareWithId }) => endpoints.config.backups.diff(id, compareWithId),
    ...options,
  })
}

export function useChanges(
  params?: Record<string, unknown>,
  options?: UseQueryOptions<Change[]>
) {
  return useQuery({
    queryKey: queryKeys.config.changes.list(params),
    queryFn: () => endpoints.config.changes.list(params),
    ...options,
  })
}

export function useChange(
  id: string,
  options?: UseQueryOptions<Change>
) {
  return useQuery({
    queryKey: queryKeys.config.changes.detail(id),
    queryFn: () => endpoints.config.changes.get(id),
    enabled: !!id,
    ...options,
  })
}

export function useCreateChange(
  options?: UseMutationOptions<Change, Error, ChangeCreate>
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: endpoints.config.changes.create,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.config.changes.all })
    },
    ...options,
  })
}

export function useApproveChange(
  options?: UseMutationOptions<unknown, Error, { id: string; approvedBy: string }>
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, approvedBy }) => endpoints.config.changes.approve(id, approvedBy),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.config.changes.all })
    },
    ...options,
  })
}

export function useExecuteChange(
  options?: UseMutationOptions<unknown, Error, string>
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: endpoints.config.changes.execute,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.config.changes.all })
    },
    ...options,
  })
}

export function useTemplates(
  params?: Record<string, unknown>,
  options?: UseQueryOptions<Template[]>
) {
  return useQuery({
    queryKey: queryKeys.config.templates.list(params),
    queryFn: () => endpoints.config.templates.list(params),
    ...options,
  })
}

export function useCreateTemplate(
  options?: UseMutationOptions<Template, Error, TemplateCreate>
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: endpoints.config.templates.create,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.config.templates.all })
    },
    ...options,
  })
}

export function useGoldenConfigs(
  params?: Record<string, unknown>,
  options?: UseQueryOptions<GoldenConfig[]>
) {
  return useQuery({
    queryKey: queryKeys.config.goldenConfigs.list(params),
    queryFn: () => endpoints.config.goldenConfigs.list(params),
    ...options,
  })
}

export function useCreateGoldenConfig(
  options?: UseMutationOptions<GoldenConfig, Error, GoldenConfigCreate>
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: endpoints.config.goldenConfigs.create,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.config.goldenConfigs.all })
    },
    ...options,
  })
}

export function useRunComplianceCheck(
  options?: UseMutationOptions<unknown, Error, { id: string; deviceIds?: string[] }>
) {
  return useMutation({
    mutationFn: ({ id, deviceIds }) => endpoints.config.goldenConfigs.check(id, deviceIds),
    ...options,
  })
}

// ============================================================
// Integrations Hooks
// ============================================================

export function useSources(
  params?: Record<string, unknown>,
  options?: UseQueryOptions<Source[]>
) {
  return useQuery({
    queryKey: queryKeys.integrations.sources.list(params),
    queryFn: () => endpoints.integrations.sources.list(params),
    ...options,
  })
}

export function useSource(
  id: string,
  options?: UseQueryOptions<Source>
) {
  return useQuery({
    queryKey: queryKeys.integrations.sources.detail(id),
    queryFn: () => endpoints.integrations.sources.get(id),
    enabled: !!id,
    ...options,
  })
}

export function useCreateSource(
  options?: UseMutationOptions<Source, Error, SourceCreate>
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: endpoints.integrations.sources.create,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.integrations.sources.all })
    },
    ...options,
  })
}

export function useTestSource(
  options?: UseMutationOptions<unknown, Error, string>
) {
  return useMutation({
    mutationFn: endpoints.integrations.sources.test,
    ...options,
  })
}

export function useSyncJobs(
  sourceId: string,
  params?: Record<string, unknown>,
  options?: UseQueryOptions<SyncJob[]>
) {
  return useQuery({
    queryKey: queryKeys.integrations.sources.syncJobs(sourceId, params),
    queryFn: () => endpoints.integrations.sources.syncJobs(sourceId, params),
    enabled: !!sourceId,
    ...options,
  })
}

export function useTriggerSync(
  options?: UseMutationOptions<unknown, Error, { sourceId: string; jobType?: string }>
) {
  return useMutation({
    mutationFn: ({ sourceId, jobType }) => endpoints.integrations.sources.triggerSync(sourceId, jobType),
    ...options,
  })
}

export function useBeeswebClients(
  sourceId: string,
  params?: Record<string, unknown>,
  options?: UseQueryOptions<BeeswebClient[]>
) {
  return useQuery({
    queryKey: queryKeys.integrations.beesweb.clients(sourceId, params),
    queryFn: () => endpoints.integrations.beesweb.clients(sourceId, params),
    enabled: !!sourceId,
    ...options,
  })
}

export function useMikrotikSessions(
  deviceId: string,
  params?: Record<string, unknown>,
  options?: UseQueryOptions<MikroTikSession[]>
) {
  return useQuery({
    queryKey: queryKeys.integrations.mikrotik.sessions(deviceId, params),
    queryFn: () => endpoints.integrations.mikrotik.sessions(deviceId, params),
    enabled: !!deviceId,
    refetchInterval: 30000,
    ...options,
  })
}

export function useOltOnus(
  sourceId: string,
  params?: Record<string, unknown>,
  options?: UseQueryOptions<OltOnu[]>
) {
  return useQuery({
    queryKey: queryKeys.integrations.olt.onus(sourceId, params),
    queryFn: () => endpoints.integrations.olt.onus(sourceId, params),
    enabled: !!sourceId,
    ...options,
  })
}

export function useAuthorizeOnu(
  options?: UseMutationOptions<unknown, Error, { source_id: string; pon_port: string; onu_id: number; serial_number: string; profile: string; vlan: number; description?: string }>
) {
  return useMutation({
    mutationFn: endpoints.integrations.olt.authorize,
    ...options,
  })
}

// ============================================================
// Topology Hooks
// ============================================================

export function useTopologyGraph(
  params?: Record<string, unknown>,
  options?: UseQueryOptions<TopologyGraph>
) {
  return useQuery({
    queryKey: queryKeys.topology.graph(params),
    queryFn: () => endpoints.topology.graph(params),
    ...options,
  })
}

export function useTopologyLinks(
  params?: Record<string, unknown>,
  options?: UseQueryOptions<{ id: string; local_device_id: string; remote_device_id: string }[]>
) {
  return useQuery({
    queryKey: queryKeys.topology.links(params),
    queryFn: () => endpoints.topology.links(params),
    ...options,
  })
}

export function useDeviceNeighbors(
  deviceId: string,
  options?: UseQueryOptions<unknown>
) {
  return useQuery({
    queryKey: queryKeys.topology.neighbors(deviceId),
    queryFn: () => endpoints.topology.neighbors(deviceId),
    enabled: !!deviceId,
    ...options,
  })
}

export function useTriggerDiscovery(
  options?: UseMutationOptions<unknown, Error, string>
) {
  return useMutation({
    mutationFn: endpoints.topology.discover,
    ...options,
  })
}

// ============================================================
// Alerts Hooks
// ============================================================

export function useAlertSummary(
  options?: UseQueryOptions<{ total: number; by_severity: Record<string, number>; by_status: Record<string, number>; recent_24h: number }>
) {
  return useQuery({
    queryKey: queryKeys.alerts.summary(),
    queryFn: endpoints.alerts.summary,
    refetchInterval: 30000,
    ...options,
  })
}

export function useAlertHistory(
  params?: Record<string, unknown>,
  options?: UseQueryOptions<unknown[]>
) {
  return useQuery({
    queryKey: queryKeys.alerts.history(params),
    queryFn: () => endpoints.alerts.history(params),
    ...options,
  })
}

export function useZabbixProblems(
  params?: Record<string, unknown>,
  options?: UseQueryOptions<ZabbixProblem[]>
) {
  return useQuery({
    queryKey: queryKeys.alerts.zabbixProblems(params),
    queryFn: () => endpoints.alerts.zabbixProblems(params),
    refetchInterval: 30000,
    ...options,
  })
}

export function useAcknowledgeZabbixProblem(
  options?: UseMutationOptions<unknown, Error, { eventId: string; message?: string }>
) {
  return useMutation({
    mutationFn: ({ eventId, message }) => endpoints.alerts.acknowledgeZabbix(eventId, message),
    ...options,
  })
}

export function useDeviceAlerts(
  deviceId: string,
  includeHistory = false,
  options?: UseQueryOptions<unknown>
) {
  return useQuery({
    queryKey: queryKeys.alerts.deviceAlerts(deviceId, includeHistory),
    queryFn: () => endpoints.alerts.deviceAlerts(deviceId, includeHistory),
    enabled: !!deviceId,
    ...options,
  })
}

export function useRuleTriggeredAlerts(
  ruleId: string,
  options?: UseQueryOptions<unknown>
) {
  return useQuery({
    queryKey: queryKeys.alerts.ruleTriggered(ruleId),
    queryFn: () => endpoints.alerts.ruleTriggered(ruleId),
    enabled: !!ruleId,
    ...options,
  })
}

// ============================================================
// Health Hook
// ============================================================

export function useHealth(
  options?: UseQueryOptions<{ status: string; database: string; version: string }>
) {
  return useQuery({
    queryKey: queryKeys.health(),
    queryFn: endpoints.health,
    refetchInterval: 60000,
    ...options,
  })
}

// ---------- Catalog: sites & device types ----------
export function useSites() {
  return useQuery<SiteItem[]>({ queryKey: ['sites'], queryFn: endpoints.sites.list })
}

export function useCreateSite(options?: UseMutationOptions<SiteItem, Error, { name: string }>) {
  const qc = useQueryClient()
  return useMutation({ mutationFn: endpoints.sites.create, ...options,
    onSuccess: (...a) => { qc.invalidateQueries({ queryKey: ['sites'] }); options?.onSuccess?.(...a) } })
}

export function useRenameSite(options?: UseMutationOptions<SiteItem, Error, { id: string; name: string }>) {
  const qc = useQueryClient()
  return useMutation({ mutationFn: endpoints.sites.rename, ...options,
    onSuccess: (...a) => { qc.invalidateQueries({ queryKey: ['sites'] }); options?.onSuccess?.(...a) } })
}

export function useDeviceTypes() {
  return useQuery<DeviceTypeItem[]>({ queryKey: ['device-types'], queryFn: endpoints.deviceTypes.list })
}

export function useCreateDeviceType(options?: UseMutationOptions<DeviceTypeItem, Error, { manufacturer: string; model: string }>) {
  const qc = useQueryClient()
  return useMutation({ mutationFn: endpoints.deviceTypes.create, ...options,
    onSuccess: (...a) => { qc.invalidateQueries({ queryKey: ['device-types'] }); options?.onSuccess?.(...a) } })
}

export function useUpdateDeviceType(options?: UseMutationOptions<DeviceTypeItem, Error, { id: string; manufacturer: string; model: string }>) {
  const qc = useQueryClient()
  return useMutation({ mutationFn: endpoints.deviceTypes.update, ...options,
    onSuccess: (...a) => { qc.invalidateQueries({ queryKey: ['device-types'] }); options?.onSuccess?.(...a) } })
}


// ---------- SNMP ----------
export function useSnmpProfiles() {
  return useQuery<SnmpProfile[]>({ queryKey: ['snmp', 'profiles'], queryFn: endpoints.snmp.profiles })
}
function snmpMutation<TData, TVars>(fn: (v: TVars) => Promise<TData>, keys: string[][], options?: UseMutationOptions<TData, Error, TVars>) {
  const qc = useQueryClient()
  return useMutation({ mutationFn: fn, ...options,
    onSuccess: (...a) => { keys.forEach(k => qc.invalidateQueries({ queryKey: k })); (options?.onSuccess as any)?.(...a) } })
}
export const useCreateSnmpProfile = (o?: UseMutationOptions<SnmpProfile, Error, SnmpProfileInput>) => snmpMutation(endpoints.snmp.createProfile, [['snmp', 'profiles']], o)
export const useUpdateSnmpProfile = (o?: UseMutationOptions<SnmpProfile, Error, Partial<SnmpProfileInput> & { id: string }>) => snmpMutation(endpoints.snmp.updateProfile, [['snmp', 'profiles']], o)
export const useDeleteSnmpProfile = (o?: UseMutationOptions<unknown, Error, string>) => snmpMutation(endpoints.snmp.deleteProfile, [['snmp', 'profiles']], o)
export const useTestSnmpProfile = (o?: UseMutationOptions<Awaited<ReturnType<typeof endpoints.snmp.testProfile>>, Error, { id: string; host: string }>) =>
  useMutation({ mutationFn: endpoints.snmp.testProfile, ...o })

export function useSnmpScans() {
  return useQuery<DiscoveryScan[]>({
    queryKey: ['snmp', 'scans'], queryFn: endpoints.snmp.scans,
    refetchInterval: (q) => (q.state.data?.some(s => s.status === 'running' || s.status === 'pending') ? 1500 : false),
    refetchIntervalInBackground: true,
  })
}
export function useDiscovered(scanId?: string, running = false) {
  return useQuery<DiscoveredDevice[]>({
    queryKey: ['snmp', 'discovered', scanId], enabled: !!scanId,
    queryFn: () => endpoints.snmp.discovered(scanId!), refetchInterval: running ? 1500 : false, refetchIntervalInBackground: true,
  })
}
export const useStartScan = (o?: UseMutationOptions<DiscoveryScan, Error, { name?: string; targets: string; profile_ids: string[] }>) => snmpMutation(endpoints.snmp.startScan, [['snmp', 'scans']], o)
export const useDeleteScan = (o?: UseMutationOptions<unknown, Error, string>) => snmpMutation(endpoints.snmp.deleteScan, [['snmp', 'scans']], o)
export const useImportDiscovered = (o?: UseMutationOptions<Awaited<ReturnType<typeof endpoints.snmp.importDiscovered>>, Error, { ids: string[]; site_id: string; role?: string; access_profile?: string }>) =>
  snmpMutation(endpoints.snmp.importDiscovered, [['snmp', 'discovered'], ['devices']], o)
export const useIgnoreDiscovered = (o?: UseMutationOptions<{ updated: number }, Error, { ids: string[]; ignored: boolean }>) => snmpMutation(endpoints.snmp.ignoreDiscovered, [['snmp', 'discovered']], o)

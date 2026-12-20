import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Device, Interface, ActiveAlert, TopologyNode, TopologyEdge } from '@/types/api'

interface UIState {
  // Sidebar
  sidebarOpen: boolean
  toggleSidebar: () => void
  setSidebarOpen: (open: boolean) => void

  // Theme
  theme: 'light' | 'dark' | 'system'
  setTheme: (theme: 'light' | 'dark' | 'system') => void

  // Selected items
  selectedDeviceId: string | null
  setSelectedDeviceId: (id: string | null) => void
  selectedInterfaceId: string | null
  setSelectedInterfaceId: (id: string | null) => void

  // Topology
  topologyViewport: { x: number; y: number; zoom: number }
  setTopologyViewport: (viewport: { x: number; y: number; zoom: number }) => void
  topologyNodes: TopologyNode[]
  setTopologyNodes: (nodes: TopologyNode[]) => void
  topologyEdges: TopologyEdge[]
  setTopologyEdges: (edges: TopologyEdge[]) => void

  // Filters
  deviceFilters: {
    siteId?: string
    role?: string
    status?: string
    search?: string
  }
  setDeviceFilters: (filters: Partial<UIState['deviceFilters']>) => void
  clearDeviceFilters: () => void

  // Real-time
  realTimeEnabled: boolean
  setRealTimeEnabled: (enabled: boolean) => void

  // Notifications
  notificationPermission: NotificationPermission
  requestNotificationPermission: () => Promise<void>
}

export const useUIStore = create<UIState>()(
  persist(
    (set, get) => ({
      // Sidebar
      sidebarOpen: true,
      toggleSidebar: () => set((state) => ({ sidebarOpen: !state.sidebarOpen })),
      setSidebarOpen: (open) => set({ sidebarOpen: open }),

      // Theme
      theme: 'system',
      setTheme: (theme) => set({ theme }),

      // Selected items
      selectedDeviceId: null,
      setSelectedDeviceId: (id) => set({ selectedDeviceId: id }),
      selectedInterfaceId: null,
      setSelectedInterfaceId: (id) => set({ selectedInterfaceId: id }),

      // Topology
      topologyViewport: { x: 0, y: 0, zoom: 1 },
      setTopologyViewport: (viewport) => set({ topologyViewport: viewport }),
      topologyNodes: [],
      setTopologyNodes: (nodes) => set({ topologyNodes: nodes }),
      topologyEdges: [],
      setTopologyEdges: (edges) => set({ topologyEdges: edges }),

      // Filters
      deviceFilters: {},
      setDeviceFilters: (filters) => set((state) => ({ deviceFilters: { ...state.deviceFilters, ...filters } })),
      clearDeviceFilters: () => set({ deviceFilters: {} }),

      // Real-time
      realTimeEnabled: true,
      setRealTimeEnabled: (enabled) => set({ realTimeEnabled: enabled }),

      // Notifications
      notificationPermission: 'default',
      requestNotificationPermission: async () => {
        const permission = await Notification.requestPermission()
        set({ notificationPermission: permission })
      },
    }),
    {
      name: 'netadmin-ui',
      partialize: (state) => ({
        sidebarOpen: state.sidebarOpen,
        theme: state.theme,
        realTimeEnabled: state.realTimeEnabled,
        deviceFilters: state.deviceFilters,
      }),
    }
  )
)

// Data cache store
interface DataCacheState {
  devices: Map<string, Device>
  interfaces: Map<string, Interface>
  alerts: Map<string, ActiveAlert>
  setDevice: (device: Device) => void
  setDevices: (devices: Device[]) => void
  getDevice: (id: string) => Device | undefined
  setInterface: (iface: Interface) => void
  setInterfaces: (interfaces: Interface[]) => void
  getInterface: (id: string) => Interface | undefined
  setAlert: (alert: ActiveAlert) => void
  setAlerts: (alerts: ActiveAlert[]) => void
  getAlert: (id: string) => ActiveAlert | undefined
  clear: () => void
}

export const useDataCache = create<DataCacheState>((set, get) => ({
  devices: new Map(),
  interfaces: new Map(),
  alerts: new Map(),

  setDevice: (device) =>
    set((state) => {
      const newDevices = new Map(state.devices)
      newDevices.set(device.id, device)
      return { devices: newDevices }
    }),

  setDevices: (devices) =>
    set(() => ({
      devices: new Map(devices.map((d) => [d.id, d])),
    })),

  getDevice: (id) => get().devices.get(id),

  setInterface: (iface) =>
    set((state) => {
      const newInterfaces = new Map(state.interfaces)
      newInterfaces.set(iface.id, iface)
      return { interfaces: newInterfaces }
    }),

  setInterfaces: (interfaces) =>
    set(() => ({
      interfaces: new Map(interfaces.map((i) => [i.id, i])),
    })),

  getInterface: (id) => get().interfaces.get(id),

  setAlert: (alert) =>
    set((state) => {
      const newAlerts = new Map(state.alerts)
      newAlerts.set(alert.id, alert)
      return { alerts: newAlerts }
    }),

  setAlerts: (alerts) =>
    set(() => ({
      alerts: new Map(alerts.map((a) => [a.id, a])),
    })),

  getAlert: (id) => get().alerts.get(id),

  clear: () => set({ devices: new Map(), interfaces: new Map(), alerts: new Map() }),
}))
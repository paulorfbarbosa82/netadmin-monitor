"use client"

import * as React from "react"
import { useQueryClient } from "@tanstack/react-query"
import {
  Server,
  Wifi,
  AlertTriangle,
  Network,
  TrendingUp,
  TrendingDown,
  Activity,
  Database,
  RefreshCw,
  CheckCircle,
  XCircle,
  AlertCircle,
  Info,
} from "lucide-react"
import { format, subHours } from "date-fns"
import { useDevices } from "@/hooks/useQueries"
import { useAlertSummary, useZabbixProblems, useHealth } from "@/hooks/useQueries"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge, BadgeWithDot } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import { ScrollArea } from "@/components/ui/scroll-area"
import { cn, formatBytes, formatDuration } from "@/lib/utils"
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, AreaChart, Area } from "recharts"

const STAT_CARDS = [
  { name: "Dispositivos", icon: Server, color: "text-blue-500", bg: "bg-blue-500/10" },
  { name: "Interfaces", icon: Wifi, color: "text-green-500", bg: "bg-green-500/10" },
  { name: "Alertas Ativos", icon: AlertTriangle, color: "text-red-500", bg: "bg-red-500/10" },
  { name: "Links Topologia", icon: Network, color: "text-purple-500", bg: "bg-purple-500/10" },
]

const SEVERITY_COLORS = {
  info: "text-blue-500",
  warning: "text-yellow-500",
  critical: "text-red-500",
  disaster: "text-red-700",
}

const SEVERITY_ICONS = {
  info: Info,
  warning: AlertCircle,
  critical: XCircle,
  disaster: AlertCircle,
}

export function Dashboard() {
  const queryClient = useQueryClient()
  const { data: devicesData, isLoading: devicesLoading } = useDevices({ page_size: 100 })
  const { data: alertSummary } = useAlertSummary()
  const { data: zabbixProblems } = useZabbixProblems({ limit: 10 })
  const { data: health, refetch: refetchHealth } = useHealth()

  const devices = devicesData?.items || []
  const onlineDevices = devices.filter(d => d.status === "active").length
  const offlineDevices = devices.filter(d => d.status === "offline").length
  const maintenanceDevices = devices.filter(d => d.status === "maintenance").length

  // Generate mock time series data for charts
  const generateTrafficData = () => {
    const data = []
    const now = new Date()
    for (let i = 23; i >= 0; i--) {
      const time = subHours(now, i)
      data.push({
        time: format(time, "HH:mm"),
        inbound: Math.random() * 1000000000 + 500000000,
        outbound: Math.random() * 800000000 + 300000000,
      })
    }
    return data
  }

  const generateCpuData = () => {
    const data = []
    const now = new Date()
    for (let i = 23; i >= 0; i--) {
      const time = subHours(now, i)
      data.push({
        time: format(time, "HH:mm"),
        cpu: Math.random() * 40 + 20,
        memory: Math.random() * 30 + 40,
      })
    }
    return data
  }

  const trafficData = generateTrafficData()
  const cpuData = generateCpuData()

  const handleRefresh = () => {
    queryClient.invalidateQueries()
    refetchHealth()
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Dashboard</h1>
          <p className="text-muted-foreground">Visão geral da infraestrutura de rede</p>
        </div>
        <Button onClick={handleRefresh} variant="outline" className="gap-2">
          <RefreshCw className="h-4 w-4" />
          Atualizar
        </Button>
      </div>

      {/* Health Status */}
      <div className="flex items-center gap-4">
        <BadgeWithDot
          variant={health?.status === "healthy" ? "success" : "destructive"}
          dot
          dotColor={health?.status === "healthy" ? "bg-status-online" : "bg-status-offline"}
        >
          {health?.status === "healthy" ? "Sistema Saudável" : "Sistema Degradado"}
        </BadgeWithDot>
        <Badge variant="secondary">DB: {health?.database || "desconhecido"}</Badge>
        <Badge variant="secondary">v{health?.version || "0.1.0"}</Badge>
      </div>

      {/* Stat Cards */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Dispositivos Totais</CardTitle>
            <Server className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{devices.length}</div>
            <p className="text-xs text-muted-foreground">
              {onlineDevices} online • {offlineDevices} offline • {maintenanceDevices} manutenção
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Alertas Ativos</CardTitle>
            <AlertTriangle className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{alertSummary?.total || 0}</div>
            <p className="text-xs text-muted-foreground">
              {alertSummary?.by_severity?.critical || 0} críticos • {alertSummary?.by_severity?.warning || 0} avisos • {alertSummary?.recent_24h || 0} nas últimas 24h
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Interfaces Monitoradas</CardTitle>
            <Wifi className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">—</div>
            <p className="text-xs text-muted-foreground">Conecte Zabbix para ver métricas</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Links Topologia</CardTitle>
            <Network className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">—</div>
            <p className="text-xs text-muted-foreground">Execute descoberta LLDP/CDP</p>
          </CardContent>
        </Card>
      </div>

      {/* Charts Row */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Traffic Chart */}
        <Card>
          <CardHeader>
            <CardTitle>Tráfego de Rede (24h · Mbps)</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trafficData}>
                  <defs>
                    <linearGradient id="colorInbound" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="hsl(var(--primary))" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="colorOutbound" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="hsl(var(--status-online))" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="hsl(var(--status-online))" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                  <XAxis dataKey="time" tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 11 }} interval="preserveStartEnd" />
                  <YAxis tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 11 }} tickFormatter={(v) => `${Math.round(v / 1_000_000)}`} />
                  <Tooltip
                    formatter={(value: number) => [`${(value / 1_000_000).toFixed(1)} Mbps`, ""]}
                    labelFormatter={(label: string) => label}
                    contentStyle={{ backgroundColor: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: "8px" }}
                  />
                  <Area type="monotone" dataKey="inbound" stroke="hsl(var(--primary))" fillOpacity={1} fill="url(#colorInbound)" name="Entrada" />
                  <Area type="monotone" dataKey="outbound" stroke="hsl(var(--status-online))" fillOpacity={1} fill="url(#colorOutbound)" name="Saída" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        {/* CPU/Memory Chart */}
        <Card>
          <CardHeader>
            <CardTitle>Recursos do Sistema (24h)</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={cpuData}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                  <XAxis dataKey="time" tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 11 }} interval="preserveStartEnd" />
                  <YAxis tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 11 }} domain={[0, 100]} tickFormatter={(v) => `${v}%`} />
                  <Tooltip
                    formatter={(value: number) => [`${value.toFixed(1)}%`, ""]}
                    contentStyle={{ backgroundColor: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: "8px" }}
                  />
                  <Line type="monotone" dataKey="cpu" stroke="hsl(var(--destructive))" strokeWidth={2} dot={false} name="CPU %" />
                  <Line type="monotone" dataKey="memory" stroke="hsl(var(--primary))" strokeWidth={2} dot={false} name="Memória %" />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Recent Alerts & Devices */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Recent Alerts */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Alertas Recentes (Zabbix)</CardTitle>
            <Button variant="ghost" size="sm" asChild>
              <a href="/alerts">Ver todos</a>
            </Button>
          </CardHeader>
          <CardContent>
            <ScrollArea className="h-96">
              <div className="space-y-3">
                {zabbixProblems?.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-full text-muted-foreground">
                    <CheckCircle className="h-12 w-12 text-status-online mb-2" />
                    <p>Nenhum alerta ativo</p>
                  </div>
                ) : (
                  zabbixProblems?.slice(0, 10).map((problem) => {
                    const Icon = SEVERITY_ICONS[problem.severity === 5 ? "disaster" : problem.severity === 4 ? "critical" : problem.severity === 3 ? "warning" : "info"] || Info
                    return (
                      <div key={problem.eventid} className="flex items-start gap-3 p-3 rounded-lg border hover:bg-accent/50 transition-colors">
                        <Icon className={cn("h-5 w-5 flex-shrink-0 mt-0.5", SEVERITY_COLORS[problem.severity === 5 ? "disaster" : problem.severity === 4 ? "critical" : problem.severity === 3 ? "warning" : "info"] || "text-blue-500")} />
                        <div className="flex-1 min-w-0">
                          <p className="font-medium text-sm">{problem.name}</p>
                          <p className="text-xs text-muted-foreground">{problem.host} • {problem.age}</p>
                        </div>
                        <Badge variant={
                          problem.severity === 5 ? "destructive" :
                          problem.severity === 4 ? "destructive" :
                          problem.severity === 3 ? "warning" : "info"
                        }>
                          {problem.acknowledged ? "Reconhecido" : "Ativo"}
                        </Badge>
                      </div>
                    )
                  })
                )}
              </div>
            </ScrollArea>
          </CardContent>
        </Card>

        {/* Devices Status */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Dispositivos por Status</CardTitle>
            <Button variant="ghost" size="sm" asChild>
              <a href="/devices">Ver todos</a>
            </Button>
          </CardHeader>
          <CardContent>
            <ScrollArea className="h-96">
              <div className="space-y-2">
                {devices.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-full text-muted-foreground">
                    <Server className="h-12 w-12 mb-2" />
                    <p>Nenhum dispositivo cadastrado</p>
                    <Button variant="outline" size="sm" className="mt-2" asChild>
                      <a href="/devices/new">Adicionar primeiro</a>
                    </Button>
                  </div>
                ) : (
                  devices.slice(0, 10).map((device) => (
                    <div key={device.id} className="flex items-center justify-between p-3 rounded-lg border hover:bg-accent/50 transition-colors">
                      <div className="flex items-center gap-3">
                        <BadgeWithDot
                          variant={
                            device.status === "active" ? "success" :
                            device.status === "offline" ? "destructive" :
                            device.status === "maintenance" ? "warning" : "secondary"
                          }
                          dot
                          dotColor={
                            device.status === "active" ? "bg-status-online" :
                            device.status === "offline" ? "bg-status-offline" :
                            device.status === "maintenance" ? "bg-status-warning" : "bg-muted"
                          }
                        >
                          {device.status}
                        </BadgeWithDot>
                        <div>
                          <p className="font-medium text-sm">{device.name}</p>
                          <p className="text-xs text-muted-foreground">{device.management_ip || "Sem IP de gerência"}</p>
                        </div>
                      </div>
                      <Badge variant="secondary">{device.platform || "—"}</Badge>
                    </div>
                  ))
                )}
              </div>
            </ScrollArea>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
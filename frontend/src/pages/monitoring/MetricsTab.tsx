"use client"

import * as React from "react"
import { useEffect, useState } from "react"
import { Search, RefreshCw, ChevronDown, Eye, BarChart2, TrendingUp, Download, Calendar, Clock, Upload } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { formatDistanceToNow } from "date-fns"
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, AreaChart, Area } from "recharts"
import { useDevices, useMetricDefinitions, useLatestMetrics, useMetricsQuery } from "@/hooks/useQueries"
import { MetricImportDialog } from "@/components/monitoring/MetricImportDialog"
import { isTrafficMetric, metricDisplay } from "@/lib/metricFormat"
import type { MetricSeries } from "@/types/api"

export function MetricsTab() {
  const [selectedDevices, setSelectedDevices] = useState<string[]>([])
  const [selectedMetrics, setSelectedMetrics] = useState<string[]>(["cpu_usage", "memory_usage", "interface_traffic_in", "interface_traffic_out"])
  const [timeRange, setTimeRange] = useState("1h")
  const [viewingDevice, setViewingDevice] = useState<any>(null)
  const [importOpen, setImportOpen] = useState(false)
  const [metricsInitialized, setMetricsInitialized] = useState(false)

  const { data: devicesData } = useDevices({ page_size: 200 })
  const { data: definitionsData, refetch: refetchDefinitions } = useMetricDefinitions({ enabled: true })

  const allDevices = devicesData?.items || []
  const allMetrics = definitionsData?.length
    ? definitionsData.map(d => d.name)
    : ["cpu_usage", "memory_usage", "interface_traffic_in", "interface_traffic_out"]

  const { data: latestMetrics, refetch: refetchLatest } = useLatestMetrics(
    selectedDevices,
    selectedMetrics
  )

  const timeFrom = React.useMemo(() => {
    const minutes: Record<string, number> = { "15m": 15, "1h": 60, "6h": 360, "24h": 1440, "7d": 10080 }
    return new Date(Date.now() - (minutes[timeRange] ?? 60) * 60_000).toISOString()
  }, [timeRange])

  const chartMetrics = selectedMetrics.slice(0, 6)
  const { data: metricSeries, refetch: refetchSeries } = useMetricsQuery({
    device_ids: selectedDevices,
    metric_names: chartMetrics,
    time_from: timeFrom,
    limit: 5000,
  })

  useEffect(() => {
    if (allDevices.length && selectedDevices.length === 0) {
      setSelectedDevices(allDevices.map(d => d.id))
    }
  }, [allDevices.length])

  useEffect(() => {
    if (!metricsInitialized && definitionsData?.length) {
      setSelectedMetrics(definitionsData.map(d => d.name).slice(0, 50))
      setMetricsInitialized(true)
    }
  }, [definitionsData, metricsInitialized])

  const handleDeviceToggle = (id: string) => {
    setSelectedDevices(prev => prev.includes(id) ? prev.filter(d => d !== id) : [...prev, id])
  }

  const handleMetricToggle = (name: string) => {
    setSelectedMetrics(prev => prev.includes(name) ? prev.filter(m => m !== name) : [...prev, name])
  }

  const timeRangeOptions = [
    { value: "15m", label: "15 min" },
    { value: "1h", label: "1 hora" },
    { value: "6h", label: "6 horas" },
    { value: "24h", label: "24 horas" },
    { value: "7d", label: "7 dias" },
  ]

  return (
    <div className="space-y-6">
      {/* Controls */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>Métricas em Tempo Real</CardTitle>
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-muted-foreground" />
              <Select value={timeRange} onValueChange={setTimeRange}>
                <SelectTrigger className="w-[140px]"><SelectValue placeholder="Período" /></SelectTrigger>
                <SelectContent>
                  {timeRangeOptions.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <Button variant="outline" size="sm" onClick={() => setImportOpen(true)}>
              <Upload className="h-4 w-4 mr-2" /> Importar
            </Button>
            <Button variant="outline" size="sm" onClick={() => { refetchDefinitions(); refetchLatest(); refetchSeries() }}>
              <RefreshCw className="h-4 w-4 mr-2" /> Atualizar
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 md:grid-cols-3">
            <div>
              <label className="text-sm font-medium mb-2 block">Dispositivos ({selectedDevices.length}/{allDevices.length})</label>
              <div className="max-h-48 overflow-y-auto space-y-1 border rounded p-2">
                {allDevices.slice(0, 20).map(device => (
                  <label key={device.id} className="flex items-center gap-2 cursor-pointer text-sm">
                    <input type="checkbox" checked={selectedDevices.includes(device.id)} onChange={() => handleDeviceToggle(device.id)} className="h-4 w-4" />
                    <span className="truncate">{device.name}</span>
                    <Badge variant="secondary" className="ml-auto">{device.status}</Badge>
                  </label>
                ))}
              </div>
            </div>
            <div>
              <label className="text-sm font-medium mb-2 block">Métricas ({selectedMetrics.length})</label>
              <div className="max-h-48 overflow-y-auto space-y-1 border rounded p-2">
                {allMetrics.slice(0, 200).map(metric => (
                  <label key={metric} className="flex items-center gap-2 cursor-pointer text-sm">
                    <input type="checkbox" checked={selectedMetrics.includes(metric)} onChange={() => handleMetricToggle(metric)} className="h-4 w-4" />
                    <span>{metric}</span>
                  </label>
                ))}
              </div>
            </div>
            <div>
              <label className="text-sm font-medium mb-2 block">Últimos Valores</label>
              <div className="max-h-48 overflow-y-auto space-y-2 border rounded p-2">
                {latestMetrics?.map(m => {
                  const display = metricDisplay(m.metric_name, m.unit)
                  return (
                    <div key={`${m.device_id}-${m.metric_name}`} className="text-xs">
                      <span className="font-medium">{m.device_id.slice(0, 8)}</span> -
                      <span className="text-muted-foreground">{m.metric_name}</span>:
                      <span className="font-mono">{display.format(display.scale(m.value ?? 0, m.unit))}</span>
                      <Badge variant="secondary" className="ml-1">{m.quality}</Badge>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Charts */}
      {selectedDevices.length > 0 && selectedMetrics.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Gráficos</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {chartMetrics.map((metric, idx) => {
                const display = metricDisplay(metric)
                const data = buildChartData(metric, metricSeries, timeRange)
                return (
                  <div key={metric} className="h-64">
                    <h4 className="text-sm font-medium mb-2">
                      {metric} <span className="text-muted-foreground font-normal">({display.unit})</span>
                    </h4>
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={data}>
                        <defs>
                          <linearGradient id={`color${idx}`} x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="hsl(var(--primary))" stopOpacity={0.3} />
                            <stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                        <XAxis dataKey="time" tick={{ fontSize: 10 }} />
                        <YAxis tick={{ fontSize: 10 }} tickFormatter={display.tick} domain={display.domain} width={48} />
                        <Tooltip formatter={value => [display.format(Number(value)), metric]} />
                        <Area type="monotone" dataKey="value" stroke="hsl(var(--primary))" fillOpacity={1} fill={`url(#color${idx})`} />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                )
              })}
            </div>
          </CardContent>
        </Card>
      )}

      <MetricImportDialog open={importOpen} onClose={() => setImportOpen(false)} />
    </div>
  )
}

function buildChartData(metric: string, series: MetricSeries[] | undefined, timeRange: string) {
  const display = metricDisplay(metric)
  const relevant = series?.filter(s => s.metric_name === metric) ?? []
  if (!relevant.length) return generateMockData(metric)

  const groups = new Map<string, { sum: number; count: number }>()
  for (const s of relevant) {
    for (const point of s.points) {
      const key = point.time
      const entry = groups.get(key) ?? { sum: 0, count: 0 }
      entry.sum += display.scale(point.value, s.unit)
      entry.count += 1
      groups.set(key, entry)
    }
  }

  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([iso, g]) => ({
      time: timeRange === "7d"
        ? new Date(iso).toLocaleDateString([], { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })
        : new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      value: isTrafficMetric(metric) ? g.sum : g.sum / g.count,
    }))
}

function generateMockData(metric: string) {
  const display = metricDisplay(metric)
  const data = []
  const now = new Date()
  for (let i = 59; i >= 0; i--) {
    const time = new Date(now.getTime() - i * 60000)
    let raw = 0
    if (metric.includes("cpu")) raw = Math.random() * 50 + 20
    else if (metric.includes("memory")) raw = Math.random() * 30 + 40
    else if (metric.includes("traffic_in")) raw = Math.random() * 800_000_000 + 100_000_000
    else if (metric.includes("traffic_out")) raw = Math.random() * 600_000_000 + 50_000_000
    else raw = Math.random() * 100
    data.push({ time: time.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), value: display.scale(raw) })
  }
  return data
}
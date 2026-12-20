"use client"

import * as React from "react"
import { useState } from "react"
import { Search, Filter, RefreshCw, AlertTriangle, Bell, CheckCircle, XCircle, Clock, ExternalLink, ChevronDown, Settings, Plus } from "lucide-react"
import { format, formatDistanceToNow } from "date-fns"
import { useActiveAlerts, useAlertRules, useMaintenanceWindows, useAlertSummary, useZabbixProblems, useAcknowledgeAlert, useResolveAlert, useAcknowledgeZabbixProblem } from "@/hooks/useQueries"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge, BadgeWithDot } from "@/components/ui/badge"
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuLabel } from "@/components/ui/dropdown-menu"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog"
import { Textarea } from "@/components/ui/textarea"
import { cn, getSeverityColor, getSeverityIcon } from "@/lib/utils"
import { toast } from "react-hot-toast"

const SEVERITY_COLORS = {
  info: "text-blue-500",
  warning: "text-yellow-500",
  critical: "text-red-500",
  disaster: "text-red-700",
}

const SEVERITY_BADGE = {
  info: "info",
  warning: "warning",
  critical: "destructive",
  disaster: "destructive",
}

export function AlertsPage() {
  const [statusFilter, setStatusFilter] = useState("")
  const [severityFilter, setSeverityFilter] = useState("")
  const [deviceFilter, setDeviceFilter] = useState("")
  const [selectedAlert, setSelectedAlert] = useState<any>(null)
  const [ackMessage, setAckMessage] = useState("")

  const { data: alertsData, isLoading, refetch } = useActiveAlerts({
    status: statusFilter || undefined,
    severity: severityFilter || undefined,
    limit: 100,
  })
  const { data: rulesData } = useAlertRules({ enabled: true })
  const { data: maintenanceData } = useMaintenanceWindows({ status: "active" })
  const { data: summary } = useAlertSummary()
  const { data: zabbixProblems } = useZabbixProblems({ limit: 50 })

  const ackMutation = useAcknowledgeAlert({
    onSuccess: () => { toast.success("Alerta reconhecido"); refetch(); setSelectedAlert(null) },
    onError: (e) => toast.error(e.message),
  })
  const resolveMutation = useResolveAlert({
    onSuccess: () => { toast.success("Alerta resolvido"); refetch(); setSelectedAlert(null) },
    onError: (e) => toast.error(e.message),
  })
  const zabbixAckMutation = useAcknowledgeZabbixProblem({
    onSuccess: () => { toast.success("Alerta Zabbix reconhecido"); refetch() },
    onError: (e) => toast.error(e.message),
  })

  const handleAcknowledge = (alert: any) => {
    setSelectedAlert(alert)
    setAckMessage("")
  }

  const handleResolve = (id: string) => {
    if (confirm("Resolver este alerta?")) resolveMutation.mutate(id)
  }

  const handleZabbixAck = (eventId: string) => {
    zabbixAckMutation.mutate({ eventId, message: "Reconhecido via NetAdmin" })
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Central de Alertas</h1>
          <p className="text-muted-foreground">Monitore e gerencie alertas de toda a infraestrutura</p>
        </div>
        <Button variant="outline" onClick={() => refetch()} disabled={isLoading}>
          <RefreshCw className={cn("h-4 w-4 mr-2", isLoading && "animate-spin")} />
          Atualizar
        </Button>
      </div>

      {/* Summary Cards */}
      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Ativos</CardTitle>
            <AlertTriangle className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{summary?.total || 0}</div>
            <p className="text-xs text-muted-foreground">{summary?.recent_24h || 0} nas últimas 24h</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Críticos</CardTitle>
            <XCircle className="h-4 w-4 text-red-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-red-500">{summary?.by_severity?.critical || 0}</div>
            <p className="text-xs text-muted-foreground">Requerem atenção imediata</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Avisos</CardTitle>
            <Clock className="h-4 w-4 text-yellow-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-yellow-500">{summary?.by_severity?.warning || 0}</div>
            <p className="text-xs text-muted-foreground">Monitorar evolução</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Manutenções Ativas</CardTitle>
            <Settings className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{maintenanceData?.length || 0}</div>
            <p className="text-xs text-muted-foreground">Alertas suprimidos</p>
          </CardContent>
        </Card>
      </div>

      {/* Tabs */}
      <Tabs defaultValue="active" className="space-y-4">
        <TabsList>
          <TabsTrigger value="active">Alertas Ativos ({(alertsData?.length || 0)})</TabsTrigger>
          <TabsTrigger value="zabbix">Zabbix ({(zabbixProblems?.length || 0)})</TabsTrigger>
          <TabsTrigger value="rules">Regras ({(rulesData?.length || 0)})</TabsTrigger>
        </TabsList>

        {/* Active Alerts Tab */}
        <TabsContent value="active">
          <Card>
            <CardContent className="pt-0">
              <div className="flex flex-col sm:flex-row gap-4 p-4 border-b">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input placeholder="Filtrar por mensagem, dispositivo..." className="pl-10" />
                </div>
                <Select value={statusFilter} onValueChange={setStatusFilter}>
                  <SelectTrigger className="w-[160px]"><SelectValue placeholder="Status" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="">Todos</SelectItem>
                    <SelectItem value="firing">Ativo</SelectItem>
                    <SelectItem value="acknowledged">Reconhecido</SelectItem>
                    <SelectItem value="resolved">Resolvido</SelectItem>
                  </SelectContent>
                </Select>
                <Select value={severityFilter} onValueChange={setSeverityFilter}>
                  <SelectTrigger className="w-[160px]"><SelectValue placeholder="Severidade" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="">Todas</SelectItem>
                    <SelectItem value="disaster">Desastre</SelectItem>
                    <SelectItem value="critical">Crítico</SelectItem>
                    <SelectItem value="warning">Aviso</SelectItem>
                    <SelectItem value="info">Info</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Severidade</TableHead>
                    <TableHead>Mensagem</TableHead>
                    <TableHead>Dispositivo</TableHead>
                    <TableHead>Valor</TableHead>
                    <TableHead>Início</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isLoading ? (
                    <TableRow><TableCell colSpan={7} className="text-center py-8"><RefreshCw className="h-8 w-8 animate-spin mx-auto text-muted-foreground" /></TableCell></TableRow>
                  ) : alertsData?.length === 0 ? (
                    <TableRow><TableCell colSpan={7} className="text-center py-8 text-muted-foreground">Nenhum alerta ativo</TableCell></TableRow>
                  ) : (
                    alertsData?.map((alert) => (
                      <TableRow key={alert.id}>
                        <TableCell>
                          <Badge variant={SEVERITY_BADGE[alert.severity] as any} className="gap-1">
                            {getSeverityIcon(alert.severity)} {alert.severity.toUpperCase()}
                          </Badge>
                        </TableCell>
                        <TableCell className="max-w-md">{alert.message}</TableCell>
                        <TableCell>{alert.device_id.slice(0, 8)}...</TableCell>
                        <TableCell>{alert.value !== null ? alert.value.toFixed(2) : "—"}</TableCell>
                        <TableCell>{formatDistanceToNow(new Date(alert.started_at), { addSuffix: true })}</TableCell>
                        <TableCell>
                          <Badge variant={
                            alert.status === "firing" ? "destructive" :
                            alert.status === "acknowledged" ? "warning" : "success"
                          }>{alert.status}</Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon" className="h-8 w-8"><ChevronDown className="h-4 w-4" /></Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuLabel>Alerta: {alert.message.slice(0, 30)}...</DropdownMenuLabel>
                              <DropdownMenuSeparator />
                              {alert.status === "firing" && (
                                <>
                                  <DropdownMenuItem onClick={() => handleAcknowledge(alert)}><CheckCircle className="h-4 w-4 mr-2" /> Reconhecer</DropdownMenuItem>
                                  <DropdownMenuItem onClick={() => handleResolve(alert.id)} className="text-destructive focus:text-destructive"><XCircle className="h-4 w-4 mr-2" /> Resolver</DropdownMenuItem>
                                  <DropdownMenuSeparator />
                                </>
                              )}
                              <DropdownMenuItem><ExternalLink className="h-4 w-4 mr-2" /> Ver no Zabbix</DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Zabbix Tab */}
        <TabsContent value="zabbix">
          <Card>
            <CardContent className="pt-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Severidade</TableHead>
                    <TableHead>Nome</TableHead>
                    <TableHead>Host</TableHead>
                    <TableHead>Idade</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {zabbixProblems?.length === 0 ? (
                    <TableRow><TableCell colSpan={6} className="text-center py-8 text-muted-foreground">Nenhum problema no Zabbix</TableCell></TableRow>
                  ) : (
                    zabbixProblems?.map((p) => (
                      <TableRow key={p.eventid}>
                        <TableCell>
                          <Badge variant={
                            p.severity >= 5 ? "destructive" : p.severity >= 4 ? "destructive" : p.severity >= 3 ? "warning" : "info"
                          }>{["Info", "Aviso", "Médio", "Alto", "Crítico", "Desastre"][p.severity] || p.severity}</Badge>
                        </TableCell>
                        <TableCell className="max-w-md">{p.name}</TableCell>
                        <TableCell>{p.host}</TableCell>
                        <TableCell>{p.age}</TableCell>
                        <TableCell><Badge variant={p.acknowledged ? "warning" : "destructive"}>{p.acknowledged ? "Reconhecido" : "Ativo"}</Badge></TableCell>
                        <TableCell className="text-right">
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="h-8 w-8"><ChevronDown className="h-4 w-4" /></Button></DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuLabel>Evento Zabbix</DropdownMenuLabel>
                              <DropdownMenuSeparator />
                              {!p.acknowledged && <DropdownMenuItem onClick={() => handleZabbixAck(p.eventid)}><CheckCircle className="h-4 w-4 mr-2" /> Reconhecer</DropdownMenuItem>}
                              <DropdownMenuItem><ExternalLink className="h-4 w-4 mr-2" /> Abrir no Zabbix</DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Rules Tab */}
        <TabsContent value="rules">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>Regras de Alerta</CardTitle>
              <Button variant="outline" size="sm"><Plus className="h-4 w-4 mr-2" /> Nova Regra</Button>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Nome</TableHead>
                    <TableHead>Métrica</TableHead>
                    <TableHead>Condição</TableHead>
                    <TableHead>Severidade</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rulesData?.map((rule) => (
                    <TableRow key={rule.id}>
                      <TableCell className="font-medium">{rule.name}</TableCell>
                      <TableCell>{rule.metric_name}</TableCell>
                      <TableCell>{rule.operator} {rule.threshold_value}</TableCell>
                      <TableCell><Badge variant={SEVERITY_BADGE[rule.severity] as any}>{rule.severity}</Badge></TableCell>
                      <TableCell><Badge variant={rule.enabled ? "success" : "secondary"}>{rule.enabled ? "Ativa" : "Inativa"}</Badge></TableCell>
                      <TableCell className="text-right">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="h-8 w-8"><ChevronDown className="h-4 w-4" /></Button></DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem>Editar</DropdownMenuItem>
                            <DropdownMenuItem>Duplicar</DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem className="text-destructive">Excluir</DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Acknowledge Dialog */}
      <Dialog open={!!selectedAlert} onOpenChange={open => !open && setSelectedAlert(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reconhecer Alerta</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">{selectedAlert?.message}</p>
            <Textarea placeholder="Mensagem de reconhecimento (opcional)" value={ackMessage} onChange={(e) => setAckMessage(e.target.value)} rows={3} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSelectedAlert(null)}>Cancelar</Button>
            <Button onClick={() => { ackMutation.mutate({ id: selectedAlert.id, acknowledgedBy: "admin" }); setSelectedAlert(null) }} disabled={ackMutation.isPending}>
              {ackMutation.isPending ? "Reconhecendo..." : "Reconhecer"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
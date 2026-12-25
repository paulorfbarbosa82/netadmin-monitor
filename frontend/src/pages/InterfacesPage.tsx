"use client"

import * as React from "react"
import { useState } from "react"
import { Search, Filter, RefreshCw, Wifi, Settings, Eye, Edit, Trash2, ChevronDown, Download, Plus, Activity } from "lucide-react"
import { useDevices, useInterfaces, useCreateInterface, useUpdateInterface, useDeleteInterface, useSyncInterface, useBulkSyncInterfaces, useToggleInterfaceMonitor } from "@/hooks/useQueries"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuLabel } from "@/components/ui/dropdown-menu"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog"
import { Form, FormField, FormItem, FormLabel, FormControl, FormMessage } from "@/components/ui/form"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import { cn } from "@/lib/utils"
import { toast } from "react-hot-toast"
import type { Device } from "@/types/api"

const interfaceSchema = z.object({
  device_id: z.string().uuid("Dispositivo inválido"),
  name: z.string().min(1, "Nome é obrigatório"),
  type: z.enum(["ethernet", "sfp", "sfp+", "qsfp", "qsfp+", "qsfp28", "wireless", "virtual", "loopback", "vlan", "bridge", "ppp", "pppoe", "gre", "vxlan", "ipip", "eoip", "lag", "bond", "other"]),
  enabled: z.boolean().default(true),
  mtu: z.number().default(1500),
  description: z.string().optional(),
  vrf: z.string().optional(),
  vlan_id: z.number().optional(),
})

type InterfaceFormData = z.infer<typeof interfaceSchema>

const TYPE_LABELS: Record<string, string> = {
  ethernet: "Ethernet",
  sfp: "SFP",
  "sfp+": "SFP+",
  qsfp: "QSFP",
  "qsfp+": "QSFP+",
  qsfp28: "QSFP28",
  wireless: "Wireless",
  virtual: "Virtual",
  loopback: "Loopback",
  vlan: "VLAN",
  bridge: "Bridge",
  ppp: "PPP",
  pppoe: "PPPoE",
  gre: "GRE",
  vxlan: "VXLAN",
  ipip: "IPIP",
  eoip: "EOIP",
  lag: "LAG",
  bond: "Bond",
  other: "Outro",
}

export function InterfacesPage() {
  const [search, setSearch] = useState("")
  const [typeFilter, setTypeFilter] = useState("all")
  const [enabledFilter, setEnabledFilter] = useState("all")
  const [deviceFilter, setDeviceFilter] = useState("all")
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false)
  const [editingInterface, setEditingInterface] = useState<any>(null)

  const { data: devicesData } = useDevices({ page_size: 200 })
  const devices = devicesData?.items || []
  const deviceNames = new Map(devices.map(d => [d.id, d.name]))
  const bulkSyncDeviceId = (deviceFilter !== "all" ? deviceFilter : undefined) || devices.find(d => d.platform === "routeros")?.id

  const { data: interfacesData, isLoading, refetch } = useInterfaces({
    search: search || undefined,
    type: typeFilter === "all" ? undefined : typeFilter,
    enabled: enabledFilter === "all" ? undefined : enabledFilter === "true",
    device_id: deviceFilter === "all" ? undefined : deviceFilter,
    limit: 200,
  })

  const createMutation = useCreateInterface({
    onSuccess: () => {
      toast.success("Interface criada")
      setIsCreateDialogOpen(false)
      refetch()
    },
    onError: (e) => toast.error(e.message),
  })

  const updateMutation = useUpdateInterface({
    onSuccess: () => {
      toast.success("Interface atualizada")
      setEditingInterface(null)
      refetch()
    },
    onError: (e) => toast.error(e.message),
  })

  const deleteMutation = useDeleteInterface({
    onSuccess: () => {
      toast.success("Interface removida")
      refetch()
    },
    onError: (e) => toast.error(e.message),
  })

  const syncMutation = useSyncInterface({
    onSuccess: (res: any) => {
      if (res?.status === "error") toast.error(res.error || "Falha ao sincronizar interface")
      else { toast.success("Interface sincronizada"); refetch() }
    },
    onError: (e) => toast.error(e.message),
  })

  const bulkSyncMutation = useBulkSyncInterfaces({
    onSuccess: (res: any) => {
      if (res?.status === "error") toast.error(res.error || "Falha ao sincronizar interfaces")
      else { toast.success(`Interfaces sincronizadas (${res?.count ?? 0})`); refetch() }
    },
    onError: (e) => toast.error(e.message),
  })

  const monitorMutation = useToggleInterfaceMonitor({
    onSuccess: (res) => {
      if (res.status === "error") {
        toast.error(res.error || "Falha ao coletar métricas da interface")
      } else if (!res.monitored) {
        toast.success("Monitoramento desativado")
      } else {
        const bits = res.metrics?.interface_traffic_in
        toast.success(bits !== undefined
          ? `Interface monitorada · entrada ${bits} Mbps`
          : "Interface monitorada")
      }
      refetch()
    },
    onError: (e) => toast.error(e.message),
  })

  const handleCreateSubmit = (data: InterfaceFormData) => createMutation.mutate(data)
  const handleUpdateSubmit = (data: InterfaceFormData) => editingInterface && updateMutation.mutate({ id: editingInterface.id, data })
  const handleDelete = (id: string) => { if (confirm("Excluir interface?")) deleteMutation.mutate(id) }
  const handleEdit = (iface: any) => setEditingInterface(iface)

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Interfaces</h1>
          <p className="text-muted-foreground">Gerencie interfaces de rede dos dispositivos</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={() => refetch()} disabled={isLoading}>
            <RefreshCw className={cn("h-4 w-4 mr-2", isLoading && "animate-spin")} />
            Atualizar
          </Button>
          <Dialog open={isCreateDialogOpen} onOpenChange={setIsCreateDialogOpen}>
            <DialogTrigger asChild>
              <Button onClick={() => setIsCreateDialogOpen(true)}>
                <Plus className="h-4 w-4 mr-2" />
                Nova Interface
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-lg">
              <InterfaceForm onSubmit={handleCreateSubmit} title="Nova Interface" devices={devices} onCancel={() => setIsCreateDialogOpen(false)} />
            </DialogContent>
          </Dialog>
        </div>
      </div>

      <Card>
        <CardContent className="pt-6">
          <div className="flex flex-col sm:flex-row gap-4">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input placeholder="Buscar por nome, MAC, descrição..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-10" />
            </div>
            <Select value={typeFilter} onValueChange={setTypeFilter}>
              <SelectTrigger className="w-[160px]"><SelectValue placeholder="Tipo" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos</SelectItem>
                <SelectItem value="ethernet">Ethernet</SelectItem>
                <SelectItem value="sfp">SFP</SelectItem>
                <SelectItem value="sfp+">SFP+</SelectItem>
                <SelectItem value="vlan">VLAN</SelectItem>
                <SelectItem value="bridge">Bridge</SelectItem>
                <SelectItem value="wireless">Wireless</SelectItem>
                <SelectItem value="lag">LAG</SelectItem>
                <SelectItem value="pppoe">PPPoE</SelectItem>
              </SelectContent>
            </Select>
            <Select value={enabledFilter} onValueChange={setEnabledFilter}>
              <SelectTrigger className="w-[140px]"><SelectValue placeholder="Status" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos</SelectItem>
                <SelectItem value="true">Habilitada</SelectItem>
                <SelectItem value="false">Desabilitada</SelectItem>
              </SelectContent>
            </Select>
            <Select value={deviceFilter} onValueChange={setDeviceFilter}>
              <SelectTrigger className="w-[200px]"><SelectValue placeholder="Dispositivo" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos</SelectItem>
                {devices.map(d => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle>Interfaces ({interfacesData?.length || 0})</CardTitle>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => bulkSyncDeviceId && bulkSyncMutation.mutate(bulkSyncDeviceId)} disabled={bulkSyncMutation.isPending || !bulkSyncDeviceId}>
                <RefreshCw className={cn("h-4 w-4 mr-2", bulkSyncMutation.isPending && "animate-spin")} />
                Sync em Lote
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="flex justify-center py-12"><RefreshCw className="h-8 w-8 animate-spin text-muted-foreground" /></div>
          ) : interfacesData?.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <Wifi className="h-12 w-12 text-muted-foreground mb-4" />
              <h3 className="text-lg font-medium">Nenhuma interface encontrada</h3>
              <p className="text-muted-foreground">
                {devices.length
                  ? "Não foi possível consultar as interfaces via SNMP dos equipamentos cadastrados."
                  : "Cadastre um equipamento ou crie uma interface manualmente."}
              </p>
              <div className="mt-4 flex gap-2">
                {bulkSyncDeviceId && (
                  <Button variant="outline" onClick={() => bulkSyncMutation.mutate(bulkSyncDeviceId)} disabled={bulkSyncMutation.isPending}>
                    <RefreshCw className={cn("h-4 w-4 mr-2", bulkSyncMutation.isPending && "animate-spin")} /> Tentar Sincronizar (SNMP)
                  </Button>
                )}
                <Button onClick={() => setIsCreateDialogOpen(true)}><Plus className="h-4 w-4 mr-2" /> Criar Manual</Button>
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Interface</TableHead>
                    <TableHead>Dispositivo</TableHead>
                    <TableHead>Tipo</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>MAC Address</TableHead>
                    <TableHead>MTU</TableHead>
                    <TableHead>VLAN</TableHead>
                    <TableHead>Descrição</TableHead>
                    <TableHead className="text-right">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {interfacesData?.map((iface) => (
                    <TableRow key={iface.id}>
                      <TableCell className="font-medium font-mono text-sm">
                        {iface.name}
                        {iface.monitored && (
                          <Badge variant="success" className="ml-2 font-sans text-[10px]">
                            <Activity className="h-3 w-3 mr-1" /> Monitorada
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell>{deviceNames.get(iface.device_id) || iface.device_id}</TableCell>
                      <TableCell><Badge variant="secondary">{TYPE_LABELS[iface.type] || iface.type}</Badge></TableCell>
                      <TableCell><Badge variant={iface.enabled ? "success" : "secondary"}>{iface.enabled ? "Up" : "Down"}</Badge></TableCell>
                      <TableCell className="font-mono text-sm">{iface.mac_address || "—"}</TableCell>
                      <TableCell>{iface.mtu}</TableCell>
                      <TableCell>{iface.vlan_id || "—"}</TableCell>
                      <TableCell className="max-w-xs truncate">{iface.description || "—"}</TableCell>
                      <TableCell className="text-right">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-8 w-8"><ChevronDown className="h-4 w-4" /></Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuLabel>Interface: {iface.name}</DropdownMenuLabel>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem onClick={() => handleEdit(iface)}><Eye className="h-4 w-4 mr-2" /> Editar</DropdownMenuItem>
                            <DropdownMenuItem onClick={() => syncMutation.mutate(iface.id)} disabled={syncMutation.isPending}><RefreshCw className="h-4 w-4 mr-2" /> Sincronizar</DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => monitorMutation.mutate({ id: iface.id })}
                              disabled={monitorMutation.isPending}
                            >
                              <Activity className="h-4 w-4 mr-2" />
                              {iface.monitored ? "Parar monitoramento" : "Monitorar"}
                            </DropdownMenuItem>
                            {iface.monitored && (
                              <DropdownMenuItem
                                onClick={() => monitorMutation.mutate({ id: iface.id, monitored: true })}
                                disabled={monitorMutation.isPending}
                              >
                                <RefreshCw className="h-4 w-4 mr-2" /> Coletar agora
                              </DropdownMenuItem>
                            )}
                            <DropdownMenuSeparator />
                            <DropdownMenuItem onClick={() => handleDelete(iface.id)} className="text-destructive focus:text-destructive"><Trash2 className="h-4 w-4 mr-2" /> Excluir</DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={!!editingInterface} onOpenChange={open => !open && setEditingInterface(null)}>
        <DialogContent className="max-w-lg">
          <InterfaceForm onSubmit={handleUpdateSubmit} title="Editar Interface" defaultValues={editingInterface} devices={devices} onCancel={() => setEditingInterface(null)} />
        </DialogContent>
      </Dialog>
    </div>
  )
}

function InterfaceForm({ onSubmit, title, defaultValues, devices, onCancel }: { onSubmit: (data: InterfaceFormData) => void; title: string; defaultValues?: InterfaceFormData; devices: Device[]; onCancel: () => void }) {
  const form = useForm<InterfaceFormData>({
    resolver: zodResolver(interfaceSchema),
    defaultValues: defaultValues || { name: "", device_id: "", type: "ethernet", enabled: true, mtu: 1500 },
  })

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
        <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField control={form.control} name="device_id" render={({ field }) => (
            <FormItem><FormLabel>Dispositivo</FormLabel>
            <Select onValueChange={field.onChange} value={field.value}><FormControl><SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger></FormControl>
            <SelectContent>{devices.map(d => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}</SelectContent>
            </Select>
            <FormMessage /></FormItem>
          )} />
          <FormField control={form.control} name="name" render={({ field }) => (
            <FormItem><FormLabel>Nome</FormLabel><FormControl><Input placeholder="ex: ether1, sfp1, vlan100" {...field} /></FormControl><FormMessage /></FormItem>
          )} />
          <FormField control={form.control} name="type" render={({ field }) => (
            <FormItem><FormLabel>Tipo</FormLabel>
            <Select onValueChange={field.onChange} defaultValue={field.value}><FormControl><SelectTrigger><SelectValue placeholder="Tipo" /></SelectTrigger></FormControl>
            <SelectContent>
              <SelectItem value="ethernet">Ethernet</SelectItem>
              <SelectItem value="sfp">SFP</SelectItem>
              <SelectItem value="sfp+">SFP+</SelectItem>
              <SelectItem value="qsfp">QSFP</SelectItem>
              <SelectItem value="vlan">VLAN</SelectItem>
              <SelectItem value="bridge">Bridge</SelectItem>
              <SelectItem value="wireless">Wireless</SelectItem>
              <SelectItem value="lag">LAG</SelectItem>
              <SelectItem value="pppoe">PPPoE</SelectItem>
              <SelectItem value="loopback">Loopback</SelectItem>
              <SelectItem value="other">Outro</SelectItem>
            </SelectContent></Select>
            <FormMessage /></FormItem>
          )} />
          <FormField control={form.control} name="enabled" render={({ field }) => (
            <FormItem><FormLabel>Status</FormLabel>
            <Select onValueChange={v => field.onChange(v === "true")} defaultValue={field.value ? "true" : "false"}><FormControl><SelectTrigger><SelectValue placeholder="Status" /></SelectTrigger></FormControl>
            <SelectContent><SelectItem value="true">Habilitada</SelectItem><SelectItem value="false">Desabilitada</SelectItem></SelectContent></Select>
            <FormMessage /></FormItem>
          )} />
          <FormField control={form.control} name="mtu" render={({ field }) => (
            <FormItem><FormLabel>MTU</FormLabel><FormControl><Input type="number" {...field} /></FormControl><FormMessage /></FormItem>
          )} />
          <FormField control={form.control} name="vlan_id" render={({ field }) => (
            <FormItem><FormLabel>VLAN ID</FormLabel><FormControl><Input type="number" placeholder="Opcional" {...field} /></FormControl><FormMessage /></FormItem>
          )} />
          <FormField control={form.control} name="description" render={({ field }) => (
            <FormItem><FormLabel>Descrição</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>
          )} />
          <FormField control={form.control} name="vrf" render={({ field }) => (
            <FormItem><FormLabel>VRF</FormLabel><FormControl><Input placeholder="Opcional" {...field} /></FormControl><FormMessage /></FormItem>
          )} />
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onCancel}>Cancelar</Button>
          <Button type="submit" disabled={form.formState.isSubmitting}>{form.formState.isSubmitting ? "Salvando..." : defaultValues ? "Atualizar" : "Criar"}</Button>
        </DialogFooter>
      </form>
    </Form>
  )
}
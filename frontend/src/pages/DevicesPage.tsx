"use client"

import * as React from "react"
import { useState } from "react"
import { useNavigate } from "react-router-dom"
import {
  Plus,
  Search,
  Filter,
  RefreshCw,
  Download,
  Upload,
  Settings,
  Eye,
  Edit,
  Trash2,
  Wifi,
  Server,
  AlertTriangle,
  Network,
  ChevronDown,
  ExternalLink,
} from "lucide-react"
import { format } from "date-fns"
import { useDevices, useCreateDevice, useUpdateDevice, useDeleteDevice, useSyncDevice, useSites, useDeviceTypes } from "@/hooks/useQueries"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge, BadgeWithDot } from "@/components/ui/badge"
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuLabel } from "@/components/ui/dropdown-menu"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog"
import { Form, FormField, FormItem, FormLabel, FormControl, FormMessage } from "@/components/ui/form"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import { cn, getStatusColor } from "@/lib/utils"
import { toast } from "react-hot-toast"
import { SitesManager, DeviceTypesManager } from "@/components/CatalogManager"
import { DeviceAccessDialog } from "@/components/devices/DeviceAccessDialog"

const requiredPort = (fallback: number) => z.preprocess(
  v => (v === "" || v === null || v === undefined ? fallback : Number(v)),
  z.number().int().min(1).max(65535),
)
const optionalPort = z.preprocess(
  v => (v === "" || v === null || v === undefined ? undefined : Number(v)),
  z.number().int().min(1).max(65535).optional(),
)

const deviceSchema = z.object({
  name: z.string().min(1, "Nome é obrigatório"),
  site_id: z.string().uuid("Selecione um site"),
  device_type_id: z.string().uuid("Selecione um modelo"),
  role: z.enum(["router", "switch", "firewall", "olt", "access_point", "server", "load_balancer", "controller", "other"]),
  status: z.enum(["active", "maintenance", "decommissioned", "staging", "offline"]),
  management_ip: z.string().optional(),
  management_port: requiredPort(22),
  management_protocol: z.string().default("ssh"),
  platform: z.string().optional(),
  serial_number: z.string().optional(),
  asset_tag: z.string().optional(),
  access_profile: z.enum(["auto", "switch", "mikrotik", "windows", "linux", "other"]).default("auto"),
  access_username: z.string().optional(),
  ssh_port: requiredPort(22),
  web_scheme: z.enum(["http", "https"]).default("https"),
  web_port: optionalPort,
  web_url: z.string().optional(),
  winbox_port: requiredPort(8291),
  rdp_port: requiredPort(3389),
})

type DeviceFormData = z.infer<typeof deviceSchema>

export function DevicesPage() {
  const navigate = useNavigate()
  const { data: allSites = [] } = useSites()
  const siteNames = Object.fromEntries(allSites.map(x => [x.id, x.name])) as Record<string, string>
  const [search, setSearch] = useState("")
  const [statusFilter, setStatusFilter] = useState("")
  const [roleFilter, setRoleFilter] = useState("")
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false)
  const [editingDevice, setEditingDevice] = useState<any>(null)
  const [accessDeviceId, setAccessDeviceId] = useState<string | null>(null)

  const { data: devicesData, isLoading, refetch } = useDevices({
    search: search || undefined,
    status: statusFilter || undefined,
    role: roleFilter || undefined,
    page_size: 50,
  })

  const createMutation = useCreateDevice({
    onSuccess: () => {
      toast.success("Dispositivo criado com sucesso")
      setIsCreateDialogOpen(false)
      refetch()
    },
    onError: (error) => toast.error(error.message),
  })

  const updateMutation = useUpdateDevice({
    onSuccess: () => {
      toast.success("Dispositivo atualizado")
      setEditingDevice(null)
      refetch()
    },
    onError: (error) => toast.error(error.message),
  })

  const deleteMutation = useDeleteDevice({
    onSuccess: () => {
      toast.success("Dispositivo removido")
      refetch()
    },
    onError: (error) => toast.error(error.message),
  })

  const syncMutation = useSyncDevice()

  const handleCreateSubmit = (data: DeviceFormData) => {
    createMutation.mutate(data)
  }

  const handleUpdateSubmit = (data: DeviceFormData) => {
    if (editingDevice) {
      updateMutation.mutate({ id: editingDevice.id, data })
    }
  }

  const handleDelete = (id: string) => {
    if (confirm("Tem certeza que deseja excluir este dispositivo?")) {
      deleteMutation.mutate(id)
    }
  }

  const handleSync = (id: string) => {
    syncMutation.mutate(id)
  }

  const handleEdit = (device: any) => {
    setEditingDevice(device)
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Dispositivos</h1>
          <p className="text-muted-foreground">Gerencie equipamentos de rede da infraestrutura</p>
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
                Novo Dispositivo
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-2xl">
              <DeviceForm onSubmit={handleCreateSubmit} title="Novo Dispositivo" onCancel={() => setIsCreateDialogOpen(false)} />
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="pt-6">
          <div className="flex flex-col sm:flex-row gap-4">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Buscar por nome, IP, serial..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-10"
              />
            </div>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-[180px]">
                <SelectValue placeholder="Todos os status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="">Todos</SelectItem>
                <SelectItem value="active">Ativo</SelectItem>
                <SelectItem value="offline">Offline</SelectItem>
                <SelectItem value="maintenance">Manutenção</SelectItem>
                <SelectItem value="staging">Staging</SelectItem>
                <SelectItem value="decommissioned">Descomissionado</SelectItem>
              </SelectContent>
            </Select>
            <Select value={roleFilter} onValueChange={setRoleFilter}>
              <SelectTrigger className="w-[180px]">
                <SelectValue placeholder="Todas as funções" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="">Todas</SelectItem>
                <SelectItem value="router">Roteador</SelectItem>
                <SelectItem value="switch">Switch</SelectItem>
                <SelectItem value="firewall">Firewall</SelectItem>
                <SelectItem value="olt">OLT</SelectItem>
                <SelectItem value="access_point">Access Point</SelectItem>
                <SelectItem value="server">Servidor</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Devices Table */}
      <Card>
        <CardHeader>
          <CardTitle>Lista de Dispositivos ({devicesData?.total || 0})</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="flex justify-center py-12">
              <RefreshCw className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : devicesData?.items.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <Server className="h-12 w-12 text-muted-foreground mb-4" />
              <h3 className="text-lg font-medium">Nenhum dispositivo encontrado</h3>
              <p className="text-muted-foreground">Cadastre seu primeiro equipamento de rede</p>
              <Button className="mt-4" onClick={() => setIsCreateDialogOpen(true)}>
                <Plus className="h-4 w-4 mr-2" />
                Adicionar Dispositivo
              </Button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Dispositivo</TableHead>
                    <TableHead>Site</TableHead>
                    <TableHead>Função</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>IP Gerência</TableHead>
                    <TableHead>Plataforma</TableHead>
                    <TableHead>Último Sync</TableHead>
                    <TableHead className="text-right">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {devicesData?.items.map((device) => (
                    <TableRow key={device.id}>
                      <TableCell className="font-medium">{device.name}</TableCell>
                      <TableCell>{siteNames[device.site_id] ?? "—"}</TableCell>
                      <TableCell>
                        <Badge variant="secondary" className="capitalize">{device.role}</Badge>
                      </TableCell>
                      <TableCell>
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
                      </TableCell>
                      <TableCell>{device.management_ip || "—"}</TableCell>
                      <TableCell>{device.platform || "—"}</TableCell>
                      <TableCell>{device.last_sync ? format(new Date(device.last_sync), "dd/MM HH:mm") : "Nunca"}</TableCell>
                      <TableCell className="text-right">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-8 w-8">
                              <ChevronDown className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuLabel>Dispositivo: {device.name}</DropdownMenuLabel>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem onClick={() => navigate(`/devices/${device.id}`)}>
                              <Eye className="h-4 w-4 mr-2" /> Visualizar
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => setAccessDeviceId(device.id)}>
                              <ExternalLink className="h-4 w-4 mr-2" /> Acessar equipamento
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => handleEdit(device)}>
                              <Edit className="h-4 w-4 mr-2" /> Editar
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => handleSync(device.id)} disabled={syncMutation.isPending}>
                              <RefreshCw className="h-4 w-4 mr-2" /> Sincronizar
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem onClick={() => handleDelete(device.id)} className="text-destructive focus:text-destructive">
                              <Trash2 className="h-4 w-4 mr-2" /> Excluir
                            </DropdownMenuItem>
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

      {/* Edit Dialog */}
      <Dialog open={!!editingDevice} onOpenChange={(open) => !open && setEditingDevice(null)}>
        <DialogContent className="max-w-2xl">
          <DeviceForm
            onSubmit={handleUpdateSubmit}
            title="Editar Dispositivo"
            defaultValues={editingDevice}
            onCancel={() => setEditingDevice(null)}
          />
        </DialogContent>
      </Dialog>

      <DeviceAccessDialog deviceId={accessDeviceId} onClose={() => setAccessDeviceId(null)} />
    </div>
  )
}

function DeviceForm({ onSubmit, title, defaultValues, onCancel }: { onSubmit: (data: DeviceFormData) => void; title: string; defaultValues?: DeviceFormData; onCancel: () => void }) {
  const { data: sites = [] } = useSites()
  const { data: deviceTypes = [] } = useDeviceTypes()
  const form = useForm<DeviceFormData>({
    resolver: zodResolver(deviceSchema),
    defaultValues: defaultValues || {
      name: "",
      site_id: "",
      device_type_id: "",
      role: "router",
      status: "active",
      management_port: 22,
      management_protocol: "ssh",
      access_profile: "auto",
      ssh_port: 22,
      web_scheme: "https",
      winbox_port: 8291,
      rdp_port: 3389,
    },
  })

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            control={form.control}
            name="name"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Nome</FormLabel>
                <FormControl>
                  <Input placeholder="ex: router-pop-sp-01" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="site_id"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Site</FormLabel>
                <div className="flex gap-2">
                  <Select onValueChange={field.onChange} value={field.value}>
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder={sites.length ? "Selecione o site" : "Nenhum site — clique em ⚙"} />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {sites.map(site => (
                        <SelectItem key={site.id} value={site.id}>{site.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <SitesManager onCreated={(id) => form.setValue("site_id", id, { shouldValidate: true })} />
                </div>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="device_type_id"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Modelo</FormLabel>
                <div className="flex gap-2">
                  <Select onValueChange={field.onChange} value={field.value}>
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder={deviceTypes.length ? "Selecione o modelo" : "Nenhum modelo — clique em ⚙"} />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {deviceTypes.map(dt => (
                        <SelectItem key={dt.id} value={dt.id}>{dt.manufacturer} {dt.model}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <DeviceTypesManager onCreated={(id) => form.setValue("device_type_id", id, { shouldValidate: true })} />
                </div>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="role"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Função</FormLabel>
                <Select onValueChange={field.onChange} defaultValue={field.value}>
                  <FormControl>
                    <SelectTrigger>
                      <SelectValue placeholder="Selecione a função" />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    <SelectItem value="router">Roteador</SelectItem>
                    <SelectItem value="switch">Switch</SelectItem>
                    <SelectItem value="firewall">Firewall</SelectItem>
                    <SelectItem value="olt">OLT</SelectItem>
                    <SelectItem value="access_point">Access Point</SelectItem>
                    <SelectItem value="server">Servidor</SelectItem>
                    <SelectItem value="load_balancer">Load Balancer</SelectItem>
                    <SelectItem value="controller">Controlador</SelectItem>
                    <SelectItem value="other">Outro</SelectItem>
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="status"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Status</FormLabel>
                <Select onValueChange={field.onChange} defaultValue={field.value}>
                  <FormControl>
                    <SelectTrigger>
                      <SelectValue placeholder="Selecione o status" />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    <SelectItem value="active">Ativo</SelectItem>
                    <SelectItem value="maintenance">Manutenção</SelectItem>
                    <SelectItem value="decommissioned">Descomissionado</SelectItem>
                    <SelectItem value="staging">Staging</SelectItem>
                    <SelectItem value="offline">Offline</SelectItem>
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="management_ip"
            render={({ field }) => (
              <FormItem>
                <FormLabel>IP de Gerência</FormLabel>
                <FormControl>
                  <Input placeholder="10.0.0.1" type="text" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="management_port"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Porta de Gerência</FormLabel>
                <FormControl>
                  <Input type="number" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="platform"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Plataforma</FormLabel>
                <FormControl>
                  <Input placeholder="routeros, ios, nxos, linux..." {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="serial_number"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Número de Série</FormLabel>
                <FormControl>
                  <Input {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="asset_tag"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Tag de Ativo</FormLabel>
                <FormControl>
                  <Input {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <div className="sm:col-span-2 border-t pt-4">
            <p className="text-sm font-medium">Acesso ao equipamento</p>
            <p className="text-xs text-muted-foreground">
              Define como o dispositivo é acessado (SSH/navegador, WinBox/WebFig ou RDP). O tipo automático detecta pela plataforma e função.
            </p>
          </div>
          <FormField
            control={form.control}
            name="access_profile"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Tipo de acesso</FormLabel>
                <Select onValueChange={field.onChange} value={field.value}>
                  <FormControl>
                    <SelectTrigger>
                      <SelectValue placeholder="Detectar automaticamente" />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    <SelectItem value="auto">Automático (detectar)</SelectItem>
                    <SelectItem value="switch">Switch L2/L3 (SSH ou navegador)</SelectItem>
                    <SelectItem value="mikrotik">MikroTik (WinBox ou WebFig)</SelectItem>
                    <SelectItem value="windows">Servidor Windows (RDP)</SelectItem>
                    <SelectItem value="linux">Servidor Linux (SSH)</SelectItem>
                    <SelectItem value="other">Genérico (SSH, RDP e navegador)</SelectItem>
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="access_username"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Usuário de acesso (opcional)</FormLabel>
                <FormControl>
                  <Input placeholder="admin" {...field} value={field.value ?? ""} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="ssh_port"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Porta SSH</FormLabel>
                <FormControl>
                  <Input type="number" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="web_scheme"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Protocolo Web preferido</FormLabel>
                <Select onValueChange={field.onChange} value={field.value}>
                  <FormControl>
                    <SelectTrigger>
                      <SelectValue placeholder="https" />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    <SelectItem value="https">HTTPS</SelectItem>
                    <SelectItem value="http">HTTP</SelectItem>
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="web_port"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Porta Web (opcional)</FormLabel>
                <FormControl>
                  <Input type="number" placeholder="padrão 80/443" {...field} value={field.value ?? ""} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="winbox_port"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Porta WinBox</FormLabel>
                <FormControl>
                  <Input type="number" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="rdp_port"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Porta RDP</FormLabel>
                <FormControl>
                  <Input type="number" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="web_url"
            render={({ field }) => (
              <FormItem className="sm:col-span-2">
                <FormLabel>URL de gerenciamento personalizada (opcional)</FormLabel>
                <FormControl>
                  <Input placeholder="https://10.0.0.1:8443" {...field} value={field.value ?? ""} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancelar
          </Button>
          <Button type="submit" disabled={form.formState.isSubmitting}>
            {form.formState.isSubmitting ? "Salvando..." : defaultValues ? "Atualizar" : "Criar"}
          </Button>
        </DialogFooter>
      </form>
    </Form>
  )
}
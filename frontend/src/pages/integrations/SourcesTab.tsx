"use client"

import { Checkbox } from "@/components/ui/checkbox"
import { Separator } from "@/components/ui/separator"
import * as React from "react"
import { useState } from "react"
import {
  Plus,
  Search,
  RefreshCw,
  Wifi,
  Server,
  AlertTriangle,
  CheckCircle,
  XCircle,
  Settings,
  Eye,
  Edit,
  Trash2,
  ChevronDown,
  Plug,
  Unplug,
  TestTube,
  Link,
  Link2,
} from "lucide-react"
import { formatDistanceToNow } from "date-fns"
import { useSources, useCreateSource, useTestSource, useSyncJobs, useTriggerSync } from "@/hooks/useQueries"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge, BadgeWithDot } from "@/components/ui/badge"
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuLabel } from "@/components/ui/dropdown-menu"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogTrigger } from "@/components/ui/dialog"
import { Form, FormField, FormItem, FormLabel, FormControl, FormMessage } from "@/components/ui/form"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import { toast } from "react-hot-toast"

const sourceSchema = z.object({
  name: z.string().min(1, "Nome é obrigatório"),
  slug: z.string().min(1, "Slug é obrigatório").regex(/^[a-z0-9-]+$/, "Slug inválido"),
  type: z.enum(["zabbix", "netbox", "beesweb", "mikrotik", "huawei_olt", "fiberhome_olt", "intelbras_olt", "unifi", "generic"]),
  base_url: z.string().url("URL inválida").optional().or(z.literal("")),
  api_endpoint: z.string().url("URL inválida").optional().or(z.literal("")),
  auth_type: z.enum(["token", "basic", "ssh"]).default("token"),
  credentials: z.record(z.string()).default({}),
  config: z.record(z.string()).default({}),
  sync_enabled: z.boolean().default(true),
  sync_interval_minutes: z.number().min(1).max(1440).default(60),
  // UI-only credential helpers (mapped into credentials/config on submit)
  username: z.string().optional(),
  password: z.string().optional(),
  token: z.string().optional(),
  site: z.string().optional(),
  verify_ssl: z.boolean().optional(),
})

type SourceFormData = z.infer<typeof sourceSchema>

const TYPE_LABELS: Record<string, string> = {
  zabbix: "Zabbix",
  netbox: "NetBox",
  beesweb: "Beesweb",
  mikrotik: "MikroTik",
  huawei_olt: "Huawei OLT",
  fiberhome_olt: "FiberHome OLT",
  intelbras_olt: "Intelbras OLT",
  unifi: "UniFi (Ubiquiti)",
  generic: "Genérico",
}

const TYPE_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  zabbix: Server,
  netbox: Server,
  beesweb: Wifi,
  mikrotik: Server,
  huawei_olt: Server,
  fiberhome_olt: Server,
  intelbras_olt: Server,
  unifi: Wifi,
  generic: Settings,
}

export function SourcesTab() {
  const [search, setSearch] = useState("")
  const [typeFilter, setTypeFilter] = useState("")
  const [statusFilter, setStatusFilter] = useState("")
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false)
  const [viewingSource, setViewingSource] = useState<any>(null)

  const { data: sourcesData, isLoading, refetch } = useSources({
    type: typeFilter || undefined,
    status: statusFilter || undefined,
  })

  const createMutation = useCreateSource({
    onSuccess: () => { toast.success("Fonte criada"); setIsCreateDialogOpen(false); refetch() },
    onError: (e) => toast.error(e.message),
  })

  const testMutation = useTestSource()
  const syncJobs = useSyncJobs(viewingSource?.id || "", { limit: 10 })
  const triggerSyncMutation = useTriggerSync()

  const handleCreateSubmit = (data: SourceFormData) => {
    const { username, password, token, site, verify_ssl, ...rest } = data
    const credentials: Record<string, string> = { ...(rest.credentials || {}) }
    const config: Record<string, string> = { ...(rest.config || {}) }

    if (token) credentials.token = token
    if (username) credentials.username = username
    if (password) credentials.password = password

    if (rest.type === "unifi") {
      config.site = (site || "default").trim() || "default"
      config.verify_ssl = String(!!verify_ssl)
    }

    createMutation.mutate({ ...rest, credentials, config })
  }

  const handleTest = (id: string) => testMutation.mutate(id)
  const handleSync = (id: string) => triggerSyncMutation.mutate({ sourceId: id, jobType: "incremental" })
  const handleView = (source: any) => setViewingSource(source)

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold">Fontes de Integração</h2>
          <p className="text-sm text-muted-foreground">Configure conexões com sistemas externos</p>
        </div>
        <Dialog open={isCreateDialogOpen} onOpenChange={setIsCreateDialogOpen}>
          <DialogTrigger asChild>
            <Button onClick={() => setIsCreateDialogOpen(true)}><Plus className="h-4 w-4 mr-2" /> Nova Fonte</Button>
          </DialogTrigger>
          <DialogContent className="max-w-lg">
            <SourceForm onSubmit={handleCreateSubmit} title="Nova Fonte de Integração" />
          </DialogContent>
        </Dialog>
      </div>

      <Card>
        <CardContent className="pt-6">
          <div className="flex flex-col sm:flex-row gap-4">
            <div className="relative flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input placeholder="Buscar..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-10" /></div>
            <Select value={typeFilter} onValueChange={setTypeFilter}><SelectTrigger className="w-[160px]"><SelectValue placeholder="Tipo" /></SelectTrigger><SelectContent><SelectItem value="">Todos</SelectItem><SelectItem value="zabbix">Zabbix</SelectItem><SelectItem value="netbox">NetBox</SelectItem><SelectItem value="beesweb">Beesweb</SelectItem><SelectItem value="mikrotik">MikroTik</SelectItem><SelectItem value="huawei_olt">Huawei OLT</SelectItem><SelectItem value="fiberhome_olt">FiberHome OLT</SelectItem><SelectItem value="intelbras_olt">Intelbras OLT</SelectItem><SelectItem value="unifi">UniFi (Ubiquiti)</SelectItem></SelectContent></Select>
            <Select value={statusFilter} onValueChange={setStatusFilter}><SelectTrigger className="w-[160px]"><SelectValue placeholder="Status" /></SelectTrigger><SelectContent><SelectItem value="">Todos</SelectItem><SelectItem value="active">Ativo</SelectItem><SelectItem value="inactive">Inativo</SelectItem><SelectItem value="error">Erro</SelectItem><SelectItem value="maintenance">Manutenção</SelectItem></SelectContent></Select>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="pt-0">
          <Table>
            <TableHeader><TableRow><TableHead>Fonte</TableHead><TableHead>Tipo</TableHead><TableHead>URL</TableHead><TableHead>Status</TableHead><TableHead>Sync</TableHead><TableHead>Último Sync</TableHead><TableHead className="text-right">Ações</TableHead></TableRow></TableHeader>
            <TableBody>
              {isLoading ? (<TableRow><TableCell colSpan={7} className="text-center py-8"><RefreshCw className="h-8 w-8 animate-spin mx-auto text-muted-foreground" /></TableCell></TableRow>) : sourcesData?.length === 0 ? (<TableRow><TableCell colSpan={7} className="text-center py-8 text-muted-foreground">Nenhuma fonte configurada</TableCell></TableRow>) : (sourcesData?.map((source) => {
                const Icon = TYPE_ICONS[source.type] || Settings
                return (
                  <TableRow key={source.id}>
                    <TableCell className="flex items-center gap-2"><Icon className="h-4 w-4" /><span className="font-medium">{source.name}</span></TableCell>
                    <TableCell><Badge variant="secondary">{TYPE_LABELS[source.type] || source.type}</Badge></TableCell>
                    <TableCell className="max-w-xs truncate font-mono text-sm">{source.base_url || source.api_endpoint || "—"}</TableCell>
                    <TableCell><BadgeWithDot variant={source.status === "active" ? "success" : source.status === "error" ? "destructive" : "secondary"} dot dotColor={source.status === "active" ? "bg-status-online" : source.status === "error" ? "bg-status-offline" : "bg-muted"}>{source.status}</BadgeWithDot></TableCell>
                    <TableCell><Badge variant={source.sync_enabled ? "success" : "secondary"}>{source.sync_enabled ? "Ativo" : "Inativo"}</Badge></TableCell>
                    <TableCell>{source.last_sync ? formatDistanceToNow(new Date(source.last_sync), { addSuffix: true }) : "Nunca"}</TableCell>
                    <TableCell className="text-right">
                      <DropdownMenu><DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="h-8 w-8"><ChevronDown className="h-4 w-4" /></Button></DropdownMenuTrigger><DropdownMenuContent align="end"><DropdownMenuLabel>{source.name}</DropdownMenuLabel><DropdownMenuSeparator/><DropdownMenuItem onClick={() => handleView(source)}><Eye className="h-4 w-4 mr-2" /> Ver Detalhes</DropdownMenuItem><DropdownMenuItem onClick={() => handleTest(source.id)} disabled={testMutation.isPending}><TestTube className="h-4 w-4 mr-2" /> Testar Conexão</DropdownMenuItem><DropdownMenuItem onClick={() => handleSync(source.id)} disabled={triggerSyncMutation.isPending}><RefreshCw className="h-4 w-4 mr-2" /> Sincronizar Agora</DropdownMenuItem><DropdownMenuSeparator/><DropdownMenuItem className="text-destructive"><Trash2 className="h-4 w-4 mr-2" /> Excluir</DropdownMenuItem></DropdownMenuContent></DropdownMenu>
                    </TableCell>
                  </TableRow>
                )
              }))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Dialog open={!!viewingSource} onOpenChange={open => !open && setViewingSource(null)}>
        <DialogContent className="max-w-3xl max-h-[80vh]">
          <DialogHeader><DialogTitle>{viewingSource?.name}</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <div><label className="text-xs text-muted-foreground">Tipo</label><Badge variant="secondary">{TYPE_LABELS[viewingSource?.type] || viewingSource?.type}</Badge></div>
              <div><label className="text-xs text-muted-foreground">Status</label><BadgeWithDot variant={viewingSource?.status === "active" ? "success" : "destructive"} dot>{viewingSource?.status}</BadgeWithDot></div>
              <div><label className="text-xs text-muted-foreground">Sync</label><Badge variant={viewingSource?.sync_enabled ? "success" : "secondary"}>{viewingSource?.sync_enabled ? "Ativo" : "Inativo"}</Badge></div>
            </div>
            <Separator />
            <div className="space-y-2">
              <div className="grid gap-2 sm:grid-cols-2 text-sm"><span className="text-muted-foreground">URL Base</span><code className="font-mono">{viewingSource?.base_url || "—"}</code><span className="text-muted-foreground">API Endpoint</span><code className="font-mono">{viewingSource?.api_endpoint || "—"}</code><span className="text-muted-foreground">Auth Type</span><span>{viewingSource?.auth_type}</span><span className="text-muted-foreground">Intervalo</span><span>{viewingSource?.sync_interval_minutes} min</span></div>
            </div>
            <Separator />
            <h4 className="font-medium">Jobs de Sync Recentes</h4>
            <Table><TableHeader><TableRow><TableHead>Tipo</TableHead><TableHead>Trigger</TableHead><TableHead>Status</TableHead><TableHead>Processados</TableHead><TableHead>Iniciado</TableHead></TableRow></TableHeader><TableBody>{syncJobs.data?.map((job) => (<TableRow key={job.id}><TableCell>{job.job_type}</TableCell><TableCell>{job.trigger}</TableCell><TableCell><Badge variant={job.status === "success" ? "success" : job.status === "failed" ? "destructive" : "warning"}>{job.status}</Badge></TableCell><TableCell>{job.processed_items}/{job.total_items}</TableCell><TableCell>{job.started_at ? formatDistanceToNow(new Date(job.started_at), { addSuffix: true }) : "—"}</TableCell></TableRow>))}</TableBody></Table>
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setViewingSource(null)}>Fechar</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function SourceForm({ onSubmit, title }: { onSubmit: (data: SourceFormData) => void; title: string }) {
  const form = useForm<SourceFormData>({
    resolver: zodResolver(sourceSchema),
    defaultValues: {
      auth_type: "token",
      credentials: {},
      config: {},
      sync_enabled: true,
      sync_interval_minutes: 60,
      username: "",
      password: "",
      token: "",
      site: "default",
      verify_ssl: false,
    },
  })

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
        <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField control={form.control} name="name" render={({ field }) => (<FormItem><FormLabel>Nome</FormLabel><FormControl><Input placeholder="ex: Zabbix Principal" {...field} /></FormControl><FormMessage /></FormItem>)} />
          <FormField control={form.control} name="slug" render={({ field }) => (<FormItem><FormLabel>Slug</FormLabel><FormControl><Input placeholder="ex: zabbix-principal" {...field} /></FormControl><FormMessage /></FormItem>)} />
          <FormField control={form.control} name="type" render={({ field }) => (<FormItem><FormLabel>Tipo</FormLabel><Select onValueChange={(v) => { field.onChange(v); if (v === "unifi") form.setValue("auth_type", "basic") }} value={field.value}><FormControl><SelectTrigger><SelectValue placeholder="Tipo" /></SelectTrigger></FormControl><SelectContent><SelectItem value="zabbix">Zabbix</SelectItem><SelectItem value="netbox">NetBox</SelectItem><SelectItem value="beesweb">Beesweb</SelectItem><SelectItem value="mikrotik">MikroTik</SelectItem><SelectItem value="huawei_olt">Huawei OLT</SelectItem><SelectItem value="fiberhome_olt">FiberHome OLT</SelectItem><SelectItem value="intelbras_olt">Intelbras OLT</SelectItem><SelectItem value="unifi">UniFi (Ubiquiti)</SelectItem><SelectItem value="generic">Genérico</SelectItem></SelectContent></Select><FormMessage /></FormItem>)} />
          <FormField control={form.control} name="auth_type" render={({ field }) => (<FormItem><FormLabel>Auth</FormLabel><Select onValueChange={field.onChange} value={field.value}><FormControl><SelectTrigger><SelectValue placeholder="Tipo" /></SelectTrigger></FormControl><SelectContent><SelectItem value="token">Token</SelectItem><SelectItem value="basic">Basic / usuário e senha</SelectItem><SelectItem value="ssh">SSH</SelectItem></SelectContent></Select><FormMessage /></FormItem>)} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField control={form.control} name="username" render={({ field }) => (<FormItem><FormLabel>Usuário</FormLabel><FormControl><Input autoComplete="username" placeholder={form.watch("type") === "unifi" ? "ex: admin@local" : "usuário"} {...field} /></FormControl><FormMessage /></FormItem>)} />
          <FormField control={form.control} name="password" render={({ field }) => (<FormItem><FormLabel>Senha</FormLabel><FormControl><Input type="password" autoComplete="new-password" placeholder="senha da conta de gerência" {...field} /></FormControl><FormMessage /></FormItem>)} />
        </div>
        <FormField control={form.control} name="token" render={({ field }) => (<FormItem><FormLabel>Token / API Key</FormLabel><FormControl><Input type="password" placeholder="se usar token no lugar de usuário/senha" {...field} /></FormControl><FormMessage /></FormItem>)} />
        {form.watch("type") === "unifi" && (
          <div className="grid gap-4 sm:grid-cols-2 rounded-lg border p-3">
            <FormField control={form.control} name="site" render={({ field }) => (<FormItem><FormLabel>Site UniFi</FormLabel><FormControl><Input placeholder="default" {...field} /></FormControl><FormMessage /></FormItem>)} />
            <div className="flex items-end gap-2 pb-2">
              <FormField control={form.control} name="verify_ssl" render={({ field }) => (<FormItem className="flex items-center gap-2"><FormControl><Checkbox checked={!!field.value} onCheckedChange={field.onChange} /></FormControl><FormLabel className="!mt-0">Validar certificado TLS</FormLabel></FormItem>)} />
            </div>
            <p className="text-xs text-muted-foreground sm:col-span-2">Use a URL do console/controlador (ex: https://192.168.1.1) e uma conta local de gerência. Para UniFi OS (UDM/UCG/Cloud Key Gen2+), a API é detectada automaticamente.</p>
          </div>
        )}
        <FormField control={form.control} name="base_url" render={({ field }) => (<FormItem><FormLabel>URL Base</FormLabel><FormControl><Input placeholder="https://zabbix.example.com" {...field} /></FormControl><FormMessage /></FormItem>)} />
        <FormField control={form.control} name="api_endpoint" render={({ field }) => (<FormItem><FormLabel>API Endpoint</FormLabel><FormControl><Input placeholder="https://api.example.com" {...field} /></FormControl><FormMessage /></FormItem>)} />
        <FormField control={form.control} name="sync_interval_minutes" render={({ field }) => (<FormItem><FormLabel>Intervalo Sync (min)</FormLabel><FormControl><Input type="number" min="1" max="1440" {...field} /></FormControl><FormMessage /></FormItem>)} />
        <div className="flex gap-2"><FormField control={form.control} name="sync_enabled" render={({ field }) => (<FormItem><FormControl><Checkbox checked={field.value} onCheckedChange={field.onChange} /><FormLabel>Sync habilitado</FormLabel></FormControl></FormItem>)} /></div>
        <DialogFooter><Button type="submit" disabled={form.formState.isSubmitting}>{form.formState.isSubmitting ? "Salvando..." : "Criar Fonte"}</Button></DialogFooter>
      </form>
    </Form>
  )
}
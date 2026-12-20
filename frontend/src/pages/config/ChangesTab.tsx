"use client"

import { Textarea } from "@/components/ui/textarea"
import { Checkbox } from "@/components/ui/checkbox"
import * as React from "react"
import { useState } from "react"
import {
  Plus,
  Search,
  RefreshCw,
  Play,
  Pause,
  Eye,
  Edit,
  Trash2,
  ChevronDown,
  AlertCircle,
  CheckCircle,
  XCircle,
  Clock,
  GitBranch,
  FileText,
} from "lucide-react"
import { formatDistanceToNow } from "date-fns"
import { useChanges, useCreateChange, useApproveChange, useExecuteChange } from "@/hooks/useQueries"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuLabel } from "@/components/ui/dropdown-menu"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogTrigger } from "@/components/ui/dialog"
import { Form, FormField, FormItem, FormLabel, FormControl, FormMessage } from "@/components/ui/form"
import { useForm, useFieldArray } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import { cn } from "@/lib/utils"
import { toast } from "react-hot-toast"

const changeSchema = z.object({
  name: z.string().min(1, "Nome é obrigatório"),
  description: z.string().optional(),
  device_ids: z.array(z.string().uuid()).min(1, "Selecione ao menos um dispositivo"),
  change_type: z.enum(["push_config", "template_render", "ansible_playbook", "script"]),
  source_type: z.enum(["git", "direct", "template"]).default("direct"),
  source_ref: z.string().optional(),
  content: z.string().optional(),
  variables: z.record(z.string()).default({}),
  execution_mode: z.enum(["parallel", "sequential", "rolling"]).default("parallel"),
  rollback_on_failure: z.boolean().default(true),
  requires_approval: z.boolean().default(true),
  scheduled_at: z.string().optional(),
})

type ChangeFormData = z.infer<typeof changeSchema>

const MOCK_DEVICES = [
  { id: "1", name: "router-pop-sp-01" },
  { id: "2", name: "switch-core-sp-01" },
  { id: "3", name: "olt-huawei-01" },
]

export function ChangesTab() {
  const [statusFilter, setStatusFilter] = useState("")
  const [search, setSearch] = useState("")
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false)
  const [viewingChange, setViewingChange] = useState<any>(null)

  const { data: changesData, isLoading, refetch } = useChanges({
    status: statusFilter || undefined,
    limit: 50,
  })

  const createMutation = useCreateChange({
    onSuccess: () => { toast.success("Mudança criada"); setIsCreateDialogOpen(false); refetch() },
    onError: (e) => toast.error(e.message),
  })

  const approveMutation = useApproveChange()
  const executeMutation = useExecuteChange()

  const handleCreateSubmit = (data: ChangeFormData) => createMutation.mutate(data)

  const handleApprove = (id: string) => {
    if (confirm("Aprovar esta mudança para execução?")) approveMutation.mutate({ id, approvedBy: "admin" })
  }

  const handleExecute = (id: string) => {
    if (confirm("Executar esta mudança agora?")) executeMutation.mutate(id)
  }

  const handleView = (change: any) => setViewingChange(change)

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold">Mudanças / Deployments</h2>
          <p className="text-sm text-muted-foreground">Gerencie deployments de configuração</p>
        </div>
        <Dialog open={isCreateDialogOpen} onOpenChange={setIsCreateDialogOpen}>
          <DialogTrigger asChild>
            <Button onClick={() => setIsCreateDialogOpen(true)}><Plus className="h-4 w-4 mr-2" /> Nova Mudança</Button>
          </DialogTrigger>
          <DialogContent className="max-w-2xl">
            <ChangeForm onSubmit={handleCreateSubmit} title="Nova Mudança" />
          </DialogContent>
        </Dialog>
      </div>

      <Card>
        <CardContent className="pt-6">
          <div className="flex flex-col sm:flex-row gap-4">
            <div className="relative flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input placeholder="Buscar..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-10" /></div>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-[180px]"><SelectValue placeholder="Status" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="">Todos</SelectItem>
                <SelectItem value="pending">Pendente</SelectItem>
                <SelectItem value="in_progress">Em Progresso</SelectItem>
                <SelectItem value="completed">Concluído</SelectItem>
                <SelectItem value="failed">Falhou</SelectItem>
                <SelectItem value="rolled_back">Revertido</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="pt-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Mudança</TableHead>
                <TableHead>Dispositivos</TableHead>
                <TableHead>Tipo</TableHead>
                <TableHead>Modo</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Criado por</TableHead>
                <TableHead>Iniciado</TableHead>
                <TableHead className="text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow><TableCell colSpan={8} className="text-center py-8"><RefreshCw className="h-8 w-8 animate-spin mx-auto text-muted-foreground" /></TableCell></TableRow>
              ) : changesData?.length === 0 ? (
                <TableRow><TableCell colSpan={8} className="text-center py-8 text-muted-foreground">Nenhuma mudança registrada</TableCell></TableRow>
              ) : (
                changesData?.map((change) => (
                  <TableRow key={change.id}>
                    <TableCell className="font-medium">{change.name}</TableCell>
                    <TableCell>{change.device_ids.length} dispositivo(s)</TableCell>
                    <TableCell><Badge variant="secondary">{change.change_type}</Badge></TableCell>
                    <TableCell>{change.execution_mode}</TableCell>
                    <TableCell>
                      <Badge variant={
                        change.status === "completed" ? "success" :
                        change.status === "failed" ? "destructive" :
                        change.status === "in_progress" ? "warning" :
                        change.status === "rolled_back" ? "destructive" : "secondary"
                      }>{change.status}</Badge>
                    </TableCell>
                    <TableCell>{change.created_by}</TableCell>
                    <TableCell>{change.started_at ? formatDistanceToNow(new Date(change.started_at), { addSuffix: true }) : "Agendado"}</TableCell>
                    <TableCell className="text-right">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="h-8 w-8"><ChevronDown className="h-4 w-4" /></Button></DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuLabel>{change.name}</DropdownMenuLabel>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem onClick={() => handleView(change)}><Eye className="h-4 w-4 mr-2" /> Ver Detalhes</DropdownMenuItem>
                          {change.status === "pending" && change.requires_approval && (
                            <DropdownMenuItem onClick={() => handleApprove(change.id)}><CheckCircle className="h-4 w-4 mr-2" /> Aprovar</DropdownMenuItem>
                          )}
                          {change.status === "pending" && !change.requires_approval && (
                            <DropdownMenuItem onClick={() => handleExecute(change.id)}><Play className="h-4 w-4 mr-2" /> Executar</DropdownMenuItem>
                          )}
                          {change.status === "in_progress" && (
                            <DropdownMenuItem disabled><Pause className="h-4 w-4 mr-2" /> Em Execução</DropdownMenuItem>
                          )}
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

      <Dialog open={!!viewingChange} onOpenChange={open => !open && setViewingChange(null)}>
        <DialogContent className="max-w-4xl max-h-[80vh]">
          <DialogHeader><DialogTitle>{viewingChange?.name}</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <div><label className="text-xs text-muted-foreground">Status</label><Badge variant={viewingChange?.status === "completed" ? "success" : "secondary"}>{viewingChange?.status}</Badge></div>
              <div><label className="text-xs text-muted-foreground">Dispositivos</label><p>{viewingChange?.device_ids.length}</p></div>
              <div><label className="text-xs text-muted-foreground">Modo</label><p>{viewingChange?.execution_mode}</p></div>
            </div>
            <div className="border-t pt-4">
              <h4 className="font-medium mb-2">Resultados por Dispositivo</h4>
              <div className="space-y-2">
                {viewingChange?.device_results?.map((r: any) => (
                  <div key={r.device_id} className="flex items-center justify-between p-3 rounded border">
                    <span>{r.device_id.slice(0, 8)}</span>
                    <Badge variant={r.status === "completed" ? "success" : r.status === "failed" ? "destructive" : "warning"}>{r.status}</Badge>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setViewingChange(null)}>Fechar</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function ChangeForm({ onSubmit, title }: { onSubmit: (data: ChangeFormData) => void; title: string }) {
  const form = useForm<ChangeFormData>({
    resolver: zodResolver(changeSchema),
    defaultValues: { change_type: "push_config", source_type: "direct", execution_mode: "parallel", rollback_on_failure: true, requires_approval: true },
  })

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
        <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
        <FormField control={form.control} name="name" render={({ field }) => (<FormItem><FormLabel>Nome</FormLabel><FormControl><Input placeholder="ex: Atualização ACL firewall" {...field} /></FormControl><FormMessage /></FormItem>)} />
        <FormField control={form.control} name="description" render={({ field }) => (<FormItem><FormLabel>Descrição</FormLabel><FormControl><Textarea placeholder="Detalhes da mudança..." {...field} /></FormControl><FormMessage /></FormItem>)} />
        <FormField control={form.control} name="device_ids" render={({ field }) => (
          <FormItem><FormLabel>Dispositivos</FormLabel>
          <div className="space-y-1 rounded border p-2 max-h-40 overflow-y-auto">
            {MOCK_DEVICES.map(d => (
              <label key={d.id} className="flex items-center gap-2 text-sm cursor-pointer">
                <Checkbox checked={field.value?.includes(d.id)} onCheckedChange={(c) => field.onChange(c ? [...(field.value ?? []), d.id] : (field.value ?? []).filter((v: string) => v !== d.id))} />
                {d.name}
              </label>
            ))}
          </div>
          <FormMessage /></FormItem>
        )} />
        <FormField control={form.control} name="change_type" render={({ field }) => (
          <FormItem><FormLabel>Tipo</FormLabel>
          <Select onValueChange={field.onChange} defaultValue={field.value}><FormControl><SelectTrigger><SelectValue placeholder="Tipo" /></SelectTrigger></FormControl>
          <SelectContent><SelectItem value="push_config">Push Config</SelectItem><SelectItem value="template_render">Template Render</SelectItem><SelectItem value="ansible_playbook">Ansible Playbook</SelectItem><SelectItem value="script">Script</SelectItem></SelectContent></Select>
          <FormMessage /></FormItem>
        )} />
        <FormField control={form.control} name="content" render={({ field }) => (<FormItem><FormLabel>Conteúdo (comandos/template)</FormLabel><FormControl><Textarea placeholder="Comandos a executar..." {...field} rows={6} /></FormControl><FormMessage /></FormItem>)} />
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField control={form.control} name="execution_mode" render={({ field }) => (<FormItem><FormLabel>Modo Execução</FormLabel><Select onValueChange={field.onChange} defaultValue={field.value}><FormControl><SelectTrigger><SelectValue placeholder="Modo" /></SelectTrigger></FormControl><SelectContent><SelectItem value="parallel">Paralelo</SelectItem><SelectItem value="sequential">Sequencial</SelectItem><SelectItem value="rolling">Rolling</SelectItem></SelectContent></Select><FormMessage /></FormItem>)} />
          <FormField control={form.control} name="requires_approval" render={({ field }) => (<FormItem><FormControl><Checkbox checked={field.value} onCheckedChange={field.onChange} /><FormLabel>Requer aprovação</FormLabel></FormControl><FormMessage /></FormItem>)} />
          <FormField control={form.control} name="rollback_on_failure" render={({ field }) => (<FormItem><FormControl><Checkbox checked={field.value} onCheckedChange={field.onChange} /><FormLabel>Rollback automático em falha</FormLabel></FormControl><FormMessage /></FormItem>)} />
        </div>
        <DialogFooter><Button type="submit" disabled={form.formState.isSubmitting}>{form.formState.isSubmitting ? "Criando..." : "Criar Mudança"}</Button></DialogFooter>
      </form>
    </Form>
  )
}
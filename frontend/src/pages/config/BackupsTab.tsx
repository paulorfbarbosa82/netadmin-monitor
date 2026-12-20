"use client"

import { Textarea } from "@/components/ui/textarea"
import * as React from "react"
import { useState } from "react"
import {
  Plus,
  Search,
  RefreshCw,
  Download,
  Eye,
  Edit,
  Trash2,
  ChevronDown,
  FileText,
  Clock,
  AlertCircle,
  CheckCircle,
} from "lucide-react"
import { format, formatDistanceToNow } from "date-fns"
import { useBackups, useCreateBackup, useBackupContent, useDiffBackups } from "@/hooks/useQueries"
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
import { cn } from "@/lib/utils"
import { toast } from "react-hot-toast"

const backupSchema = z.object({
  device_id: z.string().uuid("Dispositivo inválido"),
  backup_type: z.enum(["scheduled", "manual", "pre_change", "post_change"]).default("manual"),
  label: z.string().optional(),
  description: z.string().optional(),
})

type BackupFormData = z.infer<typeof backupSchema>

export function BackupsTab() {
  const [search, setSearch] = useState("")
  const [typeFilter, setTypeFilter] = useState("")
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false)
  const [viewingBackup, setViewingBackup] = useState<any>(null)
  const [diffBackup, setDiffBackup] = useState<{ a: string; b: string } | null>(null)

  const { data: backupsData, isLoading, refetch } = useBackups({
    backup_type: typeFilter || undefined,
    limit: 100,
  })

  const createMutation = useCreateBackup({
    onSuccess: () => { toast.success("Backup iniciado"); setIsCreateDialogOpen(false); refetch() },
    onError: (e) => toast.error(e.message),
  })

  const handleCreateSubmit = (data: BackupFormData) => createMutation.mutate(data)

  const handleView = async (backup: any) => {
    setViewingBackup(backup)
  }

  const handleDiff = (backup: any) => {
    setDiffBackup({ a: backup.id, b: "" })
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold">Backups de Configuração</h2>
          <p className="text-sm text-muted-foreground">Histórico de backups dos dispositivos</p>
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
                Novo Backup
              </Button>
            </DialogTrigger>
            <DialogContent>
              <BackupForm onSubmit={handleCreateSubmit} title="Novo Backup Manual" />
            </DialogContent>
          </Dialog>
        </div>
      </div>

      <Card>
        <CardContent className="pt-6">
          <div className="flex flex-col sm:flex-row gap-4 mb-4">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input placeholder="Buscar por dispositivo, label..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-10" />
            </div>
            <Select value={typeFilter} onValueChange={setTypeFilter}>
              <SelectTrigger className="w-[180px]"><SelectValue placeholder="Tipo" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="">Todos</SelectItem>
                <SelectItem value="scheduled">Agendado</SelectItem>
                <SelectItem value="manual">Manual</SelectItem>
                <SelectItem value="pre_change">Pré-mudança</SelectItem>
                <SelectItem value="post_change">Pós-mudança</SelectItem>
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
                <TableHead>Dispositivo</TableHead>
                <TableHead>Tipo</TableHead>
                <TableHead>Label</TableHead>
                <TableHead>Tamanho</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Iniciado</TableHead>
                <TableHead>Concluído</TableHead>
                <TableHead className="text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow><TableCell colSpan={8} className="text-center py-8"><RefreshCw className="h-8 w-8 animate-spin mx-auto text-muted-foreground" /></TableCell></TableRow>
              ) : backupsData?.length === 0 ? (
                <TableRow><TableCell colSpan={8} className="text-center py-8 text-muted-foreground">Nenhum backup encontrado</TableCell></TableRow>
              ) : (
                backupsData?.map((backup) => (
                  <TableRow key={backup.id}>
                    <TableCell>{backup.device_id.slice(0, 8)}...</TableCell>
                    <TableCell><Badge variant="secondary">{backup.backup_type}</Badge></TableCell>
                    <TableCell>{backup.label || "—"}</TableCell>
                    <TableCell>{backup.size_bytes ? `${(backup.size_bytes / 1024).toFixed(1)} KB` : "—"}</TableCell>
                    <TableCell>
                      <Badge variant={
                        backup.status === "completed" ? "success" :
                        backup.status === "failed" ? "destructive" : "warning"
                      }>{backup.status}</Badge>
                    </TableCell>
                    <TableCell>{backup.started_at ? formatDistanceToNow(new Date(backup.started_at), { addSuffix: true }) : "—"}</TableCell>
                    <TableCell>{backup.completed_at ? formatDistanceToNow(new Date(backup.completed_at), { addSuffix: true }) : "—"}</TableCell>
                    <TableCell className="text-right">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="h-8 w-8"><ChevronDown className="h-4 w-4" /></Button></DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuLabel>Backup</DropdownMenuLabel>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem onClick={() => handleView(backup)}><Eye className="h-4 w-4 mr-2" /> Ver Conteúdo</DropdownMenuItem>
                          <DropdownMenuItem onClick={() => handleDiff(backup)}><FileText className="h-4 w-4 mr-2" /> Comparar</DropdownMenuItem>
                          <DropdownMenuItem><Download className="h-4 w-4 mr-2" /> Baixar</DropdownMenuItem>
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

      {/* View Backup Dialog */}
      <Dialog open={!!viewingBackup} onOpenChange={open => !open && setViewingBackup(null)}>
        <DialogContent className="max-w-4xl max-h-[80vh]">
          <DialogHeader>
            <DialogTitle>Backup: {viewingBackup?.label || viewingBackup?.device_id.slice(0, 8)}</DialogTitle>
          </DialogHeader>
          <DialogContent className="p-0">
            <pre className="bg-muted p-4 rounded font-mono text-xs overflow-auto max-h-[60vh] whitespace-pre-wrap">{viewingBackup?.content || "Carregando..."}</pre>
          </DialogContent>
          <DialogFooter>
            <Button variant="outline" onClick={() => setViewingBackup(null)}>Fechar</Button>
            <Button onClick={() => navigator.clipboard.writeText(viewingBackup?.content || "")}><CheckCircle className="h-4 w-4 mr-2" /> Copiar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Diff Dialog */}
      <Dialog open={!!diffBackup} onOpenChange={open => !open && setDiffBackup(null)}>
        <DialogContent className="max-w-4xl max-h-[80vh]">
          <DialogHeader><DialogTitle>Comparar Backups</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground mb-4">Selecione o segundo backup para comparar</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDiffBackup(null)}>Cancelar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function BackupForm({ onSubmit, title }: { onSubmit: (data: BackupFormData) => void; title: string }) {
  const form = useForm<BackupFormData>({
    resolver: zodResolver(backupSchema),
    defaultValues: { backup_type: "manual" },
  })

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
        <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
        <FormField control={form.control} name="device_id" render={({ field }) => (
          <FormItem><FormLabel>Dispositivo</FormLabel>
          <Select onValueChange={field.onChange} defaultValue={field.value}><FormControl><SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger></FormControl>
          <SelectContent><SelectItem value="1">router-pop-sp-01</SelectItem><SelectItem value="2">switch-core-sp-01</SelectItem></SelectContent></Select>
          <FormMessage /></FormItem>
        )} />
        <FormField control={form.control} name="backup_type" render={({ field }) => (
          <FormItem><FormLabel>Tipo</FormLabel>
          <Select onValueChange={field.onChange} defaultValue={field.value}><FormControl><SelectTrigger><SelectValue placeholder="Tipo" /></SelectTrigger></FormControl>
          <SelectContent><SelectItem value="manual">Manual</SelectItem><SelectItem value="pre_change">Pré-mudança</SelectItem><SelectItem value="post_change">Pós-mudança</SelectItem></SelectContent></Select>
          <FormMessage /></FormItem>
        )} />
        <FormField control={form.control} name="label" render={({ field }) => (
          <FormItem><FormLabel>Label (opcional)</FormLabel><FormControl><Input placeholder="ex: backup antes da manutenção" {...field} /></FormControl><FormMessage /></FormItem>
        )} />
        <FormField control={form.control} name="description" render={({ field }) => (
          <FormItem><FormLabel>Descrição</FormLabel><FormControl><Textarea placeholder="Detalhes..." {...field} /></FormControl><FormMessage /></FormItem>
        )} />
        <DialogFooter>
          <Button type="submit" disabled={form.formState.isSubmitting}>{form.formState.isSubmitting ? "Iniciando..." : "Criar Backup"}</Button>
        </DialogFooter>
      </form>
    </Form>
  )
}
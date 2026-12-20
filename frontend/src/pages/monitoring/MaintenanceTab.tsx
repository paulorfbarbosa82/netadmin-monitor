"use client"

import { Textarea } from "@/components/ui/textarea"
import * as React from "react"
import { useState } from "react"
import { Plus, Search, RefreshCw, ChevronDown, Eye, Edit, Trash2, Calendar, Clock, CalendarX, CheckCircle, XCircle } from "lucide-react"
import { format, formatDistanceToNow } from "date-fns"
import { useMaintenanceWindows, useCreateMaintenanceWindow, useDeleteMaintenanceWindow } from "@/hooks/useQueries"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuLabel } from "@/components/ui/dropdown-menu"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogTrigger } from "@/components/ui/dialog"
import { Form, FormField, FormItem, FormLabel, FormControl, FormMessage } from "@/components/ui/form"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import { toast } from "react-hot-toast"

const maintenanceSchema = z.object({
  name: z.string().min(1, "Nome é obrigatório"),
  description: z.string().optional(),
  device_ids: z.array(z.string().uuid()).optional(),
  start_time: z.string().min(1, "Início obrigatório"),
  end_time: z.string().min(1, "Fim obrigatório"),
  type: z.enum(["disable_alerts", "read_only", "data_collection"]).default("disable_alerts"),
})

type MaintenanceFormData = z.infer<typeof maintenanceSchema>

export function MaintenanceTab() {
  const [search, setSearch] = useState("")
  const [statusFilter, setStatusFilter] = useState("")
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false)

  const { data: windowsData, isLoading, refetch } = useMaintenanceWindows({ status: statusFilter || undefined })

  const createMutation = useCreateMaintenanceWindow({
    onSuccess: () => { toast.success("Janela criada"); setIsCreateDialogOpen(false); refetch() },
    onError: (e) => toast.error(e.message),
  })

  const deleteMutation = useDeleteMaintenanceWindow({
    onSuccess: () => { toast.success("Janela removida"); refetch() },
    onError: (e) => toast.error(e.message),
  })

  const handleCreateSubmit = (data: MaintenanceFormData) => createMutation.mutate(data)
  const handleDelete = (id: string) => { if (confirm("Excluir janela de manutenção?")) deleteMutation.mutate(id) }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div><h3 className="text-lg font-medium">Janelas de Manutenção</h3><p className="text-sm text-muted-foreground">Agende janelas para suprimir alertas durante manutenções</p></div>
        <Dialog open={isCreateDialogOpen} onOpenChange={setIsCreateDialogOpen}>
          <DialogTrigger asChild><Button onClick={() => setIsCreateDialogOpen(true)}><Plus className="h-4 w-4 mr-2" /> Nova Janela</Button></DialogTrigger>
          <DialogContent><MaintenanceForm onSubmit={handleCreateSubmit} title="Nova Janela de Manutenção" /></DialogContent>
        </Dialog>
      </div>

      <Card><CardContent className="pt-6"><div className="flex flex-col sm:flex-row gap-4"><div className="relative flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input placeholder="Buscar..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-10" /></div><Select value={statusFilter} onValueChange={setStatusFilter}><SelectTrigger className="w-[160px]"><SelectValue placeholder="Status" /></SelectTrigger><SelectContent><SelectItem value="">Todos</SelectItem><SelectItem value="scheduled">Agendada</SelectItem><SelectItem value="active">Ativa</SelectItem><SelectItem value="completed">Concluída</SelectItem><SelectItem value="cancelled">Cancelada</SelectItem></SelectContent></Select></div></CardContent></Card>

      <Card><CardContent className="pt-0"><Table><TableHeader><TableRow><TableHead>Janela</TableHead><TableHead>Tipo</TableHead><TableHead>Início</TableHead><TableHead>Fim</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Ações</TableHead></TableRow></TableHeader><TableBody>{isLoading ? (<TableRow><TableCell colSpan={6} className="text-center py-8"><RefreshCw className="h-8 w-8 animate-spin mx-auto text-muted-foreground" /></TableCell></TableRow>) : windowsData?.length === 0 ? (<TableRow><TableCell colSpan={6} className="text-center py-8 text-muted-foreground">Nenhuma janela agendada</TableCell></TableRow>) : (windowsData?.map((w) => (<TableRow key={w.id}><TableCell className="font-medium">{w.name}</TableCell><TableCell><Badge variant="secondary">{w.type}</Badge></TableCell><TableCell>{format(new Date(w.start_time), "dd/MM HH:mm")}</TableCell><TableCell>{format(new Date(w.end_time), "dd/MM HH:mm")}</TableCell><TableCell><Badge variant={w.status === "active" ? "success" : w.status === "completed" ? "secondary" : w.status === "cancelled" ? "destructive" : "warning"}>{w.status}</Badge></TableCell><TableCell className="text-right"><DropdownMenu><DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="h-8 w-8"><ChevronDown className="h-4 w-4" /></Button></DropdownMenuTrigger><DropdownMenuContent align="end"><DropdownMenuLabel>{w.name}</DropdownMenuLabel><DropdownMenuSeparator/><DropdownMenuItem className="text-destructive" onClick={() => handleDelete(w.id)}><Trash2 className="h-4 w-4 mr-2" /> Excluir</DropdownMenuItem></DropdownMenuContent></DropdownMenu></TableCell></TableRow>)))}</TableBody></Table></CardContent></Card>
    </div>
  )
}

function MaintenanceForm({ onSubmit, title }: { onSubmit: (data: MaintenanceFormData) => void; title: string }) {
  const form = useForm<MaintenanceFormData>({
    resolver: zodResolver(maintenanceSchema),
    defaultValues: { type: "disable_alerts" },
  })

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
        <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
        <FormField control={form.control} name="name" render={({ field }) => (<FormItem><FormLabel>Nome</FormLabel><FormControl><Input placeholder="ex: Manutenção Switch Core" {...field} /></FormControl><FormMessage /></FormItem>)} />
        <FormField control={form.control} name="description" render={({ field }) => (<FormItem><FormLabel>Descrição</FormLabel><FormControl><Textarea placeholder="Detalhes..." {...field} /></FormControl><FormMessage /></FormItem>)} />
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField control={form.control} name="start_time" render={({ field }) => (<FormItem><FormLabel>Início</FormLabel><FormControl><Input type="datetime-local" {...field} /></FormControl><FormMessage /></FormItem>)} />
          <FormField control={form.control} name="end_time" render={({ field }) => (<FormItem><FormLabel>Fim</FormLabel><FormControl><Input type="datetime-local" {...field} /></FormControl><FormMessage /></FormItem>)} />
          <FormField control={form.control} name="type" render={({ field }) => (<FormItem><FormLabel>Tipo</FormLabel><Select onValueChange={field.onChange} defaultValue={field.value}><FormControl><SelectTrigger><SelectValue placeholder="Tipo" /></SelectTrigger></FormControl><SelectContent><SelectItem value="disable_alerts">Desabilitar Alertas</SelectItem><SelectItem value="read_only">Somente Leitura</SelectItem><SelectItem value="data_collection">Coleta de Dados</SelectItem></SelectContent></Select><FormMessage /></FormItem>)} />
        </div>
        <DialogFooter><Button type="submit" disabled={form.formState.isSubmitting}>{form.formState.isSubmitting ? "Criando..." : "Criar Janela"}</Button></DialogFooter>
      </form>
    </Form>
  )
}
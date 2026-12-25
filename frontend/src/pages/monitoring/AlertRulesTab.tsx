"use client"

import { Textarea } from "@/components/ui/textarea"
import { Checkbox } from "@/components/ui/checkbox"
import * as React from "react"
import { useState } from "react"
import { Plus, Search, RefreshCw, ChevronDown, Eye, Edit, Trash2, CheckCircle, XCircle, AlertCircle, Bell, Play, Pause } from "lucide-react"
import { useAlertRules, useCreateAlertRule, useUpdateAlertRule, useDeleteAlertRule, useMetricDefinitions, useMetricNames } from "@/hooks/useQueries"
import { Combobox } from "@/components/ui/combobox"
import { DEFAULT_METRIC_HINTS, DEFAULT_METRIC_NAMES } from "@/lib/metricCatalog"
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

const alertRuleSchema = z.object({
  name: z.string().min(1, "Nome é obrigatório"),
  description: z.string().optional(),
  metric_name: z.string().min(1, "Métrica é obrigatória"),
  operator: z.enum([">", "<", ">=", "<=", "==", "!="]),
  threshold_value: z.coerce.number(),
  severity: z.enum(["info", "warning", "critical", "disaster"]),
  threshold_duration: z.string().default("5m"),
  enabled: z.boolean().default(true),
})

type AlertRuleFormData = z.infer<typeof alertRuleSchema>

export function AlertRulesTab() {
  const [search, setSearch] = useState("")
  const [severityFilter, setSeverityFilter] = useState("")
  const [enabledFilter, setEnabledFilter] = useState("")
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false)
  const [editingRule, setEditingRule] = useState<any>(null)

  const { data: rulesData, isLoading, refetch } = useAlertRules({ enabled: true })
  const { data: metricNames } = useMetricNames()
  const { data: definitions } = useMetricDefinitions()

  // Métricas padrão + regras já cadastradas + definições/leituras importadas
  const metricOptions = React.useMemo(
    () => [...new Set([
      ...DEFAULT_METRIC_NAMES,
      ...(rulesData ?? []).map(r => r.metric_name),
      ...(definitions ?? []).map(d => d.name),
      ...(metricNames ?? []),
    ].filter(Boolean))],
    [rulesData, definitions, metricNames]
  )
  const metricHints = React.useMemo(
    () => ({
      ...DEFAULT_METRIC_HINTS,
      ...Object.fromEntries((definitions ?? []).filter(d => d.unit).map(d => [d.name, d.unit as string])),
    }),
    [definitions]
  )

  const createMutation = useCreateAlertRule({
    onSuccess: () => { toast.success("Regra criada"); setIsCreateDialogOpen(false); refetch() },
    onError: (e) => toast.error(e.message),
  })

  const updateMutation = useUpdateAlertRule({
    onSuccess: () => { toast.success("Regra atualizada"); setEditingRule(null); refetch() },
    onError: (e) => toast.error(e.message),
  })

  const deleteMutation = useDeleteAlertRule({
    onSuccess: () => { toast.success("Regra excluída"); refetch() },
    onError: (e) => toast.error(e.message),
  })

  const handleCreateSubmit = (data: AlertRuleFormData) => createMutation.mutate(data)
  const handleUpdateSubmit = (data: AlertRuleFormData) => editingRule && updateMutation.mutate({ id: editingRule.id, data })
  const handleDelete = (id: string) => { if (confirm("Excluir regra?")) deleteMutation.mutate(id) }
  const handleEdit = (rule: any) => setEditingRule(rule)

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div><h3 className="text-lg font-medium">Regras de Alerta</h3><p className="text-sm text-muted-foreground">Configure regras para disparo de alertas</p></div>
        <Dialog open={isCreateDialogOpen} onOpenChange={setIsCreateDialogOpen}>
          <DialogTrigger asChild><Button onClick={() => setIsCreateDialogOpen(true)}><Plus className="h-4 w-4 mr-2" /> Nova Regra</Button></DialogTrigger>
          <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
            <AlertRuleForm
              onSubmit={handleCreateSubmit}
              title="Nova Regra de Alerta"
              metricOptions={metricOptions}
              metricHints={metricHints}
            />
          </DialogContent>
        </Dialog>
      </div>

      <Card><CardContent className="pt-6"><div className="flex flex-col sm:flex-row gap-4"><div className="relative flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input placeholder="Buscar regras..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-10" /></div><Select value={severityFilter} onValueChange={setSeverityFilter}><SelectTrigger className="w-[140px]"><SelectValue placeholder="Severidade" /></SelectTrigger><SelectContent><SelectItem value="">Todas</SelectItem><SelectItem value="disaster">Desastre</SelectItem><SelectItem value="critical">Crítico</SelectItem><SelectItem value="warning">Aviso</SelectItem><SelectItem value="info">Info</SelectItem></SelectContent></Select><Select value={enabledFilter} onValueChange={setEnabledFilter}><SelectTrigger className="w-[140px]"><SelectValue placeholder="Status" /></SelectTrigger><SelectContent><SelectItem value="">Todos</SelectItem><SelectItem value="true">Ativas</SelectItem><SelectItem value="false">Inativas</SelectItem></SelectContent></Select></div></CardContent></Card>

      <Card><CardContent className="pt-0"><Table><TableHeader><TableRow><TableHead>Regra</TableHead><TableHead>Métrica</TableHead><TableHead>Condição</TableHead><TableHead>Severidade</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Ações</TableHead></TableRow></TableHeader><TableBody>{isLoading ? (<TableRow><TableCell colSpan={6} className="text-center py-8"><RefreshCw className="h-8 w-8 animate-spin mx-auto text-muted-foreground" /></TableCell></TableRow>) : rulesData?.length === 0 ? (<TableRow><TableCell colSpan={6} className="text-center py-8 text-muted-foreground">Nenhuma regra configurada</TableCell></TableRow>) : (rulesData?.map((rule) => (<TableRow key={rule.id}><TableCell className="font-medium">{rule.name}</TableCell><TableCell>{rule.metric_name}</TableCell><TableCell>{rule.operator} {rule.threshold_value}</TableCell><TableCell><Badge variant={rule.severity === "disaster" || rule.severity === "critical" ? "destructive" : rule.severity === "warning" ? "warning" : "info"}>{rule.severity}</Badge></TableCell><TableCell><Badge variant={rule.enabled ? "success" : "secondary"}>{rule.enabled ? "Ativa" : "Inativa"}</Badge></TableCell><TableCell className="text-right"><DropdownMenu><DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="h-8 w-8"><ChevronDown className="h-4 w-4" /></Button></DropdownMenuTrigger><DropdownMenuContent align="end"><DropdownMenuLabel>{rule.name}</DropdownMenuLabel><DropdownMenuSeparator/><DropdownMenuItem onClick={() => handleEdit(rule)}><Eye className="h-4 w-4 mr-2" /> Editar</DropdownMenuItem><DropdownMenuItem className="text-destructive" onClick={() => handleDelete(rule.id)}><Trash2 className="h-4 w-4 mr-2" /> Excluir</DropdownMenuItem></DropdownMenuContent></DropdownMenu></TableCell></TableRow>)))}</TableBody></Table></CardContent></Card>

      <Dialog open={!!editingRule} onOpenChange={open => !open && setEditingRule(null)}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
          <AlertRuleForm
            onSubmit={handleUpdateSubmit}
            title="Editar Regra"
            defaultValues={editingRule}
            metricOptions={metricOptions}
            metricHints={metricHints}
          />
        </DialogContent>
      </Dialog>
    </div>
  )
}

function AlertRuleForm({
  onSubmit,
  title,
  defaultValues,
  metricOptions = [],
  metricHints,
}: {
  onSubmit: (data: AlertRuleFormData) => void
  title: string
  defaultValues?: AlertRuleFormData
  metricOptions?: string[]
  metricHints?: Record<string, string>
}) {
  const form = useForm<AlertRuleFormData>({
    resolver: zodResolver(alertRuleSchema),
    defaultValues: defaultValues || {
      operator: ">",
      severity: "warning",
      threshold_value: 80,
      threshold_duration: "5m",
      enabled: true,
    },
  })

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
        <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField control={form.control} name="name" render={({ field }) => (<FormItem><FormLabel>Nome</FormLabel><FormControl><Input placeholder="ex: CPU Alto" {...field} /></FormControl><FormMessage /></FormItem>)} />
          <FormField control={form.control} name="metric_name" render={({ field }) => (
            <FormItem>
              <FormLabel>Métrica</FormLabel>
              <FormControl>
                <Combobox
                  {...field}
                  value={field.value || ""}
                  options={metricOptions}
                  hints={metricHints}
                  placeholder="Selecione ou digite uma métrica"
                  searchPlaceholder="Buscar métrica..."
                  emptyMessage="Nenhuma métrica cadastrada; digite para usar uma nova"
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )} />
          <FormField control={form.control} name="operator" render={({ field }) => (<FormItem><FormLabel>Operador</FormLabel><Select onValueChange={field.onChange} defaultValue={field.value}><FormControl><SelectTrigger><SelectValue placeholder="Operador" /></SelectTrigger></FormControl><SelectContent><SelectItem value=">">Maior que</SelectItem><SelectItem value="<">Menor que</SelectItem><SelectItem value=">=">{">="}</SelectItem><SelectItem value="<=">{"<="}</SelectItem><SelectItem value="==">==</SelectItem><SelectItem value="!=">!=</SelectItem></SelectContent></Select><FormMessage /></FormItem>)} />
          <FormField control={form.control} name="threshold_value" render={({ field }) => (<FormItem><FormLabel>Valor</FormLabel><FormControl><Input type="number" step="any" {...field} /></FormControl><FormMessage /></FormItem>)} />
          <FormField control={form.control} name="severity" render={({ field }) => (<FormItem><FormLabel>Severidade</FormLabel><Select onValueChange={field.onChange} defaultValue={field.value}><FormControl><SelectTrigger><SelectValue placeholder="Severidade" /></SelectTrigger></FormControl><SelectContent><SelectItem value="info">Info</SelectItem><SelectItem value="warning">Aviso</SelectItem><SelectItem value="critical">Crítico</SelectItem><SelectItem value="disaster">Desastre</SelectItem></SelectContent></Select><FormMessage /></FormItem>)} />
          <FormField control={form.control} name="threshold_duration" render={({ field }) => (<FormItem><FormLabel>Duração</FormLabel><FormControl><Input placeholder="5m" {...field} /></FormControl><FormMessage /></FormItem>)} />
        </div>
        <FormField control={form.control} name="description" render={({ field }) => (<FormItem><FormLabel>Descrição</FormLabel><FormControl><Textarea placeholder="Descrição..." {...field} /></FormControl><FormMessage /></FormItem>)} />
        <FormField control={form.control} name="enabled" render={({ field }) => (<FormItem className="flex items-center"><FormControl><Checkbox checked={field.value} onCheckedChange={field.onChange} /></FormControl><FormLabel>Ativa</FormLabel></FormItem>)} />
        <DialogFooter><Button type="submit" disabled={form.formState.isSubmitting}>{form.formState.isSubmitting ? "Salvando..." : defaultValues ? "Atualizar" : "Criar"}</Button></DialogFooter>
      </form>
    </Form>
  )
}
"use client"

import { formatDistanceToNow } from "date-fns"
import { Textarea } from "@/components/ui/textarea"
import * as React from "react"
import { useState } from "react"
import {
  Plus,
  Search,
  RefreshCw,
  Play,
  Eye,
  Edit,
  Trash2,
  ChevronDown,
  CheckCircle,
  XCircle,
  AlertCircle,
  FileCheck,
  BarChart2,
} from "lucide-react"
import { useGoldenConfigs, useCreateGoldenConfig } from "@/hooks/useQueries"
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
import { toast } from "react-hot-toast"

const goldenConfigSchema = z.object({
  name: z.string().min(1, "Nome é obrigatório"),
  description: z.string().optional(),
  device_type_id: z.string().uuid().optional(),
  rules: z.array(z.object({
    type: z.enum(["contains", "regex", "not_contains", "not_regex"]),
    pattern: z.string().min(1, "Padrão é obrigatório"),
    severity: z.enum(["info", "warning", "critical"]),
    description: z.string().optional(),
  })).min(1, "Pelo menos uma regra é obrigatória"),
  compliance_threshold: z.number().min(0).max(100).default(100),
  check_interval_hours: z.number().min(1).max(168).default(24),
})

type GoldenConfigFormData = z.infer<typeof goldenConfigSchema>

export function GoldenConfigTab() {
  const [search, setSearch] = useState("")
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false)
  const [viewingConfig, setViewingConfig] = useState<any>(null)

  const { data: configsData, isLoading, refetch } = useGoldenConfigs({ enabled: true })

  const createMutation = useCreateGoldenConfig({
    onSuccess: () => { toast.success("Golden Config criado"); setIsCreateDialogOpen(false); refetch() },
    onError: (e) => toast.error(e.message),
  })

  const handleCreateSubmit = (data: GoldenConfigFormData) => createMutation.mutate(data)

  const handleView = (config: any) => setViewingConfig(config)

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold">Golden Config / Compliance</h2>
          <p className="text-sm text-muted-foreground">Regras de conformidade de configuração</p>
        </div>
        <Dialog open={isCreateDialogOpen} onOpenChange={setIsCreateDialogOpen}>
          <DialogTrigger asChild>
            <Button onClick={() => setIsCreateDialogOpen(true)}><Plus className="h-4 w-4 mr-2" /> Nova Regra</Button>
          </DialogTrigger>
          <DialogContent className="max-w-2xl">
            <GoldenConfigForm onSubmit={handleCreateSubmit} title="Nova Golden Config" />
          </DialogContent>
        </Dialog>
      </div>

      <Card>
        <CardContent className="pt-6">
          <div className="flex gap-4">
            <div className="relative flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input placeholder="Buscar..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-10" /></div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="pt-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Regra</TableHead>
                <TableHead>Tipo Dispositivo</TableHead>
                <TableHead>Threshold</TableHead>
                <TableHead>Intervalo</TableHead>
                <TableHead>Última Verificação</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow><TableCell colSpan={7} className="text-center py-8"><RefreshCw className="h-8 w-8 animate-spin mx-auto text-muted-foreground" /></TableCell></TableRow>
              ) : configsData?.length === 0 ? (
                <TableRow><TableCell colSpan={7} className="text-center py-8 text-muted-foreground">Nenhuma regra de compliance definida</TableCell></TableRow>
              ) : (
                configsData?.map((config) => (
                  <TableRow key={config.id}>
                    <TableCell className="font-medium">{config.name}</TableCell>
                    <TableCell>{config.device_type_id || "Todos"}</TableCell>
                    <TableCell>{config.compliance_threshold}%</TableCell>
                    <TableCell>{config.check_interval_hours}h</TableCell>
                    <TableCell>{config.last_check ? formatDistanceToNow(new Date(config.last_check), { addSuffix: true }) : "Nunca"}</TableCell>
                    <TableCell><Badge variant={config.enabled ? "success" : "secondary"}>{config.enabled ? "Ativo" : "Inativo"}</Badge></TableCell>
                    <TableCell className="text-right">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="h-8 w-8"><ChevronDown className="h-4 w-4" /></Button></DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuLabel>{config.name}</DropdownMenuLabel>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem onClick={() => handleView(config)}><Eye className="h-4 w-4 mr-2" /> Ver Resultados</DropdownMenuItem>
                          <DropdownMenuItem><Play className="h-4 w-4 mr-2" /> Executar Verificação</DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem className="text-destructive"><Trash2 className="h-4 w-4 mr-2" /> Excluir</DropdownMenuItem>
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

      <Dialog open={!!viewingConfig} onOpenChange={open => !open && setViewingConfig(null)}>
        <DialogContent className="max-w-4xl max-h-[80vh]">
          <DialogHeader><DialogTitle>Resultados: {viewingConfig?.name}</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-4">
              <Card><CardContent className="pt-4"><p className="text-sm text-muted-foreground">Dispositivos Verificados</p><p className="text-2xl font-bold">{viewingConfig?.devices_checked || 0}</p></CardContent></Card>
              <Card><CardContent className="pt-4"><p className="text-sm text-muted-foreground">Conformes</p><p className="text-2xl font-bold text-green-500">{viewingConfig?.compliant || 0}</p></CardContent></Card>
              <Card><CardContent className="pt-4"><p className="text-sm text-muted-foreground">Não Conformes</p><p className="text-2xl font-bold text-red-500">{viewingConfig?.non_compliant || 0}</p></CardContent></Card>
              <Card><CardContent className="pt-4"><p className="text-sm text-muted-foreground">Score Médio</p><p className="text-2xl font-bold">{viewingConfig?.avg_score || 0}%</p></CardContent></Card>
            </div>
            <div className="border-t pt-4">
              <h4 className="font-medium mb-2">Violações por Dispositivo</h4>
              <div className="space-y-2">
                {viewingConfig?.results?.map((r: any) => (
                  <div key={r.device_id} className="flex items-center justify-between p-3 rounded border">
                    <span>{r.device_id.slice(0, 8)}</span>
                    <div className="flex items-center gap-2">
                      <Badge variant={r.status === "compliant" ? "success" : "destructive"}>{r.status}</Badge>
                      <span className="text-sm text-muted-foreground">{r.score}%</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setViewingConfig(null)}>Fechar</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function GoldenConfigForm({ onSubmit, title }: { onSubmit: (data: GoldenConfigFormData) => void; title: string }) {
  const form = useForm<GoldenConfigFormData>({
    resolver: zodResolver(goldenConfigSchema),
    defaultValues: { rules: [{ type: "contains", pattern: "", severity: "warning" }], compliance_threshold: 100, check_interval_hours: 24 },
  })
  const { fields, append, remove } = useFieldArray({ control: form.control, name: "rules" })

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
        <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField control={form.control} name="name" render={({ field }) => (<FormItem><FormLabel>Nome</FormLabel><FormControl><Input placeholder="ex: MikroTik Security Baseline" {...field} /></FormControl><FormMessage /></FormItem>)} />
          <FormField control={form.control} name="device_type_id" render={({ field }) => (<FormItem><FormLabel>Tipo Dispositivo (opcional)</FormLabel><FormControl><Input placeholder="UUID" {...field} /></FormControl><FormMessage /></FormItem>)} />
          <FormField control={form.control} name="compliance_threshold" render={({ field }) => (<FormItem><FormLabel>Threshold %</FormLabel><FormControl><Input type="number" min="0" max="100" {...field} onChange={(e) => field.onChange(Number(e.target.value))} /></FormControl><FormMessage /></FormItem>)} />
          <FormField control={form.control} name="check_interval_hours" render={({ field }) => (<FormItem><FormLabel>Intervalo (h)</FormLabel><FormControl><Input type="number" min="1" max="168" {...field} onChange={(e) => field.onChange(Number(e.target.value))} /></FormControl><FormMessage /></FormItem>)} />
        </div>
        <FormField control={form.control} name="description" render={({ field }) => (<FormItem><FormLabel>Descrição</FormLabel><FormControl><Textarea placeholder="Descrição..." {...field} /></FormControl><FormMessage /></FormItem>)} />
        <div className="border-t pt-4">
          <div className="flex items-center justify-between mb-2">
            <h4 className="font-medium">Regras de Compliance</h4>
            <Button type="button" variant="outline" size="sm" onClick={() => append({ type: "contains", pattern: "", severity: "warning" })}><Plus className="h-4 w-4 mr-1" /> Adicionar Regra</Button>
          </div>
          <div className="space-y-3">
            {fields.map((item, index) => (
              <div key={item.id} className="grid gap-2 sm:grid-cols-4 border p-3 rounded">
                <FormField control={form.control} name={`rules.${index}.type`} render={({ field }) => (
                  <FormItem>
                    <Select onValueChange={field.onChange} defaultValue={field.value}>
                      <FormControl><SelectTrigger><SelectValue placeholder="Tipo" /></SelectTrigger></FormControl>
                      <SelectContent>
                        <SelectItem value="contains">Contém</SelectItem>
                        <SelectItem value="regex">Regex</SelectItem>
                        <SelectItem value="not_contains">Não Contém</SelectItem>
                        <SelectItem value="not_regex">Não Regex</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )} />
                <FormField control={form.control} name={`rules.${index}.pattern`} render={({ field }) => (<FormItem><FormControl><Input placeholder="Padrão/Regex" {...field} /></FormControl><FormMessage /></FormItem>)} />
                <FormField control={form.control} name={`rules.${index}.severity`} render={({ field }) => (
                  <FormItem>
                    <Select onValueChange={field.onChange} defaultValue={field.value}>
                      <FormControl><SelectTrigger><SelectValue placeholder="Severidade" /></SelectTrigger></FormControl>
                      <SelectContent>
                        <SelectItem value="info">Info</SelectItem>
                        <SelectItem value="warning">Aviso</SelectItem>
                        <SelectItem value="critical">Crítico</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )} />
                <Button type="button" variant="ghost" size="icon" onClick={() => remove(index)} className="text-destructive"><Trash2 className="h-4 w-4" /></Button>
              </div>
            ))}
          </div>
        </div>
        <DialogFooter><Button type="submit" disabled={form.formState.isSubmitting}>{form.formState.isSubmitting ? "Salvando..." : "Criar"}</Button></DialogFooter>
      </form>
    </Form>
  )
}

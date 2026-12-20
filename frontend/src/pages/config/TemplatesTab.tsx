"use client"

import { Textarea } from "@/components/ui/textarea"
import * as React from "react"
import { useState } from "react"
import {
  Plus,
  Search,
  RefreshCw,
  Eye,
  Edit,
  Trash2,
  ChevronDown,
  Copy,
  FileCode,
  Braces,
} from "lucide-react"
import { useTemplates, useCreateTemplate } from "@/hooks/useQueries"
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

const templateSchema = z.object({
  name: z.string().min(1, "Nome é obrigatório"),
  slug: z.string().min(1, "Slug é obrigatório").regex(/^[a-z0-9-]+$/, "Slug deve conter apenas letras minúsculas, números e hífens"),
  description: z.string().optional(),
  device_type_id: z.string().uuid().optional(),
  content: z.string().min(1, "Conteúdo é obrigatório"),
  variables_schema: z.string().optional(),
  version: z.string().default("1.0"),
  tags: z.array(z.string()).default([]),
})

type TemplateFormData = z.infer<typeof templateSchema>

export function TemplatesTab() {
  const [search, setSearch] = useState("")
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false)

  const { data: templatesData, isLoading, refetch } = useTemplates({ is_active: true })

  const createMutation = useCreateTemplate({
    onSuccess: () => { toast.success("Template criado"); setIsCreateDialogOpen(false); refetch() },
    onError: (e) => toast.error(e.message),
  })

  const handleCreateSubmit = (data: TemplateFormData) => {
    let schema: Record<string, unknown> = {}
    try { schema = data.variables_schema ? JSON.parse(data.variables_schema) : {} } catch { toast.error("Schema de variáveis não é um JSON válido"); return }
    createMutation.mutate({ ...data, device_type_id: data.device_type_id || undefined, variables_schema: schema })
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold">Templates de Configuração</h2>
          <p className="text-sm text-muted-foreground">Templates Jinja2 para geração de configurações</p>
        </div>
        <Dialog open={isCreateDialogOpen} onOpenChange={setIsCreateDialogOpen}>
          <DialogTrigger asChild>
            <Button onClick={() => setIsCreateDialogOpen(true)}><Plus className="h-4 w-4 mr-2" /> Novo Template</Button>
          </DialogTrigger>
          <DialogContent className="max-w-3xl">
            <TemplateForm onSubmit={handleCreateSubmit} title="Novo Template" />
          </DialogContent>
        </Dialog>
      </div>

      <Card>
        <CardContent className="pt-6">
          <div className="flex gap-4">
            <div className="relative flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input placeholder="Buscar templates..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-10" /></div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="pt-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Template</TableHead>
                <TableHead>Tipo Dispositivo</TableHead>
                <TableHead>Versão</TableHead>
                <TableHead>Variáveis</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow><TableCell colSpan={6} className="text-center py-8"><RefreshCw className="h-8 w-8 animate-spin mx-auto text-muted-foreground" /></TableCell></TableRow>
              ) : templatesData?.length === 0 ? (
                <TableRow><TableCell colSpan={6} className="text-center py-8 text-muted-foreground">Nenhum template criado</TableCell></TableRow>
              ) : (
                templatesData?.map((template) => (
                  <TableRow key={template.id}>
                    <TableCell className="font-medium">{template.name}</TableCell>
                    <TableCell>{template.device_type_id || "Genérico"}</TableCell>
                    <TableCell>{template.version}</TableCell>
                    <TableCell>{Object.keys(template.variables_schema || {}).length} variáveis</TableCell>
                    <TableCell><Badge variant={template.is_active ? "success" : "secondary"}>{template.is_active ? "Ativo" : "Inativo"}</Badge></TableCell>
                    <TableCell className="text-right">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="h-8 w-8"><ChevronDown className="h-4 w-4" /></Button></DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuLabel>{template.name}</DropdownMenuLabel>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem><Eye className="h-4 w-4 mr-2" /> Visualizar</DropdownMenuItem>
                          <DropdownMenuItem><Edit className="h-4 w-4 mr-2" /> Editar</DropdownMenuItem>
                          <DropdownMenuItem><Copy className="h-4 w-4 mr-2" /> Duplicar</DropdownMenuItem>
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
    </div>
  )
}

function TemplateForm({ onSubmit, title }: { onSubmit: (data: TemplateFormData) => void; title: string }) {
  const form = useForm<TemplateFormData>({
    resolver: zodResolver(templateSchema),
    defaultValues: { version: "1.0", variables_schema: "{}", tags: [] },
  })

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
        <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField control={form.control} name="name" render={({ field }) => (<FormItem><FormLabel>Nome</FormLabel><FormControl><Input placeholder="ex: MikroTik Firewall Básico" {...field} /></FormControl><FormMessage /></FormItem>)} />
          <FormField control={form.control} name="slug" render={({ field }) => (<FormItem><FormLabel>Slug</FormLabel><FormControl><Input placeholder="ex: mikrotik-firewall-basico" {...field} /></FormControl><FormMessage /></FormItem>)} />
          <FormField control={form.control} name="device_type_id" render={({ field }) => (<FormItem><FormLabel>Tipo de Dispositivo (opcional)</FormLabel><FormControl><Input placeholder="UUID do tipo" {...field} /></FormControl><FormMessage /></FormItem>)} />
          <FormField control={form.control} name="version" render={({ field }) => (<FormItem><FormLabel>Versão</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
        </div>
        <FormField control={form.control} name="description" render={({ field }) => (<FormItem><FormLabel>Descrição</FormLabel><FormControl><Textarea placeholder="Descrição do template..." {...field} /></FormControl><FormMessage /></FormItem>)} />
        <FormField control={form.control} name="content" render={({ field }) => (<FormItem><FormLabel>Conteúdo do Template (Jinja2)</FormLabel><FormControl><Textarea placeholder="{% for interface in interfaces %}interface {{ interface.name }}{% endfor %}" {...field} rows={10} className="font-mono text-sm" /></FormControl><FormMessage /></FormItem>)} />
        <FormField control={form.control} name="variables_schema" render={({ field }) => (<FormItem><FormLabel>Schema de Variáveis (JSON)</FormLabel><FormControl><Textarea placeholder='{"interface_name": "string", "vlan_id": "number"}' {...field} rows={4} className="font-mono text-sm" /></FormControl><FormMessage /></FormItem>)} />
        <DialogFooter><Button type="submit" disabled={form.formState.isSubmitting}>{form.formState.isSubmitting ? "Salvando..." : "Criar Template"}</Button></DialogFooter>
      </form>
    </Form>
  )
}
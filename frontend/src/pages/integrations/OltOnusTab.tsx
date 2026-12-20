"use client"

import { formatDistanceToNow } from "date-fns"
import { Textarea } from "@/components/ui/textarea"
import * as React from "react"
import { useState } from "react"
import { Search, RefreshCw, ChevronDown, Eye, Plus, CheckCircle, XCircle, AlertCircle, Wifi, Signal, Download } from "lucide-react"
import { useOltOnus, useAuthorizeOnu } from "@/hooks/useQueries"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge, BadgeWithDot } from "@/components/ui/badge"
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuLabel } from "@/components/ui/dropdown-menu"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog"
import { Form, FormField, FormItem, FormLabel, FormControl, FormMessage } from "@/components/ui/form"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import { cn } from "@/lib/utils"
import { toast } from "react-hot-toast"

const authorizeOnuSchema = z.object({
  source_id: z.string().uuid(),
  pon_port: z.string().min(1, "Porta PON obrigatória"),
  onu_id: z.number().min(1, "ONU ID obrigatório"),
  serial_number: z.string().min(1, "Serial obrigatório"),
  profile: z.string().min(1, "Profile obrigatório"),
  vlan: z.number().min(1).max(4094, "VLAN inválida"),
  description: z.string().optional(),
})

type AuthorizeOnuFormData = z.infer<typeof authorizeOnuSchema>

export function OltOnusTab() {
  const [search, setSearch] = useState("")
  const [statusFilter, setStatusFilter] = useState("")
  const [authFilter, setAuthFilter] = useState("")
  const [ponFilter, setPonFilter] = useState("")
  const [sourceFilter, setSourceFilter] = useState("")
  const [viewingOnu, setViewingOnu] = useState<any>(null)
  const [authorizeDialogOpen, setAuthorizeDialogOpen] = useState(false)

  const { data: onusData, isLoading, refetch } = useOltOnus("1", {
    status: statusFilter || undefined,
    search: search || undefined,
    limit: 200,
  })

  const authorizeMutation = useAuthorizeOnu({
    onSuccess: () => { toast.success("ONU autorizada"); setAuthorizeDialogOpen(false); refetch() },
    onError: (e) => toast.error(e.message),
  })

  const handleView = (onu: any) => setViewingOnu(onu)
  const handleAuthorize = () => setAuthorizeDialogOpen(true)
  const handleAuthorizeSubmit = (data: AuthorizeOnuFormData) => authorizeMutation.mutate(data)

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div><h3 className="text-lg font-medium">ONUs Autorizadas</h3><p className="text-sm text-muted-foreground">Gerenciamento de ONUs nas OLTs</p></div>
        <div className="flex gap-2"><Button variant="outline" onClick={() => refetch()} disabled={isLoading}><RefreshCw className="h-4 w-4 mr-2" /> Atualizar</Button><Button onClick={handleAuthorize}><Plus className="h-4 w-4 mr-2" /> Autorizar ONU</Button></div>
      </div>

      <Card><CardContent className="pt-6"><div className="flex flex-col sm:flex-row gap-4"><div className="relative flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input placeholder="Buscar por serial, porta..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-10" /></div><Select value={statusFilter} onValueChange={setStatusFilter}><SelectTrigger className="w-[140px]"><SelectValue placeholder="Status" /></SelectTrigger><SelectContent><SelectItem value="">Todos</SelectItem><SelectItem value="online">Online</SelectItem><SelectItem value="offline">Offline</SelectItem><SelectItem value="rogue">Rogue</SelectItem></SelectContent></Select><Select value={authFilter} onValueChange={setAuthFilter}><SelectTrigger className="w-[160px]"><SelectValue placeholder="Auth" /></SelectTrigger><SelectContent><SelectItem value="">Todos</SelectItem><SelectItem value="authorized">Autorizada</SelectItem><SelectItem value="unauthorized">Não Autorizada</SelectItem><SelectItem value="pending">Pendente</SelectItem></SelectContent></Select><Select value={ponFilter} onValueChange={setPonFilter}><SelectTrigger className="w-[140px]"><SelectValue placeholder="Porta PON" /></SelectTrigger><SelectContent><SelectItem value="">Todas</SelectItem></SelectContent></Select></div></CardContent></Card>

      <Card><CardContent className="pt-0"><Table><TableHeader><TableRow><TableHead>PON / ONU</TableHead><TableHead>Serial</TableHead><TableHead>Status</TableHead><TableHead>Auth</TableHead><TableHead>RX Power</TableHead><TableHead>TX Power</TableHead><TableHead>Profile</TableHead><TableHead>VLAN</TableHead><TableHead className="text-right">Ações</TableHead></TableRow></TableHeader><TableBody>{isLoading ? (<TableRow><TableCell colSpan={9} className="text-center py-8"><RefreshCw className="h-8 w-8 animate-spin mx-auto text-muted-foreground" /></TableCell></TableRow>) : onusData?.length === 0 ? (<TableRow><TableCell colSpan={9} className="text-center py-8 text-muted-foreground">Nenhuma ONU encontrada</TableCell></TableRow>) : (onusData?.map((onu) => (<TableRow key={onu.id}><TableCell>{onu.pon_port} / {onu.onu_id}</TableCell><TableCell className="font-mono text-sm">{onu.serial_number}</TableCell><TableCell><BadgeWithDot variant={onu.status === "online" ? "success" : onu.status === "offline" ? "destructive" : "warning"} dot>{onu.status}</BadgeWithDot></TableCell><TableCell><Badge variant={onu.auth_status === "authorized" ? "success" : onu.auth_status === "unauthorized" ? "destructive" : "warning"}>{onu.auth_status}</Badge></TableCell><TableCell>{onu.rx_power ? `${onu.rx_power} dBm` : "—"}</TableCell><TableCell>{onu.tx_power ? `${onu.tx_power} dBm` : "—"}</TableCell><TableCell>{onu.profile_name || "—"}</TableCell><TableCell>{onu.ctag || "—"}</TableCell><TableCell className="text-right"><DropdownMenu><DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="h-8 w-8"><ChevronDown className="h-4 w-4" /></Button></DropdownMenuTrigger><DropdownMenuContent align="end"><DropdownMenuLabel>ONU {onu.serial_number}</DropdownMenuLabel><DropdownMenuSeparator/><DropdownMenuItem onClick={() => handleView(onu)}><Eye className="h-4 w-4 mr-2" /> Ver Detalhes</DropdownMenuItem><DropdownMenuItem onClick={() => {}}><Signal className="h-4 w-4 mr-2" /> Óptica</DropdownMenuItem>{onu.auth_status !== "authorized" && <DropdownMenuItem onClick={() => setAuthorizeDialogOpen(true)}><CheckCircle className="h-4 w-4 mr-2" /> Autorizar</DropdownMenuItem>}{onu.auth_status === "authorized" && <DropdownMenuItem className="text-destructive"><XCircle className="h-4 w-4 mr-2" /> Desautorizar</DropdownMenuItem>}</DropdownMenuContent></DropdownMenu></TableCell></TableRow>)))}</TableBody></Table></CardContent></Card>

      <Dialog open={!!viewingOnu} onOpenChange={open => !open && setViewingOnu(null)}><DialogContent className="max-w-xl"><DialogHeader><DialogTitle>ONU {viewingOnu?.serial_number}</DialogTitle></DialogHeader><div className="space-y-4"><div className="grid gap-4 sm:grid-cols-2"><div><label className="text-xs text-muted-foreground">PON / ONU</label><p>{viewingOnu?.pon_port} / {viewingOnu?.onu_id}</p></div><div><label className="text-xs text-muted-foreground">Serial</label><p className="font-mono">{viewingOnu?.serial_number}</p></div><div><label className="text-xs text-muted-foreground">Status</label><BadgeWithDot variant={viewingOnu?.status === "online" ? "success" : "destructive"} dot>{viewingOnu?.status}</BadgeWithDot></div><div><label className="text-xs text-muted-foreground">Auth</label><Badge variant={viewingOnu?.auth_status === "authorized" ? "success" : "destructive"}>{viewingOnu?.auth_status}</Badge></div><div><label className="text-xs text-muted-foreground">RX Power</label><p>{viewingOnu?.rx_power ? `${viewingOnu.rx_power} dBm` : "—"}</p></div><div><label className="text-xs text-muted-foreground">TX Power</label><p>{viewingOnu?.tx_power ? `${viewingOnu.tx_power} dBm` : "—"}</p></div><div><label className="text-xs text-muted-foreground">Distância</label><p>{viewingOnu?.distance ? `${viewingOnu.distance} km` : "—"}</p></div><div><label className="text-xs text-muted-foreground">Profile</label><p>{viewingOnu?.profile_name}</p></div><div><label className="text-xs text-muted-foreground">VLAN</label><p>CTAG: {viewingOnu?.ctag} / STAG: {viewingOnu?.stag}</p></div><div><label className="text-xs text-muted-foreground">Último Online</label><p>{viewingOnu?.last_online ? formatDistanceToNow(new Date(viewingOnu.last_online), { addSuffix: true }) : "—"}</p></div></div></div><DialogFooter><Button variant="outline" onClick={() => setViewingOnu(null)}>Fechar</Button></DialogFooter></DialogContent></Dialog>

      <Dialog open={authorizeDialogOpen} onOpenChange={setAuthorizeDialogOpen}><DialogContent><DialogHeader><DialogTitle>Autorizar ONU</DialogTitle></DialogHeader><AuthorizeOnuForm onSubmit={handleAuthorizeSubmit} /><DialogFooter><Button variant="outline" onClick={() => setAuthorizeDialogOpen(false)}>Cancelar</Button><Button onClick={() => {}} disabled={authorizeMutation.isPending}>{authorizeMutation.isPending ? "Autorizando..." : "Autorizar"}</Button></DialogFooter></DialogContent></Dialog>
    </div>
  )
}

function AuthorizeOnuForm({ onSubmit }: { onSubmit: (data: AuthorizeOnuFormData) => void }) {
  const form = useForm<AuthorizeOnuFormData>({
    resolver: zodResolver(authorizeOnuSchema),
    defaultValues: { source_id: "1", pon_port: "", onu_id: 1, serial_number: "", profile: "", vlan: 100 },
  })

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField control={form.control} name="source_id" render={({ field }) => (<FormItem><FormLabel>OLT (Source)</FormLabel><Select onValueChange={field.onChange} defaultValue={field.value}><FormControl><SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger></FormControl><SelectContent><SelectItem value="1">OLT Huawei Principal</SelectItem></SelectContent></Select><FormMessage /></FormItem>)} />
          <FormField control={form.control} name="pon_port" render={({ field }) => (<FormItem><FormLabel>Porta PON</FormLabel><FormControl><Input placeholder="ex: 0/1/1" {...field} /></FormControl><FormMessage /></FormItem>)} />
          <FormField control={form.control} name="onu_id" render={({ field }) => (<FormItem><FormLabel>ONU ID</FormLabel><FormControl><Input type="number" min="1" max="128" {...field} /></FormControl><FormMessage /></FormItem>)} />
          <FormField control={form.control} name="serial_number" render={({ field }) => (<FormItem><FormLabel>Serial Number</FormLabel><FormControl><Input placeholder="ex: HWT12345678" {...field} /></FormControl><FormMessage /></FormItem>)} />
          <FormField control={form.control} name="profile" render={({ field }) => (<FormItem><FormLabel>Profile</FormLabel><FormControl><Input placeholder="ex: profile-1g" {...field} /></FormControl><FormMessage /></FormItem>)} />
          <FormField control={form.control} name="vlan" render={({ field }) => (<FormItem><FormLabel>VLAN (CTAG)</FormLabel><FormControl><Input type="number" min="1" max="4094" {...field} /></FormControl><FormMessage /></FormItem>)} />
        </div>
        <FormField control={form.control} name="description" render={({ field }) => (<FormItem><FormLabel>Descrição (opcional)</FormLabel><FormControl><Textarea placeholder="Descrição..." {...field} /></FormControl><FormMessage /></FormItem>)} />
      </form>
    </Form>
  )
}
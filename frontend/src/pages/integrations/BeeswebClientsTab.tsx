"use client"

import { formatDistanceToNow } from "date-fns"
import * as React from "react"
import { useState } from "react"
import {
  Search,
  RefreshCw,
  Phone,
  Mail,
  MapPin,
  Wifi,
  Server,
  AlertCircle,
  CheckCircle,
  XCircle,
  ChevronDown,
  Eye,
  Edit,
  Trash2,
  CreditCard,
  Globe,
} from "lucide-react"
import { useBeeswebClients } from "@/hooks/useQueries"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge, BadgeWithDot } from "@/components/ui/badge"
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuLabel } from "@/components/ui/dropdown-menu"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog"
import { cn } from "@/lib/utils"

export function BeeswebClientsTab() {
  const [search, setSearch] = useState("")
  const [statusFilter, setStatusFilter] = useState("")
  const [sourceFilter, setSourceFilter] = useState("")
  const [viewingClient, setViewingClient] = useState<any>(null)

  const { data: clientsData, isLoading, refetch } = useBeeswebClients("1", {
    status: statusFilter || undefined,
    search: search || undefined,
    limit: 100,
  })

  const handleView = (client: any) => setViewingClient(client)

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h3 className="text-lg font-medium">Clientes Beesweb</h3>
          <p className="text-sm text-muted-foreground">Lista de clientes sincronizados do Beesweb</p>
        </div>
        <Button variant="outline" onClick={() => refetch()} disabled={isLoading}><RefreshCw className="h-4 w-4 mr-2" /> Atualizar</Button>
      </div>

      <Card>
        <CardContent className="pt-6">
          <div className="flex flex-col sm:flex-row gap-4">
            <div className="relative flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input placeholder="Buscar por nome, login, ONU..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-10" /></div>
            <Select value={statusFilter} onValueChange={setStatusFilter}><SelectTrigger className="w-[160px]"><SelectValue placeholder="Status" /></SelectTrigger><SelectContent><SelectItem value="">Todos</SelectItem><SelectItem value="online">Online</SelectItem><SelectItem value="offline">Offline</SelectItem><SelectItem value="blocked">Bloqueado</SelectItem><SelectItem value="pending">Pendente</SelectItem></SelectContent></Select>
            <Select value={sourceFilter} onValueChange={setSourceFilter}><SelectTrigger className="w-[160px]"><SelectValue placeholder="Fonte" /></SelectTrigger><SelectContent><SelectItem value="">Todas</SelectItem></SelectContent></Select>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="pt-0">
          <Table>
            <TableHeader><TableRow><TableHead>Cliente</TableHead><TableHead>Login PPPoE</TableHead><TableHead>Plano</TableHead><TableHead>Status</TableHead><TableHead>ONU</TableHead><TableHead>Último Sync</TableHead><TableHead className="text-right">Ações</TableHead></TableRow></TableHeader>
            <TableBody>
              {isLoading ? (<TableRow><TableCell colSpan={7} className="text-center py-8"><RefreshCw className="h-8 w-8 animate-spin mx-auto text-muted-foreground" /></TableCell></TableRow>) : clientsData?.length === 0 ? (<TableRow><TableCell colSpan={7} className="text-center py-8 text-muted-foreground">Nenhum cliente encontrado</TableCell></TableRow>) : (clientsData?.map((client) => (
                <TableRow key={client.id}>
                  <TableCell className="font-medium">{client.name || "—"}</TableCell>
                  <TableCell className="font-mono text-sm">{client.pppoe_username || "—"}</TableCell>
                  <TableCell>{client.plan_name || "—"}</TableCell>
                  <TableCell><BadgeWithDot variant={client.connection_status === "online" ? "success" : client.connection_status === "offline" ? "destructive" : "warning"} dot>{client.connection_status || "—"}</BadgeWithDot></TableCell>
                  <TableCell className="font-mono text-sm">{client.onu_serial || "—"}</TableCell>
                  <TableCell>{client.last_sync ? formatDistanceToNow(new Date(client.last_sync), { addSuffix: true }) : "Nunca"}</TableCell>
                  <TableCell className="text-right"><DropdownMenu><DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="h-8 w-8"><ChevronDown className="h-4 w-4" /></Button></DropdownMenuTrigger><DropdownMenuContent align="end"><DropdownMenuLabel>{client.name || client.pppoe_username}</DropdownMenuLabel><DropdownMenuSeparator/><DropdownMenuItem onClick={() => handleView(client)}><Eye className="h-4 w-4 mr-2" /> Ver Detalhes</DropdownMenuItem></DropdownMenuContent></DropdownMenu></TableCell>
                </TableRow>
              )))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Dialog open={!!viewingClient} onOpenChange={open => !open && setViewingClient(null)}>
        <DialogContent className="max-w-2xl max-h-[80vh]"><DialogHeader><DialogTitle>{viewingClient?.name || viewingClient?.pppoe_username}</DialogTitle></DialogHeader>
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div><label className="text-xs text-muted-foreground">Nome</label><p>{viewingClient?.name}</p></div>
            <div><label className="text-xs text-muted-foreground">Documento</label><p>{viewingClient?.document}</p></div>
            <div><label className="text-xs text-muted-foreground">Email</label><p>{viewingClient?.email}</p></div>
            <div><label className="text-xs text-muted-foreground">Telefone</label><p>{viewingClient?.phone}</p></div>
            <div><label className="text-xs text-muted-foreground">Login PPPoE</label><p className="font-mono">{viewingClient?.pppoe_username}</p></div>
            <div><label className="text-xs text-muted-foreground">Plano</label><p>{viewingClient?.plan_name} ({viewingClient?.plan_speed_down ? `${viewingClient.plan_speed_down / 1000000} Mbps` : "—"})</p></div>
            <div><label className="text-xs text-muted-foreground">Status Conexão</label><BadgeWithDot variant={viewingClient?.connection_status === "online" ? "success" : "destructive"} dot>{viewingClient?.connection_status}</BadgeWithDot></div>
            <div><label className="text-xs text-muted-foreground">ONU Serial</label><p className="font-mono">{viewingClient?.onu_serial}</p></div>
            <div><label className="text-xs text-muted-foreground">CTO/Porta</label><p>{viewingClient?.cto_id} / {viewingClient?.cto_port}</p></div>
            <div><label className="text-xs text-muted-foreground">Endereço</label><p>{viewingClient?.address}, {viewingClient?.city}/{viewingClient?.state}</p></div>
            <div><label className="text-xs text-muted-foreground">Faturas Pendentes</label><Badge variant={viewingClient?.has_pending_invoice ? "destructive" : "success"}>{viewingClient?.has_pending_invoice ? "Sim" : "Não"}</Badge></div>
          </div>
        </div>
        <DialogFooter><Button variant="outline" onClick={() => setViewingClient(null)}>Fechar</Button></DialogFooter>
      </DialogContent>
      </Dialog>
    </div>
  )
}
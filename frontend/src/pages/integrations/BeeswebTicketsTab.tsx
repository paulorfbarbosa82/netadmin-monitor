"use client"

import * as React from "react"
import { useState } from "react"
import { Search, RefreshCw, FileText, AlertCircle, CheckCircle, XCircle, ChevronDown, Eye, Clock, Hash, User, Tag } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog"
import { formatDistanceToNow } from "date-fns"

export function BeeswebTicketsTab() {
  const [search, setSearch] = useState("")
  const [statusFilter, setStatusFilter] = useState("")
  const [categoryFilter, setCategoryFilter] = useState("")
  const [viewingTicket, setViewingTicket] = useState<any>(null)

  const handleView = (ticket: any) => setViewingTicket(ticket)

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div><h3 className="text-lg font-medium">Tickets Beesweb</h3><p className="text-sm text-muted-foreground">Ordens de serviço e chamados</p></div>
        <Button variant="outline"><RefreshCw className="h-4 w-4 mr-2" /> Atualizar</Button>
      </div>
      <Card><CardContent className="pt-6"><div className="flex flex-col sm:flex-row gap-4"><div className="relative flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input placeholder="Buscar tickets..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-10" /></div><Select value={statusFilter} onValueChange={setStatusFilter}><SelectTrigger className="w-[160px]"><SelectValue placeholder="Status" /></SelectTrigger><SelectContent><SelectItem value="">Todos</SelectItem><SelectItem value="aberto">Aberto</SelectItem><SelectItem value="em_andamento">Em Andamento</SelectItem><SelectItem value="resolvido">Resolvido</SelectItem><SelectItem value="fechado">Fechado</SelectItem></SelectContent></Select><Select value={categoryFilter} onValueChange={setCategoryFilter}><SelectTrigger className="w-[160px]"><SelectValue placeholder="Categoria" /></SelectTrigger><SelectContent><SelectItem value="">Todas</SelectItem><SelectItem value="instalacao">Instalação</SelectItem><SelectItem value="suporte">Suporte</SelectItem><SelectItem value="financeiro">Financeiro</SelectItem><SelectItem value="outros">Outros</SelectItem></SelectContent></Select></div></CardContent></Card>
      <Card><CardContent className="pt-0"><Table><TableHeader><TableRow><TableHead>#</TableHead><TableHead>Cliente</TableHead><TableHead>Categoria</TableHead><TableHead>Prioridade</TableHead><TableHead>Assunto</TableHead><TableHead>Status</TableHead><TableHead>Criado</TableHead><TableHead className="text-right">Ações</TableHead></TableRow></TableHeader><TableBody><TableRow><TableCell colSpan={8} className="text-center py-8 text-muted-foreground">Nenhum ticket encontrado. Configure a integração Beesweb.</TableCell></TableRow></TableBody></Table></CardContent></Card>
      <Dialog open={!!viewingTicket} onOpenChange={open => !open && setViewingTicket(null)}><DialogContent className="max-w-2xl"><DialogHeader><DialogTitle>Ticket #{viewingTicket?.id}</DialogTitle></DialogHeader><div className="space-y-4"><div className="grid gap-4 sm:grid-cols-2"><div><label className="text-xs text-muted-foreground">Cliente</label><p>{viewingTicket?.client_name}</p></div><div><label className="text-xs text-muted-foreground">Categoria</label><Badge variant="secondary">{viewingTicket?.category}</Badge></div><div><label className="text-xs text-muted-foreground">Prioridade</label><Badge variant={viewingTicket?.priority === "alta" ? "destructive" : viewingTicket?.priority === "media" ? "warning" : "secondary"}>{viewingTicket?.priority}</Badge></div><div><label className="text-xs text-muted-foreground">Status</label><Badge variant={viewingTicket?.status === "resolvido" ? "success" : "warning"}>{viewingTicket?.status}</Badge></div><div><label className="text-xs text-muted-foreground">Responsável</label><p>{viewingTicket?.responsible_name}</p></div><div><label className="text-xs text-muted-foreground">Criado</label><p>{viewingTicket?.created_at ? formatDistanceToNow(new Date(viewingTicket.created_at), { addSuffix: true }) : "—"}</p></div></div><div className="border-t pt-4"><h4 className="font-medium mb-2">Mensagem</h4><p className="whitespace-pre-wrap">{viewingTicket?.message}</p></div></div><DialogFooter><Button variant="outline" onClick={() => setViewingTicket(null)}>Fechar</Button></DialogFooter></DialogContent></Dialog>
    </div>
  )
}
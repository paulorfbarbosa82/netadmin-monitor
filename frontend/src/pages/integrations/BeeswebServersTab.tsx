"use client"

import { formatDistanceToNow } from "date-fns"
import * as React from "react"
import { useState } from "react"
import { Search, RefreshCw, Wifi, Server, CheckCircle, XCircle, ChevronDown, Eye, Plug, Zap, Database, Settings } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge, BadgeWithDot } from "@/components/ui/badge"
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog"

export function BeeswebServersTab() {
  const [search, setSearch] = useState("")
  const [statusFilter, setStatusFilter] = useState("")
  const [viewingServer, setViewingServer] = useState<any>(null)

  const handleView = (server: any) => setViewingServer(server)

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div><h3 className="text-lg font-medium">Servidores MikroTik (Beesweb)</h3><p className="text-sm text-muted-foreground">Status de sincronização dos servidores</p></div>
        <Button variant="outline"><RefreshCw className="h-4 w-4 mr-2" /> Atualizar</Button>
      </div>
      <Card><CardContent className="pt-6"><div className="flex flex-col sm:flex-row gap-4"><div className="relative flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input placeholder="Buscar servidores..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-10" /></div><Select value={statusFilter} onValueChange={setStatusFilter}><SelectTrigger className="w-[160px]"><SelectValue placeholder="Status" /></SelectTrigger><SelectContent><SelectItem value="">Todos</SelectItem><SelectItem value="connected">Conectado</SelectItem><SelectItem value="disconnected">Desconectado</SelectItem></SelectContent></Select></div></CardContent></Card>
      <Card><CardContent className="pt-0"><Table><TableHeader><TableRow><TableHead>Servidor</TableHead><TableHead>IP</TableHead><TableHead>Versão</TableHead><TableHead>Status</TableHead><TableHead>Último Sync</TableHead><TableHead className="text-right">Ações</TableHead></TableRow></TableHeader><TableBody><TableRow><TableCell colSpan={6} className="text-center py-8 text-muted-foreground">Nenhum servidor configurado no Beesweb</TableCell></TableRow></TableBody></Table></CardContent></Card>
      <Dialog open={!!viewingServer} onOpenChange={open => !open && setViewingServer(null)}><DialogContent className="max-w-xl"><DialogHeader><DialogTitle>{viewingServer?.name}</DialogTitle></DialogHeader><div className="space-y-4"><div className="grid gap-4 sm:grid-cols-2"><div><label className="text-xs text-muted-foreground">IP</label><p>{viewingServer?.ip}</p></div><div><label className="text-xs text-muted-foreground">Porta API</label><p>{viewingServer?.api_port}</p></div><div><label className="text-xs text-muted-foreground">Versão</label><p>{viewingServer?.mikrotik_version}</p></div><div><label className="text-xs text-muted-foreground">Status</label><BadgeWithDot variant={viewingServer?.status === "connected" ? "success" : "destructive"} dot>{viewingServer?.status}</BadgeWithDot></div><div><label className="text-xs text-muted-foreground">Último Sync</label><p>{viewingServer?.last_sync ? formatDistanceToNow(new Date(viewingServer.last_sync), { addSuffix: true }) : "Nunca"}</p></div></div></div><DialogFooter><Button variant="outline" onClick={() => setViewingServer(null)}>Fechar</Button></DialogFooter></DialogContent></Dialog>
    </div>
  )
}
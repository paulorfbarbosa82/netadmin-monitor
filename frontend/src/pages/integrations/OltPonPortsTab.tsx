"use client"

import * as React from "react"
import { useState } from "react"
import { Search, RefreshCw, ChevronDown, Eye, Wifi, Signal, AlertCircle, CheckCircle } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge, BadgeWithDot } from "@/components/ui/badge"
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog"

export function OltPonPortsTab() {
  const [search, setSearch] = useState("")
  const [statusFilter, setStatusFilter] = useState("")
  const [viewingPort, setViewingPort] = useState<any>(null)

  const handleView = (port: any) => setViewingPort(port)

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div><h3 className="text-lg font-medium">Portas PON</h3><p className="text-sm text-muted-foreground">Status das portas PON das OLTs</p></div>
        <Button variant="outline"><RefreshCw className="h-4 w-4 mr-2" /> Atualizar</Button>
      </div>
      <Card><CardContent className="pt-6"><div className="flex flex-col sm:flex-row gap-4"><div className="relative flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input placeholder="Buscar portas..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-10" /></div><Select value={statusFilter} onValueChange={setStatusFilter}><SelectTrigger className="w-[140px]"><SelectValue placeholder="Status" /></SelectTrigger><SelectContent><SelectItem value="">Todos</SelectItem><SelectItem value="up">Up</SelectItem><SelectItem value="down">Down</SelectItem></SelectContent></Select></div></CardContent></Card>
      <Card><CardContent className="pt-0"><Table><TableHeader><TableRow><TableHead>Porta</TableHead><TableHead>Status</TableHead><TableHead>ONUs</TableHead><TableHead>Online</TableHead><TableHead>Offline</TableHead><TableHead>RX Power</TableHead><TableHead>TX Power</TableHead><TableHead className="text-right">Ações</TableHead></TableRow></TableHeader><TableBody><TableRow><TableCell colSpan={8} className="text-center py-8 text-muted-foreground">Nenhuma porta PON configurada</TableCell></TableRow></TableBody></Table></CardContent></Card>
      <Dialog open={!!viewingPort} onOpenChange={open => !open && setViewingPort(null)}><DialogContent className="max-w-xl"><DialogHeader><DialogTitle>Porta {viewingPort?.port}</DialogTitle></DialogHeader><div className="space-y-4"><div className="grid gap-4 sm:grid-cols-2"><div><label className="text-xs text-muted-foreground">Status</label><BadgeWithDot variant={viewingPort?.status === "up" ? "success" : "destructive"} dot>{viewingPort?.status}</BadgeWithDot></div><div><label className="text-xs text-muted-foreground">ONUs Total</label><p>{viewingPort?.onu_count}</p></div><div><label className="text-xs text-muted-foreground">Online</label><Badge variant="success">{viewingPort?.online_count}</Badge></div><div><label className="text-xs text-muted-foreground">Offline</label><Badge variant="destructive">{viewingPort?.offline_count}</Badge></div><div><label className="text-xs text-muted-foreground">RX Power</label><p>{viewingPort?.rx_power ? `${viewingPort.rx_power} dBm` : "—"}</p></div><div><label className="text-xs text-muted-foreground">TX Power</label><p>{viewingPort?.tx_power ? `${viewingPort.tx_power} dBm` : "—"}</p></div></div></div><DialogFooter><Button variant="outline" onClick={() => setViewingPort(null)}>Fechar</Button></DialogFooter></DialogContent></Dialog>
    </div>
  )
}
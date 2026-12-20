"use client"

import * as React from "react"
import { useState } from "react"
import { Search, RefreshCw, Wifi, User, Activity, Download, ChevronDown, Eye, Filter, X } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge, BadgeWithDot } from "@/components/ui/badge"
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog"

export function MikrotikSessionsTab() {
  const [search, setSearch] = useState("")
  const [serviceFilter, setServiceFilter] = useState("")
  const [deviceFilter, setDeviceFilter] = useState("")
  const [viewingSession, setViewingSession] = useState<any>(null)

  const handleView = (session: any) => setViewingSession(session)

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div><h3 className="text-lg font-medium">Sessões PPPoE / Hotspot</h3><p className="text-sm text-muted-foreground">Sessões ativas nos concentradores MikroTik</p></div>
        <Button variant="outline"><RefreshCw className="h-4 w-4 mr-2" /> Atualizar</Button>
      </div>
      <Card><CardContent className="pt-6"><div className="flex flex-col sm:flex-row gap-4"><div className="relative flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input placeholder="Buscar por usuário, IP, MAC..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-10" /></div><Select value={serviceFilter} onValueChange={setServiceFilter}><SelectTrigger className="w-[140px]"><SelectValue placeholder="Serviço" /></SelectTrigger><SelectContent><SelectItem value="">Todos</SelectItem><SelectItem value="pppoe">PPPoE</SelectItem><SelectItem value="hotspot">Hotspot</SelectItem><SelectItem value="pptp">PPTP</SelectItem><SelectItem value="l2tp">L2TP</SelectItem></SelectContent></Select><Select value={deviceFilter} onValueChange={setDeviceFilter}><SelectTrigger className="w-[180px]"><SelectValue placeholder="Dispositivo" /></SelectTrigger><SelectContent><SelectItem value="">Todos</SelectItem></SelectContent></Select></div></CardContent></Card>
      <Card><CardContent className="pt-0"><Table><TableHeader><TableRow><TableHead>Usuário</TableHead><TableHead>Serviço</TableHead><TableHead>IP</TableHead><TableHead>Caller ID</TableHead><TableHead>Interface</TableHead><TableHead>Uptime</TableHead><TableHead>Tráfego</TableHead><TableHead className="text-right">Ações</TableHead></TableRow></TableHeader><TableBody><TableRow><TableCell colSpan={8} className="text-center py-8 text-muted-foreground">Nenhuma sessão ativa. Configure a integração MikroTik.</TableCell></TableRow></TableBody></Table></CardContent></Card>
      <Dialog open={!!viewingSession} onOpenChange={open => !open && setViewingSession(null)}><DialogContent className="max-w-xl"><DialogHeader><DialogTitle>Sessão: {viewingSession?.username}</DialogTitle></DialogHeader><div className="space-y-4"><div className="grid gap-4 sm:grid-cols-2"><div><label className="text-xs text-muted-foreground">Serviço</label><Badge variant="secondary">{viewingSession?.service}</Badge></div><div><label className="text-xs text-muted-foreground">IP</label><p>{viewingSession?.ip}</p></div><div><label className="text-xs text-muted-foreground">Caller ID</label><p className="font-mono">{viewingSession?.caller_id}</p></div><div><label className="text-xs text-muted-foreground">Interface</label><p>{viewingSession?.interface_name}</p></div><div><label className="text-xs text-muted-foreground">Uptime</label><p>{viewingSession?.uptime}</p></div><div><label className="text-xs text-muted-foreground">Idle Time</label><p>{viewingSession?.idle_time}</p></div><div><label className="text-xs text-muted-foreground">RX</label><p>{viewingSession?.bytes_in} bytes</p></div><div><label className="text-xs text-muted-foreground">TX</label><p>{viewingSession?.bytes_out} bytes</p></div><div><label className="text-xs text-muted-foreground">Rate Limit</label><p>Down: {viewingSession?.rate_limit_down} / Up: {viewingSession?.rate_limit_up}</p></div></div></div><DialogFooter><Button variant="outline" onClick={() => setViewingSession(null)}>Fechar</Button></DialogFooter></DialogContent></Dialog>
    </div>
  )
}
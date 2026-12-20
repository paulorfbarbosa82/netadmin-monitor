"use client"

import * as React from "react"
import { useState } from "react"
import { Search, RefreshCw, Wifi, ChevronDown, Eye, Download, Link2 } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge, BadgeWithDot } from "@/components/ui/badge"
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog"

export function MikrotikInterfacesTab() {
  const [search, setSearch] = useState("")
  const [typeFilter, setTypeFilter] = useState("")
  const [deviceFilter, setDeviceFilter] = useState("")
  const [viewingInterface, setViewingInterface] = useState<any>(null)

  const handleView = (iface: any) => setViewingInterface(iface)

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div><h3 className="text-lg font-medium">Interfaces MikroTik</h3><p className="text-sm text-muted-foreground">Interfaces sincronizadas dos dispositivos</p></div>
        <Button variant="outline"><RefreshCw className="h-4 w-4 mr-2" /> Atualizar</Button>
      </div>
      <Card><CardContent className="pt-6"><div className="flex flex-col sm:flex-row gap-4"><div className="relative flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input placeholder="Buscar interfaces..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-10" /></div><Select value={typeFilter} onValueChange={setTypeFilter}><SelectTrigger className="w-[140px]"><SelectValue placeholder="Tipo" /></SelectTrigger><SelectContent><SelectItem value="">Todos</SelectItem><SelectItem value="ethernet">Ethernet</SelectItem><SelectItem value="sfp">SFP</SelectItem><SelectItem value="vlan">VLAN</SelectItem><SelectItem value="bridge">Bridge</SelectItem><SelectItem value="wireless">Wireless</SelectItem></SelectContent></Select><Select value={deviceFilter} onValueChange={setDeviceFilter}><SelectTrigger className="w-[180px]"><SelectValue placeholder="Dispositivo" /></SelectTrigger><SelectContent><SelectItem value="">Todos</SelectItem></SelectContent></Select></div></CardContent></Card>
      <Card><CardContent className="pt-0"><Table><TableHeader><TableRow><TableHead>Interface</TableHead><TableHead>Dispositivo</TableHead><TableHead>Tipo</TableHead><TableHead>Status</TableHead><TableHead>MAC</TableHead><TableHead>MTU</TableHead><TableHead>Velocidade</TableHead><TableHead className="text-right">Ações</TableHead></TableRow></TableHeader><TableBody><TableRow><TableCell colSpan={8} className="text-center py-8 text-muted-foreground">Nenhuma interface sincronizada. Configure a integração MikroTik.</TableCell></TableRow></TableBody></Table></CardContent></Card>
      <Dialog open={!!viewingInterface} onOpenChange={open => !open && setViewingInterface(null)}><DialogContent className="max-w-xl"><DialogHeader><DialogTitle>{viewingInterface?.name}</DialogTitle></DialogHeader><div className="space-y-4"><div className="grid gap-4 sm:grid-cols-2"><div><label className="text-xs text-muted-foreground">Dispositivo</label><p>{viewingInterface?.device_name}</p></div><div><label className="text-xs text-muted-foreground">Tipo</label><Badge variant="secondary">{viewingInterface?.type}</Badge></div><div><label className="text-xs text-muted-foreground">Status</label><BadgeWithDot variant={viewingInterface?.enabled ? "success" : "secondary"} dot>{viewingInterface?.enabled ? "Up" : "Down"}</BadgeWithDot></div><div><label className="text-xs text-muted-foreground">MAC</label><p className="font-mono">{viewingInterface?.mac_address}</p></div><div><label className="text-xs text-muted-foreground">MTU</label><p>{viewingInterface?.mtu}</p></div><div><label className="text-xs text-muted-foreground">Velocidade</label><p>{viewingInterface?.speed}</p></div><div><label className="text-xs text-muted-foreground">Descrição</label><p>{viewingInterface?.description}</p></div></div></div><DialogFooter><Button variant="outline" onClick={() => setViewingInterface(null)}>Fechar</Button></DialogFooter></DialogContent></Dialog>
    </div>
  )
}
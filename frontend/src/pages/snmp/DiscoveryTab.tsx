import { useEffect, useMemo, useState } from "react"
import { Download, Play, Trash2 } from "lucide-react"
import { toast } from "react-hot-toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Checkbox } from "@/components/ui/checkbox"
import { Progress } from "@/components/ui/progress"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { SitesManager } from "@/components/CatalogManager"
import {
  useSnmpProfiles, useSnmpScans, useDiscovered, useStartScan, useDeleteScan, useImportDiscovered, useIgnoreDiscovered, useSites,
} from "@/hooks/useQueries"
import type { DiscoveredDevice, DiscoveryScan } from "@/lib/api"

const ROLES: Record<string, string> = {
  router: "Roteador", switch: "Switch", firewall: "Firewall", olt: "OLT", access_point: "Access Point",
  server: "Servidor", load_balancer: "Load Balancer", controller: "Controlador", other: "Outro",
}
const STATUS: Record<DiscoveryScan["status"], string> = { pending: "Na fila", running: "Em andamento", completed: "Concluída", failed: "Falhou" }
const fmtUptime = (s?: number | null) => (s == null ? "—" : `${Math.floor(s / 86400)}d ${Math.floor((s % 86400) / 3600)}h`)

export function DiscoveryTab() {
  const { data: profiles = [] } = useSnmpProfiles()
  const { data: scans = [] } = useSnmpScans()
  const [targets, setTargets] = useState("")
  const [name, setName] = useState("")
  const [selectedProfiles, setSelectedProfiles] = useState<string[]>([])
  const [scanId, setScanId] = useState<string | undefined>()
  const [picked, setPicked] = useState<string[]>([])
  const [importOpen, setImportOpen] = useState(false)

  const scan = scans.find(s => s.id === scanId)
  const running = scan?.status === "running" || scan?.status === "pending"
  const { data: found = [] } = useDiscovered(scanId, running)

  useEffect(() => { if (!scanId && scans.length) setScanId(scans[0].id) }, [scans, scanId])
  useEffect(() => { if (selectedProfiles.length === 0 && profiles.length) setSelectedProfiles([profiles[0].id]) }, [profiles])  // eslint-disable-line
  useEffect(() => setPicked([]), [scanId])

  const start = useStartScan({
    onSuccess: s => { setScanId(s.id); toast.success(`Varredura iniciada em ${s.total_hosts} endereço(s)`) },
    onError: e => toast.error(e.message),
  })
  const delScan = useDeleteScan({ onSuccess: () => { setScanId(undefined); toast.success("Varredura removida") }, onError: e => toast.error(e.message) })
  const ignore = useIgnoreDiscovered({ onSuccess: () => setPicked([]), onError: e => toast.error(e.message) })

  const selectable = useMemo(() => found.filter(d => d.status === "new"), [found])
  const toggle = (id: string) => setPicked(p => (p.includes(id) ? p.filter(x => x !== id) : [...p, id]))
  const pct = scan && scan.total_hosts ? Math.round((scan.scanned_hosts / scan.total_hosts) * 100) : 0
  const profileName = (id?: string | null) => profiles.find(p => p.id === id)?.name ?? "—"

  const toggleProfile = (id: string) => setSelectedProfiles(p => (p.includes(id) ? p.filter(x => x !== id) : [...p, id]))

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader><CardTitle>Nova varredura</CardTitle></CardHeader>
        <CardContent>
          <form className="space-y-4" onSubmit={e => {
            e.preventDefault()
            start.mutate({ name: name.trim() || undefined, targets: targets.trim(), profile_ids: selectedProfiles })
          }}>
            <div className="grid gap-4 md:grid-cols-3">
              <div className="space-y-2 md:col-span-2">
                <Label>Alvos</Label>
                <Input value={targets} onChange={e => setTargets(e.target.value)}
                  placeholder="10.0.0.0/24, 10.0.1.1-50, 192.168.0.1  (até 4096 endereços)" />
              </div>
              <div className="space-y-2"><Label>Nome (opcional)</Label>
                <Input value={name} onChange={e => setName(e.target.value)} placeholder="ex: POP Centro" /></div>
            </div>
            <div className="space-y-2">
              <Label>Communities a tentar (na ordem em que forem marcadas; para cada IP, a primeira que responder é usada)</Label>
              {profiles.length === 0
                ? <p className="text-sm text-muted-foreground">Cadastre uma community na aba "Communities" primeiro.</p>
                : <div className="flex flex-wrap gap-4">
                    {profiles.map(p => (
                      <label key={p.id} className="flex items-center gap-2 text-sm cursor-pointer">
                        <Checkbox checked={selectedProfiles.includes(p.id)} onCheckedChange={() => toggleProfile(p.id)} />
                        {p.name} <span className="text-muted-foreground">({p.version}, :{p.port})</span>
                      </label>
                    ))}
                  </div>}
            </div>
            <Button type="submit" disabled={!targets.trim() || selectedProfiles.length === 0 || start.isPending}>
              <Play className="h-4 w-4 mr-1" /> {start.isPending ? "Iniciando..." : "Iniciar varredura"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-4">
          <CardTitle>Resultados</CardTitle>
          <div className="flex items-center gap-2">
            <Select value={scanId ?? ""} onValueChange={setScanId}>
              <SelectTrigger className="w-72"><SelectValue placeholder="Nenhuma varredura ainda" /></SelectTrigger>
              <SelectContent>
                {scans.map(s => (
                  <SelectItem key={s.id} value={s.id}>
                    {(s.name || s.targets).slice(0, 28)} — {new Date(s.created_at).toLocaleString("pt-BR")}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {scan && !running && (
              <Button size="icon" variant="ghost" title="Excluir varredura" className="text-destructive"
                onClick={() => { if (confirm("Excluir esta varredura e seus resultados?")) delScan.mutate(scan.id) }}><Trash2 className="h-4 w-4" /></Button>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {scan && (
            <div className="space-y-1">
              <div className="flex justify-between text-sm">
                <span><Badge variant={scan.status === "failed" ? "destructive" : "secondary"}>{STATUS[scan.status]}</Badge>{" "}
                  {scan.scanned_hosts}/{scan.total_hosts} verificados • <b>{scan.found_hosts}</b> encontrado(s)</span>
                <span className="text-muted-foreground">{pct}%</span>
              </div>
              <Progress value={pct} />
              {scan.error && <p className="text-sm text-destructive">{scan.error}</p>}
            </div>
          )}
          {scan && !running && found.length === 0 && scan.status === "completed" && (
            <p className="text-sm text-muted-foreground py-4 text-center">
              Nenhum equipamento respondeu. Confira a community, a versão do SNMP e se o equipamento permite consultas do IP deste servidor.
            </p>
          )}
          {found.length > 0 && (
            <>
              <div className="flex items-center justify-between">
                <span className="text-sm text-muted-foreground">{picked.length} selecionado(s)</span>
                <div className="space-x-2">
                  <Button size="sm" variant="ghost" disabled={picked.length === 0} onClick={() => ignore.mutate({ ids: picked, ignored: true })}>Ignorar</Button>
                  <Button size="sm" disabled={picked.length === 0} onClick={() => setImportOpen(true)}>
                    <Download className="h-4 w-4 mr-1" /> Importar para o inventário
                  </Button>
                </div>
              </div>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-10">
                      <Checkbox checked={selectable.length > 0 && picked.length === selectable.length}
                        onCheckedChange={c => setPicked(c ? selectable.map(d => d.id) : [])} aria-label="Selecionar todos" />
                    </TableHead>
                    <TableHead>IP</TableHead><TableHead>Nome</TableHead><TableHead>Fabricante</TableHead>
                    <TableHead>Função sugerida</TableHead><TableHead>Uptime</TableHead><TableHead>Community</TableHead><TableHead>Situação</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {found.map(d => <ResultRow key={d.id} d={d} checked={picked.includes(d.id)} onToggle={toggle} profile={profileName(d.profile_id)} />)}
                </TableBody>
              </Table>
            </>
          )}
        </CardContent>
      </Card>
      {importOpen && <ImportDialog ids={picked} onClose={() => setImportOpen(false)} onDone={() => { setImportOpen(false); setPicked([]) }} />}
    </div>
  )
}

function ResultRow({ d, checked, onToggle, profile }: { d: DiscoveredDevice; checked: boolean; onToggle: (id: string) => void; profile: string }) {
  const label = { new: "Novo", imported: "Já no inventário", ignored: "Ignorado" }[d.status]
  return (
    <TableRow className={d.status === "ignored" ? "opacity-50" : ""}>
      <TableCell><Checkbox disabled={d.status !== "new"} checked={checked} onCheckedChange={() => onToggle(d.id)} aria-label={`Selecionar ${d.ip}`} /></TableCell>
      <TableCell className="font-mono">{d.ip}</TableCell>
      <TableCell>{d.sys_name || "—"}<div className="text-xs text-muted-foreground max-w-xs truncate" title={d.sys_descr ?? ""}>{d.sys_descr}</div></TableCell>
      <TableCell>{d.vendor ?? "—"}</TableCell>
      <TableCell>{ROLES[d.suggested_role] ?? d.suggested_role}</TableCell>
      <TableCell>{fmtUptime(d.sys_uptime_seconds)}</TableCell>
      <TableCell>{profile}</TableCell>
      <TableCell><Badge variant={d.status === "new" ? "default" : "secondary"}>{label}</Badge></TableCell>
    </TableRow>
  )
}

function ImportDialog({ ids, onClose, onDone }: { ids: string[]; onClose: () => void; onDone: () => void }) {
  const { data: sites = [] } = useSites()
  const [siteId, setSiteId] = useState("")
  const [accessProfile, setAccessProfile] = useState("auto")
  const imp = useImportDiscovered({
    onSuccess: r => { toast.success(`${r.imported} importado(s)${r.skipped ? `, ${r.skipped} já existiam` : ""}`); onDone() },
    onError: e => toast.error(e.message),
  })
  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Importar {ids.length} equipamento(s)</DialogTitle>
          <DialogDescription>Serão criados no inventário com a função sugerida e o modelo "Genérico (SNMP)" do fabricante.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label>Site</Label>
            <div className="flex gap-2">
              <Select value={siteId} onValueChange={setSiteId}>
                <SelectTrigger><SelectValue placeholder={sites.length ? "Selecione o site" : "Nenhum site — clique em ⚙"} /></SelectTrigger>
                <SelectContent>{sites.map(s => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
              </Select>
              <SitesManager onCreated={setSiteId} />
            </div>
          </div>
          <div className="space-y-2">
            <Label>Tipo de acesso</Label>
            <Select value={accessProfile} onValueChange={setAccessProfile}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="auto">Automático (pela descrição SNMP)</SelectItem>
                <SelectItem value="switch">Switch L2/L3 (SSH ou navegador)</SelectItem>
                <SelectItem value="mikrotik">MikroTik (WinBox ou WebFig)</SelectItem>
                <SelectItem value="windows">Servidor Windows (RDP)</SelectItem>
                <SelectItem value="linux">Servidor Linux (SSH)</SelectItem>
                <SelectItem value="other">Genérico (SSH, RDP e navegador)</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">Pode ser ajustado depois em Dispositivos &gt; Editar.</p>
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button disabled={!siteId || imp.isPending} onClick={() => imp.mutate({ ids, site_id: siteId, access_profile: accessProfile })}>{imp.isPending ? "Importando..." : "Importar"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

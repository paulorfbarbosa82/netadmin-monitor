import { useState } from "react"
import { Pencil, Plus, Trash2, Zap } from "lucide-react"
import { toast } from "react-hot-toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import {
  useSnmpProfiles, useCreateSnmpProfile, useUpdateSnmpProfile, useDeleteSnmpProfile, useTestSnmpProfile,
} from "@/hooks/useQueries"
import type { SnmpProfile } from "@/lib/api"

const EMPTY = { name: "", community: "", version: "v2c" as "v1" | "v2c", port: 161, timeout_seconds: 2, retries: 1, description: "" }

export function ProfilesTab() {
  const { data: profiles = [], isLoading } = useSnmpProfiles()
  const [editing, setEditing] = useState<SnmpProfile | "new" | null>(null)
  const [testing, setTesting] = useState<SnmpProfile | null>(null)
  const del = useDeleteSnmpProfile({ onSuccess: () => toast.success("Community removida"), onError: e => toast.error(e.message) })

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle>Communities cadastradas</CardTitle>
        <Button onClick={() => setEditing("new")}><Plus className="h-4 w-4 mr-1" /> Nova community</Button>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Nome</TableHead><TableHead>Versão</TableHead><TableHead>Porta</TableHead>
              <TableHead>Timeout / tentativas</TableHead><TableHead>Community</TableHead><TableHead className="text-right">Ações</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {!isLoading && profiles.length === 0 && (
              <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground py-8">
                Nenhuma community cadastrada. Clique em "Nova community".
              </TableCell></TableRow>
            )}
            {profiles.map(p => (
              <TableRow key={p.id}>
                <TableCell className="font-medium">{p.name}{p.description && <div className="text-xs text-muted-foreground">{p.description}</div>}</TableCell>
                <TableCell><Badge variant="outline">SNMP {p.version}</Badge></TableCell>
                <TableCell>{p.port}</TableCell>
                <TableCell>{p.timeout_seconds}s / {p.retries}</TableCell>
                <TableCell className="font-mono text-muted-foreground">••••••••</TableCell>
                <TableCell className="text-right space-x-1">
                  <Button size="sm" variant="outline" onClick={() => setTesting(p)}><Zap className="h-4 w-4 mr-1" /> Testar</Button>
                  <Button size="icon" variant="ghost" title="Editar" onClick={() => setEditing(p)}><Pencil className="h-4 w-4" /></Button>
                  <Button size="icon" variant="ghost" title="Excluir" className="text-destructive"
                    onClick={() => { if (confirm(`Excluir a community "${p.name}"?`)) del.mutate(p.id) }}><Trash2 className="h-4 w-4" /></Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
      {editing && <ProfileDialog profile={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
      {testing && <TestDialog profile={testing} onClose={() => setTesting(null)} />}
    </Card>
  )
}

function ProfileDialog({ profile, onClose }: { profile: SnmpProfile | null; onClose: () => void }) {
  const [f, setF] = useState(profile
    ? { ...EMPTY, name: profile.name, version: profile.version, port: profile.port, timeout_seconds: profile.timeout_seconds, retries: profile.retries, description: profile.description ?? "" }
    : EMPTY)
  const done = (msg: string) => () => { toast.success(msg); onClose() }
  const create = useCreateSnmpProfile({ onSuccess: done("Community cadastrada"), onError: e => toast.error(e.message) })
  const update = useUpdateSnmpProfile({ onSuccess: done("Community atualizada"), onError: e => toast.error(e.message) })
  const busy = create.isPending || update.isPending
  const valid = f.name.trim() && (profile || f.community.trim())

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!valid) return
    const payload = { ...f, name: f.name.trim(), description: f.description.trim() || undefined, community: f.community.trim() || undefined }
    if (profile) update.mutate({ id: profile.id, ...payload })
    else create.mutate(payload)
  }
  const num = (k: "port" | "timeout_seconds" | "retries") => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: Number(e.target.value) })

  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{profile ? "Editar community" : "Nova community"}</DialogTitle>
            <DialogDescription>A community é guardada criptografada e nunca é exibida depois de salva.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2"><Label>Nome</Label>
              <Input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} placeholder="ex: Rede de acesso" autoFocus /></div>
            <div className="space-y-2"><Label>Community</Label>
              <Input type="password" autoComplete="new-password" value={f.community} onChange={e => setF({ ...f, community: e.target.value })}
                placeholder={profile ? "Em branco = manter a atual" : "ex: minha-community"} /></div>
            <div className="space-y-2"><Label>Versão</Label>
              <Select value={f.version} onValueChange={v => setF({ ...f, version: v as "v1" | "v2c" })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="v2c">SNMP v2c</SelectItem><SelectItem value="v1">SNMP v1</SelectItem></SelectContent>
              </Select></div>
            <div className="space-y-2"><Label>Porta</Label><Input type="number" min={1} max={65535} value={f.port} onChange={num("port")} /></div>
            <div className="space-y-2"><Label>Timeout (s)</Label><Input type="number" step="0.5" min={0.5} max={30} value={f.timeout_seconds} onChange={num("timeout_seconds")} /></div>
            <div className="space-y-2"><Label>Tentativas extras</Label><Input type="number" min={0} max={5} value={f.retries} onChange={num("retries")} /></div>
          </div>
          <div className="space-y-2"><Label>Descrição (opcional)</Label>
            <Input value={f.description} onChange={e => setF({ ...f, description: e.target.value })} /></div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button>
            <Button type="submit" disabled={!valid || busy}>{busy ? "Salvando..." : "Salvar"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function TestDialog({ profile, onClose }: { profile: SnmpProfile; onClose: () => void }) {
  const [host, setHost] = useState("")
  const test = useTestSnmpProfile({ onError: e => toast.error(e.message) })
  const r = test.data
  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Testar "{profile.name}"</DialogTitle>
          <DialogDescription>Consulta um equipamento com esta community.</DialogDescription>
        </DialogHeader>
        <form className="flex gap-2" onSubmit={e => { e.preventDefault(); if (host.trim()) test.mutate({ id: profile.id, host: host.trim() }) }}>
          <Input autoFocus value={host} onChange={e => setHost(e.target.value)} placeholder="IP do equipamento, ex: 10.0.0.1" />
          <Button type="submit" disabled={!host.trim() || test.isPending}>{test.isPending ? "Testando..." : "Testar"}</Button>
        </form>
        {r && (
          <div className={`rounded border p-3 text-sm ${r.ok ? "border-green-500/50" : "border-destructive/50"}`}>
            <div className="font-medium">{r.ok ? "✓ Respondeu" : "✗ " + r.message}</div>
            {r.ok && <div className="mt-1 text-muted-foreground">{r.sys_name} — {r.vendor ?? "fabricante desconhecido"}<br />{r.sys_descr}</div>}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

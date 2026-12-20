import { useState } from "react"
import { Pencil, Plus, Trash2 } from "lucide-react"
import { toast } from "react-hot-toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Checkbox } from "@/components/ui/checkbox"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { useGroups, usePermissionCatalog, useCreateGroup, useUpdateGroup, useDeleteGroup } from "@/hooks/useAccess"
import { useAuth } from "@/hooks/useAuth"
import type { AccessGroup } from "@/lib/api"

export function GroupsTab() {
  const { data: groups = [], isLoading } = useGroups()
  const [editing, setEditing] = useState<AccessGroup | "new" | null>(null)
  const del = useDeleteGroup({ onSuccess: () => toast.success("Grupo excluído"), onError: e => toast.error(e.message) })

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle>Grupos de permissões</CardTitle>
        <Button onClick={() => setEditing("new")}><Plus className="h-4 w-4 mr-1" /> Novo grupo</Button>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow><TableHead>Grupo</TableHead><TableHead>Permissões</TableHead><TableHead>MFA</TableHead><TableHead>Membros</TableHead><TableHead className="text-right">Ações</TableHead></TableRow>
          </TableHeader>
          <TableBody>
            {!isLoading && groups.length === 0 && <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground py-8">Nenhum grupo.</TableCell></TableRow>}
            {groups.map(g => (
              <TableRow key={g.id}>
                <TableCell className="font-medium">{g.name}{g.is_system && <Badge variant="outline" className="ml-2">padrão</Badge>}
                  <div className="text-xs text-muted-foreground max-w-md">{g.description}</div></TableCell>
                <TableCell>{g.permissions.includes("*") ? <Badge>Acesso total</Badge>
                  : <span className="text-sm">{g.permissions.filter(p => p.endsWith(":read")).length} leitura • {g.permissions.filter(p => p.endsWith(":write")).length} alteração</span>}</TableCell>
                <TableCell>{g.require_mfa ? <Badge>Exigido</Badge> : <span className="text-muted-foreground">Opcional</span>}</TableCell>
                <TableCell>{g.member_count}</TableCell>
                <TableCell className="text-right space-x-1">
                  <Button size="icon" variant="ghost" title="Editar" onClick={() => setEditing(g)}><Pencil className="h-4 w-4" /></Button>
                  <Button size="icon" variant="ghost" title="Excluir" className="text-destructive" disabled={g.is_system}
                    onClick={() => { if (confirm(`Excluir o grupo "${g.name}"?`)) del.mutate(g.id) }}><Trash2 className="h-4 w-4" /></Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
      {editing && <GroupDialog group={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </Card>
  )
}

function GroupDialog({ group, onClose }: { group: AccessGroup | null; onClose: () => void }) {
  const { data: catalog } = usePermissionCatalog()
  const me = useAuth(s => s.user)
  const full = group?.permissions.includes("*") ?? false
  const [name, setName] = useState(group?.name ?? "")
  const [description, setDescription] = useState(group?.description ?? "")
  const [requireMfa, setRequireMfa] = useState(group?.require_mfa ?? false)
  const [perms, setPerms] = useState<Set<string>>(new Set(group?.permissions ?? []))
  const done = (m: string) => () => { toast.success(m); onClose() }
  const create = useCreateGroup({ onSuccess: done("Grupo criado"), onError: e => toast.error(e.message) })
  const update = useUpdateGroup({ onSuccess: done("Grupo atualizado"), onError: e => toast.error(e.message) })
  const busy = create.isPending || update.isPending
  const lockedPerms = full || !!group?.is_system

  // write implies read; clearing read clears write
  const setPerm = (resource: string, kind: "read" | "write", on: boolean) => setPerms(prev => {
    const n = new Set(prev)
    if (kind === "write") { on ? (n.add(`${resource}:write`), n.add(`${resource}:read`)) : n.delete(`${resource}:write`) }
    else { on ? n.add(`${resource}:read`) : (n.delete(`${resource}:read`), n.delete(`${resource}:write`)) }
    return n
  })
  // a non-admin can only grant what they hold
  const canGrant = (code: string) => !!me?.is_admin || me?.permissions.includes(code) || (code.endsWith(":read") && me?.permissions.includes(code.replace(":read", ":write")))

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const payload = { name: name.trim(), description: description.trim() || null, require_mfa: requireMfa, permissions: Array.from(perms).sort() }
    if (group) update.mutate({ id: group.id, ...(group.is_system ? { description: payload.description, require_mfa: requireMfa } : payload) })
    else create.mutate(payload)
  }

  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{group ? `Editar grupo "${group.name}"` : "Novo grupo"}</DialogTitle>
            <DialogDescription>"Alterar" inclui criar, editar e excluir, e já implica "Ver".</DialogDescription>
          </DialogHeader>
          <div className="space-y-2"><Label>Nome</Label><Input value={name} disabled={!!group?.is_system} autoFocus onChange={e => setName(e.target.value)} placeholder="ex: Suporte N1" /></div>
          <div className="space-y-2"><Label>Descrição</Label><Input value={description} onChange={e => setDescription(e.target.value)} /></div>
          <div className="space-y-2">
            <Label>Permissões por módulo</Label>
            {full ? <p className="rounded border p-3 text-sm text-muted-foreground">Este grupo tem acesso total e não pode ser restringido.</p> : (
              <div className="rounded border">
                <div className="grid grid-cols-[1fr_70px_80px] gap-2 border-b bg-muted/50 px-3 py-2 text-xs font-medium"><span>Módulo</span><span className="text-center">Ver</span><span className="text-center">Alterar</span></div>
                {catalog?.resources.map(r => (
                  <div key={r.key} className="grid grid-cols-[1fr_70px_80px] items-center gap-2 border-b px-3 py-2 last:border-0">
                    <span className="text-sm">{r.label}</span>
                    <span className="flex justify-center"><Checkbox aria-label={`${r.label}: ver`} disabled={lockedPerms || !canGrant(`${r.key}:read`)}
                      checked={perms.has(`${r.key}:read`)} onCheckedChange={c => setPerm(r.key, "read", !!c)} /></span>
                    <span className="flex justify-center"><Checkbox aria-label={`${r.label}: alterar`} disabled={lockedPerms || !canGrant(`${r.key}:write`)}
                      checked={perms.has(`${r.key}:write`)} onCheckedChange={c => setPerm(r.key, "write", !!c)} /></span>
                  </div>
                ))}
              </div>
            )}
          </div>
          <label className="flex items-start gap-2 text-sm">
            <Checkbox className="mt-0.5" checked={requireMfa} onCheckedChange={c => setRequireMfa(!!c)} />
            <span>Exigir MFA dos membros<span className="block text-xs text-muted-foreground">No próximo login, quem ainda não tem MFA será obrigado a configurar.</span></span>
          </label>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button>
            <Button type="submit" disabled={!name.trim() || busy}>{busy ? "Salvando..." : "Salvar"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

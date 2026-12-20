import { useState } from "react"
import { ChevronDown, KeyRound, Lock, Pencil, Plus, ShieldOff, Trash2, Unlock, Wand2 } from "lucide-react"
import { toast } from "react-hot-toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Checkbox } from "@/components/ui/checkbox"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import {
  useUsers, useGroups, useCreateUser, useUpdateUser, useDeleteUser, useResetPassword, useUnlockUser, useResetMfa,
} from "@/hooks/useAccess"
import { useAuth } from "@/hooks/useAuth"
import type { AccessUser } from "@/lib/api"

/** Strong random password (letters + digits + symbol), shown once to the administrator. */
export function generatePassword(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789"
  const bytes = crypto.getRandomValues(new Uint32Array(14))
  return Array.from(bytes, b => chars[b % chars.length]).join("") + "-" + (10 + (crypto.getRandomValues(new Uint8Array(1))[0] % 90))
}

const fmtDate = (s?: string | null) => (s ? new Date(s).toLocaleString("pt-BR") : "Nunca")

export function UsersTab() {
  const { data: users = [], isLoading } = useUsers()
  const me = useAuth(s => s.user)
  const [editing, setEditing] = useState<AccessUser | "new" | null>(null)
  const [resetting, setResetting] = useState<AccessUser | null>(null)
  const err = (e: Error) => toast.error(e.message)
  const del = useDeleteUser({ onSuccess: () => toast.success("Usuário excluído"), onError: err })
  const unlock = useUnlockUser({ onSuccess: () => toast.success("Usuário desbloqueado"), onError: err })
  const resetMfa = useResetMfa({ onSuccess: () => toast.success("MFA redefinido: o usuário deverá configurá-lo de novo"), onError: err })

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle>Usuários</CardTitle>
        <Button onClick={() => setEditing("new")}><Plus className="h-4 w-4 mr-1" /> Novo usuário</Button>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Usuário</TableHead><TableHead>Grupos</TableHead><TableHead>MFA</TableHead>
              <TableHead>Último acesso</TableHead><TableHead>Situação</TableHead><TableHead className="text-right">Ações</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {!isLoading && users.length === 0 && (
              <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground py-8">Nenhum usuário.</TableCell></TableRow>
            )}
            {users.map(u => (
              <TableRow key={u.id} className={u.is_active ? "" : "opacity-60"}>
                <TableCell className="font-medium">{u.username}{u.id === me?.id && <span className="text-xs text-muted-foreground"> (você)</span>}
                  <div className="text-xs text-muted-foreground">{u.full_name}{u.full_name && u.email ? " • " : ""}{u.email}</div></TableCell>
                <TableCell className="space-x-1">{u.groups.length ? u.groups.map(g => <Badge key={g.id} variant="outline">{g.name}</Badge>) : <span className="text-muted-foreground">—</span>}</TableCell>
                <TableCell>{u.mfa_enabled ? <Badge>Ativo</Badge> : <Badge variant="secondary">Desativado</Badge>}</TableCell>
                <TableCell className="text-sm">{fmtDate(u.last_login)}</TableCell>
                <TableCell className="space-x-1">
                  {u.locked ? <Badge variant="destructive"><Lock className="h-3 w-3 mr-1 inline" />Bloqueado</Badge>
                    : u.is_active ? <Badge variant="secondary">Ativo</Badge> : <Badge variant="outline">Inativo</Badge>}
                  {u.must_change_password && <Badge variant="outline">Senha temporária</Badge>}
                </TableCell>
                <TableCell className="text-right">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild><Button size="sm" variant="outline">Ações <ChevronDown className="h-4 w-4 ml-1" /></Button></DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={() => setEditing(u)}><Pencil className="h-4 w-4 mr-2" /> Editar</DropdownMenuItem>
                      <DropdownMenuItem onClick={() => setResetting(u)}><KeyRound className="h-4 w-4 mr-2" /> Redefinir senha</DropdownMenuItem>
                      {u.locked && <DropdownMenuItem onClick={() => unlock.mutate(u.id)}><Unlock className="h-4 w-4 mr-2" /> Desbloquear</DropdownMenuItem>}
                      {u.mfa_enabled && (
                        <DropdownMenuItem onClick={() => { if (confirm(`Redefinir o MFA de "${u.username}"? Ele precisará configurar o aplicativo de novo.`)) resetMfa.mutate(u.id) }}>
                          <ShieldOff className="h-4 w-4 mr-2" /> Redefinir MFA
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuSeparator />
                      <DropdownMenuItem className="text-destructive focus:text-destructive" disabled={u.id === me?.id}
                        onClick={() => { if (confirm(`Excluir o usuário "${u.username}"? Esta ação não pode ser desfeita.`)) del.mutate(u.id) }}>
                        <Trash2 className="h-4 w-4 mr-2" /> Excluir
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
      {editing && <UserDialog user={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
      {resetting && <ResetPasswordDialog user={resetting} onClose={() => setResetting(null)} />}
    </Card>
  )
}

function PasswordField({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      <div className="flex gap-2">
        <Input value={value} onChange={e => onChange(e.target.value)} autoComplete="new-password" className="font-mono" />
        <Button type="button" variant="outline" title="Gerar senha forte" onClick={() => onChange(generatePassword())}><Wand2 className="h-4 w-4" /></Button>
      </div>
      <p className="text-xs text-muted-foreground">Mínimo de 10 caracteres, misturando letras e números. Anote antes de salvar: ela não é exibida depois.</p>
    </div>
  )
}

function UserDialog({ user, onClose }: { user: AccessUser | null; onClose: () => void }) {
  const { data: groups = [] } = useGroups()
  const me = useAuth(s => s.user)
  const [f, setF] = useState({
    username: user?.username ?? "", full_name: user?.full_name ?? "", email: user?.email ?? "", password: "",
    is_active: user?.is_active ?? true, must_change_password: true, group_ids: user?.groups.map(g => g.id) ?? [] as string[],
  })
  const done = (m: string) => () => { toast.success(m); onClose() }
  const create = useCreateUser({ onSuccess: done("Usuário criado"), onError: e => toast.error(e.message) })
  const update = useUpdateUser({ onSuccess: done("Usuário atualizado"), onError: e => toast.error(e.message) })
  const busy = create.isPending || update.isPending
  const valid = f.username.trim().length >= 3 && (user || f.password.length >= 10)
  const toggle = (id: string) => setF(s => ({ ...s, group_ids: s.group_ids.includes(id) ? s.group_ids.filter(x => x !== id) : [...s.group_ids, id] }))

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!valid) return
    const base = { full_name: f.full_name.trim() || null, email: f.email.trim() || null, group_ids: f.group_ids }
    if (user) update.mutate({ id: user.id, ...base, is_active: f.is_active })
    else create.mutate({ ...base, username: f.username.trim(), password: f.password, is_active: f.is_active, must_change_password: f.must_change_password })
  }

  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{user ? `Editar ${user.username}` : "Novo usuário"}</DialogTitle>
            <DialogDescription>As permissões vêm dos grupos selecionados.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2"><Label>Usuário</Label>
              <Input value={f.username} disabled={!!user} autoFocus={!user} onChange={e => setF({ ...f, username: e.target.value })} placeholder="ex: maria.silva" /></div>
            <div className="space-y-2"><Label>Nome completo</Label>
              <Input value={f.full_name} onChange={e => setF({ ...f, full_name: e.target.value })} /></div>
          </div>
          <div className="space-y-2"><Label>E-mail</Label><Input type="email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} /></div>
          {!user && (
            <>
              <PasswordField label="Senha inicial" value={f.password} onChange={v => setF({ ...f, password: v })} />
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={f.must_change_password} onCheckedChange={c => setF({ ...f, must_change_password: !!c })} />
                Exigir troca de senha no primeiro acesso
              </label>
            </>
          )}
          <div className="space-y-2">
            <Label>Grupos</Label>
            <div className="space-y-1 rounded border p-3">
              {groups.map(g => (
                <label key={g.id} className="flex items-start gap-2 text-sm cursor-pointer">
                  <Checkbox className="mt-0.5" checked={f.group_ids.includes(g.id)} onCheckedChange={() => toggle(g.id)}
                    disabled={!me?.is_admin && g.permissions.includes("*")} />
                  <span><b>{g.name}</b>{g.require_mfa && <Badge variant="outline" className="ml-2">exige MFA</Badge>}
                    <span className="block text-xs text-muted-foreground">{g.description}</span></span>
                </label>
              ))}
            </div>
          </div>
          {user && (
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={f.is_active} onCheckedChange={c => setF({ ...f, is_active: !!c })} disabled={user.id === me?.id} />
              Usuário ativo (desmarque para impedir o acesso sem excluir)
            </label>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button>
            <Button type="submit" disabled={!valid || busy}>{busy ? "Salvando..." : "Salvar"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function ResetPasswordDialog({ user, onClose }: { user: AccessUser; onClose: () => void }) {
  const [password, setPassword] = useState("")
  const [must, setMust] = useState(true)
  const reset = useResetPassword({ onSuccess: () => { toast.success("Senha redefinida. As sessões abertas do usuário foram encerradas."); onClose() }, onError: e => toast.error(e.message) })
  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-w-md">
        <form onSubmit={e => { e.preventDefault(); reset.mutate({ id: user.id, password, must_change_password: must }) }} className="space-y-4">
          <DialogHeader><DialogTitle>Redefinir senha de {user.username}</DialogTitle>
            <DialogDescription>O usuário será desconectado e entrará com a nova senha.</DialogDescription></DialogHeader>
          <PasswordField label="Nova senha" value={password} onChange={setPassword} />
          <label className="flex items-center gap-2 text-sm"><Checkbox checked={must} onCheckedChange={c => setMust(!!c)} /> Exigir troca no próximo acesso</label>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button>
            <Button type="submit" disabled={password.length < 10 || reset.isPending}>Redefinir</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

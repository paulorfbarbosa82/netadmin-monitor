import { useState } from "react"
import { KeyRound, ShieldCheck, ShieldOff } from "lucide-react"
import { toast } from "react-hot-toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { MfaSetupPanel } from "@/components/account/MfaSetupPanel"
import { useAuth } from "@/hooks/useAuth"
import { changeMyPassword, mfaDisable } from "@/lib/authApi"

function PasswordForm({ onDone }: { onDone?: () => void }) {
  const { setSession } = useAuth()
  const [cur, setCur] = useState(""); const [next, setNext] = useState(""); const [again, setAgain] = useState("")
  const [busy, setBusy] = useState(false)
  const mismatch = again.length > 0 && next !== again
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true)
    try {
      const r = await changeMyPassword(cur, next)
      setSession(r.access_token, r.user)
      toast.success("Senha alterada"); setCur(""); setNext(""); setAgain(""); onDone?.()
    } catch (err) { toast.error((err as Error).message) } finally { setBusy(false) }
  }
  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="space-y-1"><Label>Senha atual</Label><Input type="password" autoComplete="current-password" value={cur} onChange={e => setCur(e.target.value)} /></div>
      <div className="space-y-1"><Label>Nova senha</Label><Input type="password" autoComplete="new-password" value={next} onChange={e => setNext(e.target.value)} />
        <p className="text-xs text-muted-foreground">Mínimo de 10 caracteres, misturando letras e números.</p></div>
      <div className="space-y-1"><Label>Repita a nova senha</Label><Input type="password" autoComplete="new-password" value={again} onChange={e => setAgain(e.target.value)} />
        {mismatch && <p className="text-xs text-destructive">As senhas não conferem</p>}</div>
      <Button type="submit" disabled={busy || !cur || !next || next !== again}>{busy ? "Salvando..." : "Alterar senha"}</Button>
    </form>
  )
}

/** Blocking dialog shown right after login when an administrator set a temporary password. */
export function ForcePasswordChange() {
  return (
    <Dialog open onOpenChange={() => { /* cannot be dismissed */ }}>
      <DialogContent className="max-w-md" onInteractOutside={e => e.preventDefault()} onEscapeKeyDown={e => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle>Defina uma nova senha</DialogTitle>
          <DialogDescription>Sua senha é temporária. Troque-a para continuar usando o sistema.</DialogDescription>
        </DialogHeader>
        <PasswordForm />
      </DialogContent>
    </Dialog>
  )
}

export function AccountDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user, setSession, token } = useAuth()
  const [enrolling, setEnrolling] = useState(false)
  const [pw, setPw] = useState(""); const [code, setCode] = useState(""); const [busy, setBusy] = useState(false)
  if (!user) return null

  const disable = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true)
    try {
      const r = await mfaDisable(pw, code.trim())
      if (token) setSession(token, r.user)
      toast.success("MFA desativado"); setPw(""); setCode("")
    } catch (err) { toast.error((err as Error).message) } finally { setBusy(false) }
  }

  return (
    <Dialog open={open} onOpenChange={o => { if (!o) { setEnrolling(false); onClose() } }}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Minha conta</DialogTitle>
          <DialogDescription>{user.full_name || user.username} • {(user.groups ?? []).join(", ") || "sem grupo"}</DialogDescription>
        </DialogHeader>

        <section className="space-y-3">
          <h3 className="flex items-center gap-2 font-medium"><KeyRound className="h-4 w-4" /> Alterar senha</h3>
          <PasswordForm />
        </section>

        <section className="space-y-3 border-t pt-4">
          <h3 className="flex items-center gap-2 font-medium">
            {user.mfa_enabled ? <ShieldCheck className="h-4 w-4 text-green-600" /> : <ShieldOff className="h-4 w-4" />}
            Verificação em duas etapas (MFA)
            <Badge variant={user.mfa_enabled ? "default" : "secondary"}>{user.mfa_enabled ? "Ativada" : "Desativada"}</Badge>
          </h3>
          {user.mfa_required && !user.mfa_enabled && (
            <p className="rounded bg-destructive/10 p-2 text-sm text-destructive">Um dos seus grupos exige MFA. Ative-o abaixo.</p>
          )}
          {!user.mfa_enabled && !enrolling && <Button type="button" onClick={() => setEnrolling(true)}>Ativar MFA</Button>}
          {!user.mfa_enabled && enrolling && (
            <MfaSetupPanel onDone={r => { setSession(r.access_token, r.user); setEnrolling(false) }} />
          )}
          {user.mfa_enabled && (
            <form onSubmit={disable} className="space-y-2">
              <p className="text-sm text-muted-foreground">Para desativar, confirme a senha e um código do aplicativo (ou de recuperação).</p>
              <Input type="password" placeholder="Senha" autoComplete="current-password" value={pw} onChange={e => setPw(e.target.value)} />
              <Input placeholder="Código" autoComplete="one-time-code" value={code} onChange={e => setCode(e.target.value)} />
              <Button type="submit" variant="outline" disabled={busy || !pw || code.trim().length < 6}>Desativar MFA</Button>
            </form>
          )}
        </section>
      </DialogContent>
    </Dialog>
  )
}

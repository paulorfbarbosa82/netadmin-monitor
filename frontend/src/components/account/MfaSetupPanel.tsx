import { useState } from "react"
import { Copy, QrCode, ShieldCheck } from "lucide-react"
import { toast } from "react-hot-toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { mfaEnable, mfaSetup, type SessionUser } from "@/lib/authApi"

/**
 * Enroll an authenticator app (TOTP). `token` = mfa_setup token (login flow) or undefined (uses the logged-in session).
 * The QR code is generated only on click: every generation replaces the stored secret, so it must not run automatically.
 */
export function MfaSetupPanel({ token, onDone }: {
  token?: string
  onDone: (r: { access_token: string; user: SessionUser }) => void
}) {
  const [qr, setQr] = useState<{ secret: string; qr_svg: string } | null>(null)
  const [code, setCode] = useState("")
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<{ codes: string[]; result: { access_token: string; user: SessionUser } } | null>(null)
  const [saved, setSaved] = useState(false)

  const generate = async () => {
    setBusy(true)
    try { setQr(await mfaSetup(token)) } catch (e) { toast.error((e as Error).message) } finally { setBusy(false) }
  }
  const enable = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      const r = await mfaEnable(code.replace(/\s/g, ""), token)
      setDone({ codes: r.recovery_codes, result: { access_token: r.access_token, user: r.user } })
    } catch (err) { toast.error((err as Error).message); setCode("") } finally { setBusy(false) }
  }

  if (done) {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-2 font-medium text-green-600"><ShieldCheck className="h-5 w-5" /> MFA ativado</div>
        <p className="text-sm text-muted-foreground">
          Guarde estes códigos de recuperação em local seguro. Cada um funciona <b>uma única vez</b> se você perder o celular.
          Eles não serão exibidos novamente.
        </p>
        <div className="grid grid-cols-2 gap-2 rounded border bg-muted/40 p-3 font-mono text-sm">
          {done.codes.map(c => <span key={c}>{c}</span>)}
        </div>
        <Button type="button" variant="outline" size="sm"
          onClick={() => { navigator.clipboard?.writeText(done.codes.join("\n")); toast.success("Copiado") }}>
          <Copy className="h-4 w-4 mr-1" /> Copiar códigos
        </Button>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={saved} onChange={e => setSaved(e.target.checked)} /> Já guardei os códigos
        </label>
        <Button type="button" className="w-full" disabled={!saved} onClick={() => onDone(done.result)}>Continuar</Button>
      </div>
    )
  }

  if (!qr) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">
          Use um aplicativo autenticador (Google Authenticator, Microsoft Authenticator, Authy, 1Password...) para gerar os códigos de 6 dígitos.
        </p>
        <Button type="button" className="w-full" onClick={generate} disabled={busy}><QrCode className="h-4 w-4 mr-2" /> {busy ? "Gerando..." : "Gerar QR code"}</Button>
      </div>
    )
  }

  return (
    <form onSubmit={enable} className="space-y-3">
      <p className="text-sm">1. Escaneie o QR code no aplicativo autenticador:</p>
      <img src={qr.qr_svg} alt="QR code para o aplicativo autenticador" className="mx-auto h-44 w-44 rounded bg-white p-1" />
      <p className="text-xs text-muted-foreground">Sem câmera? Digite a chave manualmente: <code className="break-all select-all">{qr.secret}</code></p>
      <div className="space-y-2">
        <Label htmlFor="mfa-code">2. Digite o código de 6 dígitos exibido</Label>
        <Input id="mfa-code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} placeholder="123456" autoFocus
          value={code} onChange={e => setCode(e.target.value.replace(/[^0-9 ]/g, ""))} />
      </div>
      <Button type="submit" className="w-full" disabled={busy || code.replace(/\s/g, "").length !== 6}>{busy ? "Verificando..." : "Ativar MFA"}</Button>
    </form>
  )
}

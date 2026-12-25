"use client"

import * as React from "react"
import { useState } from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import { AlertCircle, Lock, User, Eye, EyeOff, ShieldCheck } from "lucide-react"
import { useAuth } from "@/hooks/useAuth"
import { toast } from "react-hot-toast"
import { MfaSetupPanel } from "@/components/account/MfaSetupPanel"
import { SUPPORT_EMAIL, SUPPORT_WHATSAPP_DISPLAY, buildSupportEmailHref, buildSupportWhatsAppHref } from "@/lib/support"

const loginSchema = z.object({
  username: z.string().min(1, "Usuário é obrigatório"),
  password: z.string().min(1, "Senha é obrigatória"),
})

type LoginFormData = z.infer<typeof loginSchema>

export function LoginPage() {
  const { login, verifyMfa, setSession } = useAuth()
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [step, setStep] = useState<"credentials" | "mfa" | "setup">("credentials")
  const [tempToken, setTempToken] = useState("")
  const [mfaCode, setMfaCode] = useState("")

  const form = useForm<LoginFormData>({
    resolver: zodResolver(loginSchema),
    defaultValues: { username: "", password: "" },
  })
  const authLoading = busy

  const onSubmit = async (data: LoginFormData) => {
    setError(""); setBusy(true)
    try {
      const r = await login(data.username, data.password)
      if (r.status === "mfa_required") { setTempToken(r.temp_token); setMfaCode(""); setStep("mfa") }
      else if (r.status === "mfa_setup_required") { setTempToken(r.temp_token); setStep("setup") }
      else toast.success("Login realizado com sucesso")
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha no login")
    } finally { setBusy(false) }
  }

  const onVerify = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(""); setBusy(true)
    try { await verifyMfa(tempToken, mfaCode.trim()) }
    catch (err) { setError(err instanceof Error ? err.message : "Código inválido"); setMfaCode("") }
    finally { setBusy(false) }
  }

  const back = () => { setStep("credentials"); setTempToken(""); setError("") }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-primary">
            <svg className="h-8 w-8 text-primary-foreground" viewBox="0 0 32 32" fill="none">
              <rect width="32" height="32" rx="6" fill="currentColor" />
              <path d="M8 16L14 22L24 10" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
          <CardTitle className="text-2xl">NetAdmin Monitor</CardTitle>
          <CardDescription>Entre na sua conta para continuar</CardDescription>
        </CardHeader>
        <CardContent>
          {step === "mfa" && (
            <form onSubmit={onVerify} className="space-y-4">
              <div className="flex items-center gap-2 text-sm"><ShieldCheck className="h-4 w-4" /> Verificação em duas etapas</div>
              {error && (
                <div className="flex items-center gap-2 p-3 rounded-lg bg-destructive/10 text-destructive text-sm"><AlertCircle className="h-4 w-4" />{error}</div>
              )}
              <div className="space-y-2">
                <Label htmlFor="mfa">Código do aplicativo autenticador</Label>
                <Input id="mfa" autoFocus autoComplete="one-time-code" placeholder="123456  ou código de recuperação (xxxx-xxxx)"
                  value={mfaCode} onChange={e => setMfaCode(e.target.value)} />
              </div>
              <Button type="submit" className="w-full" disabled={busy || mfaCode.trim().length < 6}>{busy ? "Verificando..." : "Verificar"}</Button>
              <Button type="button" variant="ghost" className="w-full" onClick={back}>Voltar</Button>
            </form>
          )}
          {step === "setup" && (
            <div className="space-y-4">
              <div className="rounded-lg bg-muted p-3 text-sm">Seu grupo exige verificação em duas etapas. Configure o MFA para continuar.</div>
              <MfaSetupPanel token={tempToken} onDone={r => { setSession(r.access_token, r.user); toast.success("Login realizado com sucesso") }} />
              <Button type="button" variant="ghost" className="w-full" onClick={back}>Cancelar</Button>
            </div>
          )}
          {step === "credentials" && (
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            {error && (
              <div className="flex items-center gap-2 p-3 rounded-lg bg-destructive/10 text-destructive text-sm">
                <AlertCircle className="h-4 w-4" />
                {error}
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="username">Usuário</Label>
              <div className="relative">
                <User className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="username"
                  type="text"
                  placeholder="admin"
                  className="pl-10"
                  {...form.register("username")}
                  disabled={authLoading}
                />
              </div>
              {form.formState.errors.username && (
                <p className="text-sm text-destructive">{form.formState.errors.username.message}</p>
              )}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="password">Senha</Label>
              </div>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  placeholder="••••••••"
                  className="pl-10 pr-10"
                  {...form.register("password")}
                  disabled={authLoading}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {form.formState.errors.password && (
                <p className="text-sm text-destructive">{form.formState.errors.password.message}</p>
              )}
            </div>

            <Button type="submit" className="w-full" disabled={authLoading}>
              {authLoading ? (
                <>
                  <svg className="mr-2 h-4 w-4 animate-spin" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                  </svg>
                  Entrando...
                </>
              ) : (
                "Entrar"
              )}
            </Button>
          </form>
          )}

          <div className="mt-6 text-center text-sm text-muted-foreground">
            <p>NetAdmin Monitor v0.1.0</p>
            <p className="mt-1">Sistema de Gestão de Rede para Provedores ISP</p>
            <p className="mt-3">
              Problemas para entrar?{" "}
              <a href={buildSupportEmailHref()} className="underline hover:text-foreground">
                {SUPPORT_EMAIL}
              </a>
              {" · "}
              <a
                href={buildSupportWhatsAppHref()}
                target="_blank"
                rel="noopener noreferrer"
                className="underline hover:text-foreground"
              >
                WhatsApp {SUPPORT_WHATSAPP_DISPLAY}
              </a>
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
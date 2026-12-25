"use client"

import * as React from "react"
import { useEffect, useState } from "react"
import { toast } from "react-hot-toast"
import { Save, Bot, MessageSquare, Webhook, Sparkles } from "lucide-react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Checkbox } from "@/components/ui/checkbox"
import { Separator } from "@/components/ui/separator"
import { endpoints } from "@/lib/api"

type SettingsState = {
  discord: { enabled: boolean; webhook_url: string; username: string; avatar_url: string; webhook_url_configured?: boolean }
  telegram: { enabled: boolean; bot_token: string; chat_id: string; api_base_url: string; bot_token_configured?: boolean }
  hermes_agent: { enabled: boolean; base_url: string; api_key: string; agent_id: string; webhook_secret: string; api_key_configured?: boolean; webhook_secret_configured?: boolean }
  claude: { enabled: boolean; api_key: string; model: string; base_url: string; max_tokens: number; api_key_configured?: boolean }
}

const EMPTY: SettingsState = {
  discord: { enabled: false, webhook_url: "", username: "NetAdmin Monitor", avatar_url: "" },
  telegram: { enabled: false, bot_token: "", chat_id: "", api_base_url: "https://api.telegram.org" },
  hermes_agent: { enabled: false, base_url: "", api_key: "", agent_id: "", webhook_secret: "" },
  claude: { enabled: false, api_key: "", model: "claude-sonnet-4-20250514", base_url: "https://api.anthropic.com", max_tokens: 1024 },
}

export function NotificationIntegrationsTab() {
  const qc = useQueryClient()
  const { data, isLoading } = useQuery({
    queryKey: ["integrations", "notifications", "settings"],
    queryFn: endpoints.integrations.notifications.getSettings,
  })
  const [form, setForm] = useState<SettingsState>(EMPTY)

  useEffect(() => {
    if (data?.settings) {
      setForm({
        discord: { ...EMPTY.discord, ...(data.settings.discord || {}) },
        telegram: { ...EMPTY.telegram, ...(data.settings.telegram || {}) },
        hermes_agent: { ...EMPTY.hermes_agent, ...(data.settings.hermes_agent || {}) },
        claude: { ...EMPTY.claude, ...(data.settings.claude || {}) },
      })
    }
  }, [data])

  const save = useMutation({
    mutationFn: (payload: SettingsState) => endpoints.integrations.notifications.updateSettings(payload),
    onSuccess: () => { toast.success("Configurações salvas"); qc.invalidateQueries({ queryKey: ["integrations", "notifications", "settings"] }) },
    onError: (e: Error) => toast.error(e.message),
  })

  const set = <K extends keyof SettingsState, F extends keyof SettingsState[K]>(section: K, field: F, value: SettingsState[K][F]) =>
    setForm((prev) => ({ ...prev, [section]: { ...prev[section], [field]: value } }))

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold">Notificações e agentes</h2>
          <p className="text-sm text-muted-foreground">Configure Discord, Telegram, Hermes Agent e Claude para alertas e automações.</p>
        </div>
        <Button onClick={() => save.mutate(form)} disabled={save.isPending || isLoading}>
          <Save className="h-4 w-4 mr-2" /> {save.isPending ? "Salvando..." : "Salvar configurações"}
        </Button>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Webhook className="h-5 w-5" /> Discord</CardTitle>
            <CardDescription>Envio de alertas por webhook de canal.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <label className="flex items-center gap-2 text-sm"><Checkbox checked={form.discord.enabled} onCheckedChange={(v) => set("discord", "enabled", !!v)} /> Habilitar integração</label>
            <div className="space-y-2"><Label>Webhook URL</Label><Input type="password" value={form.discord.webhook_url} onChange={(e) => set("discord", "webhook_url", e.target.value)} placeholder="https://discord.com/api/webhooks/..." />{form.discord.webhook_url_configured && <p className="text-xs text-muted-foreground">Já configurado. Deixe em branco para manter.</p>}</div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2"><Label>Nome do bot</Label><Input value={form.discord.username} onChange={(e) => set("discord", "username", e.target.value)} placeholder="NetAdmin Monitor" /></div>
              <div className="space-y-2"><Label>Avatar URL (opcional)</Label><Input value={form.discord.avatar_url} onChange={(e) => set("discord", "avatar_url", e.target.value)} placeholder="https://..." /></div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><MessageSquare className="h-5 w-5" /> Telegram</CardTitle>
            <CardDescription>Envio de mensagens via bot do Telegram.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <label className="flex items-center gap-2 text-sm"><Checkbox checked={form.telegram.enabled} onCheckedChange={(v) => set("telegram", "enabled", !!v)} /> Habilitar integração</label>
            <div className="space-y-2"><Label>Bot Token</Label><Input type="password" value={form.telegram.bot_token} onChange={(e) => set("telegram", "bot_token", e.target.value)} placeholder="123456:ABC..." />{form.telegram.bot_token_configured && <p className="text-xs text-muted-foreground">Já configurado. Deixe em branco para manter.</p>}</div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2"><Label>Chat ID</Label><Input value={form.telegram.chat_id} onChange={(e) => set("telegram", "chat_id", e.target.value)} placeholder="-100..." /></div>
              <div className="space-y-2"><Label>API Base URL</Label><Input value={form.telegram.api_base_url} onChange={(e) => set("telegram", "api_base_url", e.target.value)} placeholder="https://api.telegram.org" /></div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Bot className="h-5 w-5" /> Hermes Agent</CardTitle>
            <CardDescription>Integração com agente Hermes para automações/ações assistidas.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <label className="flex items-center gap-2 text-sm"><Checkbox checked={form.hermes_agent.enabled} onCheckedChange={(v) => set("hermes_agent", "enabled", !!v)} /> Habilitar integração</label>
            <div className="space-y-2"><Label>Base URL</Label><Input value={form.hermes_agent.base_url} onChange={(e) => set("hermes_agent", "base_url", e.target.value)} placeholder="https://hermes.example.com" /></div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2"><Label>API Key</Label><Input type="password" value={form.hermes_agent.api_key} onChange={(e) => set("hermes_agent", "api_key", e.target.value)} placeholder="chave da API" />{form.hermes_agent.api_key_configured && <p className="text-xs text-muted-foreground">Já configurado.</p>}</div>
              <div className="space-y-2"><Label>Agent ID</Label><Input value={form.hermes_agent.agent_id} onChange={(e) => set("hermes_agent", "agent_id", e.target.value)} placeholder="id/nome do agente" /></div>
            </div>
            <div className="space-y-2"><Label>Webhook Secret (opcional)</Label><Input type="password" value={form.hermes_agent.webhook_secret} onChange={(e) => set("hermes_agent", "webhook_secret", e.target.value)} placeholder="segredo para validar callbacks" />{form.hermes_agent.webhook_secret_configured && <p className="text-xs text-muted-foreground">Já configurado.</p>}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Sparkles className="h-5 w-5" /> Claude</CardTitle>
            <CardDescription>Configuração do provedor Claude para análises/assistência.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <label className="flex items-center gap-2 text-sm"><Checkbox checked={form.claude.enabled} onCheckedChange={(v) => set("claude", "enabled", !!v)} /> Habilitar integração</label>
            <div className="space-y-2"><Label>API Key</Label><Input type="password" value={form.claude.api_key} onChange={(e) => set("claude", "api_key", e.target.value)} placeholder="sk-ant-..." />{form.claude.api_key_configured && <p className="text-xs text-muted-foreground">Já configurado. Deixe em branco para manter.</p>}</div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2"><Label>Modelo</Label><Input value={form.claude.model} onChange={(e) => set("claude", "model", e.target.value)} placeholder="claude-sonnet-4-20250514" /></div>
              <div className="space-y-2"><Label>Max tokens</Label><Input type="number" min={1} max={8192} value={form.claude.max_tokens} onChange={(e) => set("claude", "max_tokens", Number(e.target.value || 0))} /></div>
            </div>
            <div className="space-y-2"><Label>Base URL</Label><Input value={form.claude.base_url} onChange={(e) => set("claude", "base_url", e.target.value)} placeholder="https://api.anthropic.com" /></div>
            <Separator />
            <p className="text-xs text-muted-foreground">Segredos são mascarados ao carregar. Para trocar, informe um novo valor e salve.</p>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

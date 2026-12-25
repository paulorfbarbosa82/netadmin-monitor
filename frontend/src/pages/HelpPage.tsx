"use client"

import { useState } from "react"
import { AlertCircle, Mail, MessageCircle, RefreshCw, LifeBuoy, Wifi } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"
import { SupportLinks } from "@/components/support/SupportLinks"
import { WinBoxProtocolGuide } from "@/components/support/WinBoxProtocolGuide"
import {
  SUPPORT_EMAIL,
  SUPPORT_WHATSAPP_DISPLAY,
  buildSupportEmailHref,
  buildSupportWhatsAppHref,
} from "@/lib/support"

const CHECKS = [
  {
    icon: RefreshCw,
    title: "Recarregue a página",
    description: "Muitos erros temporários se resolvem ao atualizar o navegador (Ctrl+F5).",
  },
  {
    icon: Wifi,
    title: "Verifique a conexão",
    description: "Confirme que a rede e a API estão acessíveis em http://localhost:8001/health.",
  },
  {
    icon: AlertCircle,
    title: "Anote a mensagem do erro",
    description: "Ao relatar, informe o que estava fazendo, a hora e a mensagem exibida (ou captura de tela).",
  },
]

export function HelpPage() {
  const [description, setDescription] = useState("")

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-3xl font-bold tracking-tight">
          <LifeBuoy className="h-7 w-7 text-primary" />
          Ajuda e suporte
        </h1>
        <p className="text-muted-foreground">
          Encontrou um erro ou precisa de ajuda com o NetAdmin Monitor? Fale com o administrador pelos canais abaixo.
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Mail className="h-5 w-5" />
              E-mail
            </CardTitle>
            <CardDescription>Envie o relato do erro com detalhes e capturas de tela.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild variant="outline" className="w-full justify-start">
              <a href={buildSupportEmailHref(description)}>
                <Mail className="mr-2 h-4 w-4" />
                {SUPPORT_EMAIL}
              </a>
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <MessageCircle className="h-5 w-5" />
              WhatsApp
            </CardTitle>
            <CardDescription>Contato mais rápido para problemas durante o uso.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild variant="outline" className="w-full justify-start">
              <a
                href={buildSupportWhatsAppHref(description)}
                target="_blank"
                rel="noopener noreferrer"
              >
                <MessageCircle className="mr-2 h-4 w-4" />
                {SUPPORT_WHATSAPP_DISPLAY}
              </a>
            </Button>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Relatar um erro</CardTitle>
          <CardDescription>
            Descreva o problema abaixo para abrir o e-mail ou o WhatsApp já com a mensagem preenchida.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="support-description">O que aconteceu? (opcional)</Label>
            <Textarea
              id="support-description"
              rows={4}
              placeholder="Ex.: ao abrir Dispositivos, a tela ficou carregando e apareceu o erro..."
              value={description}
              onChange={e => setDescription(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              A página atual e a data/hora são incluídas automaticamente na mensagem.
            </p>
          </div>
          <SupportLinks error={description} variant="secondary" />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Antes de acionar o suporte</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 sm:grid-cols-3">
            {CHECKS.map(({ icon: Icon, title, description }) => (
              <div key={title} className="flex gap-3 rounded-lg border p-3">
                <div className="mt-0.5 rounded-md bg-primary/10 p-2 text-primary">
                  <Icon className="h-4 w-4" />
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-medium leading-none">{title}</p>
                  <p className="text-sm text-muted-foreground">{description}</p>
                </div>
              </div>
            ))}
          </div>
          <Separator className="my-4" />
          <p className="text-sm text-muted-foreground">
            Em caso de falha na aplicação, entre em contato pelo e-mail{" "}
            <a className="font-medium text-foreground underline" href={buildSupportEmailHref(description)}>
              {SUPPORT_EMAIL}
            </a>{" "}
            ou WhatsApp{" "}
            <a
              className="font-medium text-foreground underline"
              href={buildSupportWhatsAppHref(description)}
              target="_blank"
              rel="noopener noreferrer"
            >
              {SUPPORT_WHATSAPP_DISPLAY}
            </a>
            .
          </p>
        </CardContent>
      </Card>

      <WinBoxProtocolGuide />
    </div>
  )
}

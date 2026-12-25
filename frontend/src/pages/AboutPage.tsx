"use client"

import {
  Activity,
  Bell,
  Cable,
  Database,
  GitBranch,
  Info,
  LifeBuoy,
  Network,
  Radar,
  Server,
  ShieldCheck,
  Workflow,
} from "lucide-react"
import { useHealth } from "@/hooks/useQueries"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Separator } from "@/components/ui/separator"
import { SupportLinks } from "@/components/support/SupportLinks"

const FEATURES = [
  {
    icon: Server,
    title: "Inventário (CMDB)",
    description:
      "Cadastro e gestão de sites, racks, dispositivos, interfaces, IPs, VLANs e cabos. Sincronização com o NetBox e organização por tipo/função do equipamento.",
  },
  {
    icon: Activity,
    title: "Monitoramento",
    description:
      "Coleta de métricas (CPU, memória, interfaces, temperatura etc.) via Zabbix, dashboards em tempo real e histórico de séries temporais.",
  },
  {
    icon: Bell,
    title: "Alertas",
    description:
      "Regras de alerta configuráveis (limiar, taxa, expressão), acompanhamento de alertas ativos, histórico e janelas de manutenção.",
  },
  {
    icon: GitBranch,
    title: "Configuração",
    description:
      "Backups automáticos/agendados, controle de mudanças com aprovação e rollback, templates e verificação de conformidade (Golden Config).",
  },
  {
    icon: Network,
    title: "Topologia",
    description:
      "Descoberta de vizinhança LLDP/CDP e visualização do mapa da rede para entender enlaces e dependências entre equipamentos.",
  },
  {
    icon: Radar,
    title: "Descoberta SNMP",
    description:
      "Varredura de redes por SNMP (v1/v2c) usando communities cadastradas para localizar equipamentos e importá-los ao inventário.",
  },
  {
    icon: Database,
    title: "Integrações",
    description:
      "Conectores com Zabbix, NetBox, MikroTik, Beesweb e OLTs (Huawei, FiberHome, Intelbras) para sincronização e operação centralizada.",
  },
  {
    icon: ShieldCheck,
    title: "Usuários e acesso",
    description:
      "Autenticação, grupos e permissões por recurso, com controles de acesso às áreas da aplicação.",
  },
]

export function AboutPage() {
  const { data: health } = useHealth()
  const version = health?.version || "0.1.0"
  const dbStatus = health?.database || "desconhecido"
  const status = health?.status || "desconhecido"

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Sobre</h1>
        <p className="text-muted-foreground">
          Informações sobre o NetAdmin Monitor, suas funções e versão.
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Info className="h-5 w-5" />
              Aplicação
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-3">
              <svg className="h-10 w-10 text-primary" viewBox="0 0 32 32" fill="none" aria-hidden="true">
                <rect width="32" height="32" rx="6" fill="currentColor" />
                <path d="M8 16L14 22L24 10" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <div>
                <p className="text-lg font-semibold leading-none">NetAdmin Monitor</p>
                <p className="text-sm text-muted-foreground">Gestão e monitoramento de rede para ISP</p>
              </div>
            </div>

            <Separator />

            <div className="space-y-3 text-sm">
              <div className="flex items-center justify-between gap-4">
                <span className="text-muted-foreground">Versão</span>
                <Badge variant="secondary">v{version}</Badge>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="text-muted-foreground">Status da API</span>
                <Badge variant={status === "healthy" ? "default" : "destructive"}>
                  {status === "healthy" ? "saudável" : status}
                </Badge>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="text-muted-foreground">Banco de dados</span>
                <span className="font-medium">{dbStatus}</span>
              </div>
            </div>

            <Separator />

            <div className="space-y-2 text-sm text-muted-foreground">
              <p className="font-medium text-foreground">Plataforma</p>
              <p>
                API em FastAPI (Python) com PostgreSQL/TimescaleDB e Redis. Interface web em React + TypeScript.
                Integrações com Zabbix, NetBox, MikroTik, Beesweb e OLTs.
              </p>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Workflow className="h-5 w-5" />
              Funções da aplicação
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4 sm:grid-cols-2">
              {FEATURES.map((feature) => (
                <div key={feature.title} className="flex gap-3 rounded-lg border p-3">
                  <div className="mt-0.5 rounded-md bg-primary/10 p-2 text-primary">
                    <feature.icon className="h-4 w-4" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-medium leading-none">{feature.title}</p>
                    <p className="text-sm text-muted-foreground">{feature.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Cable className="h-5 w-5" />
            Versionamento
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <div>
              <span className="text-muted-foreground">Versão atual: </span>
              <span className="font-medium">v{version}</span>
            </div>
            <div>
              <span className="text-muted-foreground">Canal: </span>
              <span className="font-medium">desenvolvimento</span>
            </div>
          </div>
          <p className="text-muted-foreground">
            O versionamento segue o formato SemVer (MAJOR.MINOR.PATCH). A versão exibida é reportada pela API em
            execução. Consulte o histórico de commits/releases do repositório para o detalhamento das mudanças.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <LifeBuoy className="h-5 w-5" />
            Suporte e contato
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Caso encontre um erro ou precise de ajuda, fale com o administrador. Acesse também a página{" "}
            <a href="/help" className="font-medium text-foreground underline">Ajuda</a> para preencher o relato antes de enviar.
          </p>
          <SupportLinks variant="outline" size="sm" />
        </CardContent>
      </Card>
    </div>
  )
}

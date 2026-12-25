import { Copy, ExternalLink, Globe, Monitor, Terminal, Wifi } from "lucide-react"
import { toast } from "react-hot-toast"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { useDeviceAccess } from "@/hooks/useQueries"
import type { DeviceAccessOption } from "@/types/api"

const KIND_ICONS = {
  ssh: Terminal,
  web: Globe,
  winbox: Wifi,
  rdp: Monitor,
} as const

interface Props {
  deviceId: string | null
  onClose: () => void
}

export function DeviceAccessDialog({ deviceId, onClose }: Props) {
  const { data, isLoading, error } = useDeviceAccess(deviceId ?? "")

  const copy = async (option: DeviceAccessOption) => {
    try {
      await navigator.clipboard.writeText(option.command)
      toast.success(`Comando copiado: ${option.command}`)
    } catch {
      toast.error("Não foi possível copiar o comando")
    }
  }

  return (
    <Dialog open={!!deviceId} onOpenChange={open => !open && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Acessar equipamento: {data?.name ?? "..."}</DialogTitle>
          <DialogDescription>
            Abra o cliente de gerenciamento adequado ao tipo de equipamento. Senhas não são armazenadas nem enviadas pelos links.
          </DialogDescription>
        </DialogHeader>

        {isLoading && <p className="py-8 text-center text-sm text-muted-foreground">Detectando formas de acesso...</p>}
        {error && <p className="py-8 text-center text-sm text-destructive">{error.message}</p>}

        {data && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <Badge variant="secondary">{data.profile_label}</Badge>
              <Badge variant="outline">
                {data.source === "manual" ? "Configuração manual" : "Detectado automaticamente"}
              </Badge>
              <span className="text-muted-foreground">IP de gerência: <strong className="font-mono text-foreground">{data.management_ip}</strong></span>
            </div>

            {data.message && (
              <div className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">{data.message}</div>
            )}

            <div className="space-y-2">
              {data.options.map(option => {
                const Icon = KIND_ICONS[option.kind]
                return (
                  <div key={option.id} className="flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-start gap-3">
                      <div className="rounded-md bg-primary/10 p-2 text-primary"><Icon className="h-4 w-4" /></div>
                      <div className="space-y-0.5">
                        <p className="text-sm font-medium">{option.label}{option.port ? ` · porta ${option.port}` : ""}</p>
                        <p className="text-xs text-muted-foreground">{option.hint}</p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Button asChild size="sm">
                        <a href={option.url} target="_blank" rel="noopener noreferrer">
                          <ExternalLink className="mr-1.5 h-4 w-4" />
                          Abrir
                        </a>
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => copy(option)} title={option.command}>
                        <Copy className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                )
              })}
            </div>

            <p className="text-xs text-muted-foreground">
              Para SSH, WinBox e RDP, o navegador solicitará confirmação para abrir o aplicativo instalado no computador.
              Caso não apareça o prompt, use o botão de copiar o comando. O tipo de acesso e as portas podem ser ajustados em <strong>Editar</strong>.
            </p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

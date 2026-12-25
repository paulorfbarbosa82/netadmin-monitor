"use client"

import { useState } from "react"
import { Check, Copy, Monitor, Terminal } from "lucide-react"
import { toast } from "react-hot-toast"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"

const WINDOWS_REG = String.raw`Windows Registry Editor Version 5.00

[HKEY_CLASSES_ROOT\winbox]
@="URL:WinBox Protocol"
"URL Protocol"=""

[HKEY_CLASSES_ROOT\winbox\shell]

[HKEY_CLASSES_ROOT\winbox\shell\open]

[HKEY_CLASSES_ROOT\winbox\shell\open\command]
@="\"C:\\WinBox\\winbox64.exe\" \"%1\""`

const LINUX_DESKTOP = String.raw`[Desktop Entry]
Name=WinBox
Exec=/home/SEU_USUARIO/.local/bin/WinBox %u
Type=Application
Terminal=false
MimeType=x-scheme-handler/winbox;`

const LINUX_COMMANDS = String.raw`xdg-mime default winbox.desktop x-scheme-handler/winbox
update-desktop-database ~/.local/share/applications/`

function CodeBlock({ code }: { code: string }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      toast.success("Código copiado")
      setTimeout(() => setCopied(false), 2000)
    } catch {
      toast.error("Não foi possível copiar automaticamente")
    }
  }
  return (
    <div className="relative">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="absolute right-2 top-2 h-7 gap-1 text-xs"
        onClick={copy}
      >
        {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
        {copied ? "Copiado" : "Copiar"}
      </Button>
      <pre className="overflow-x-auto rounded-md border bg-muted/50 p-3 pr-20 text-xs font-mono leading-relaxed">
        <code>{code}</code>
      </pre>
    </div>
  )
}

export function WinBoxProtocolGuide() {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Terminal className="h-5 w-5" />
          Associar o protocolo winbox:// ao WinBox
        </CardTitle>
        <CardDescription>
          Registro manual do manipulador de URI (URL Protocol) para abrir o WinBox a partir dos links da aplicação.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6 text-sm">
        <div className="space-y-2">
          <p>
            Para associar o protocolo <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs">winbox://</code>{" "}
            ao executável do WinBox no seu sistema, é necessário registrar esse manipulador de URI (URL Protocol)
            manualmente, já que o WinBox tradicional é apenas um arquivo executável portátil (e não possui um
            instalador padrão no Windows).
          </p>
          <p className="font-medium">Escolha o passo a passo correspondente ao seu sistema operacional:</p>
        </div>

        <section className="space-y-3 rounded-lg border p-4">
          <h3 className="flex items-center gap-2 text-base font-semibold">
            <Monitor className="h-4 w-4" /> No Windows (via Registro do Sistema)
          </h3>
          <ol className="list-decimal space-y-3 pl-5">
            <li>
              Baixe o WinBox no site oficial da MikroTik e salve o executável em uma pasta fixa (exemplo:{" "}
              <code className="font-mono text-xs">C:\WinBox\winbox64.exe</code> ou{" "}
              <code className="font-mono text-xs">C:\WinBox\WinBox.exe</code>).
            </li>
            <li className="space-y-2">
              <p>
                Abra o Bloco de Notas e cole o conteúdo abaixo (ajuste o caminho do arquivo caso tenha salvo em outra
                pasta):
              </p>
              <CodeBlock code={WINDOWS_REG} />
              <p className="text-xs text-muted-foreground">
                (Nota: Mantenha as barras duplas <code className="font-mono">\\</code> no caminho do arquivo).
              </p>
            </li>
            <li>
              Salve o arquivo com o nome <code className="font-mono text-xs">winbox.reg</code> (em &quot;Tipo&quot;,
              selecione Todos os arquivos).
            </li>
            <li>
              Dê um duplo clique no arquivo <code className="font-mono text-xs">winbox.reg</code>, confirme o aviso de
              segurança do Windows e clique em Sim para adicionar ao Registro.
            </li>
          </ol>
        </section>

        <section className="space-y-3 rounded-lg border p-4">
          <h3 className="flex items-center gap-2 text-base font-semibold">
            <Terminal className="h-4 w-4" /> No Linux (via .desktop e xdg-mime)
          </h3>
          <ol className="list-decimal space-y-3 pl-5">
            <li>
              Certifique-se de que o binário nativo do WinBox 4 (disponível na página de downloads da MikroTik) está
              salvo e com permissão de execução (<code className="font-mono text-xs">chmod +x</code>), por exemplo em{" "}
              <code className="font-mono text-xs">~/.local/bin/WinBox</code>.
            </li>
            <li className="space-y-2">
              <p>
                Crie o arquivo <code className="font-mono text-xs">~/.local/share/applications/winbox.desktop</code> com
                o seguinte conteúdo (substitua <code className="font-mono text-xs">/home/SEU_USUARIO</code> pelo seu
                caminho real):
              </p>
              <CodeBlock code={LINUX_DESKTOP} />
            </li>
            <li className="space-y-2">
              <p>No terminal, registre o protocolo e atualize o banco de dados de aplicativos:</p>
              <CodeBlock code={LINUX_COMMANDS} />
            </li>
          </ol>
          <p className="text-xs text-muted-foreground">
            (Nota: Caso o link <code className="font-mono">winbox://</code> envie parâmetros específicos — como{" "}
            <code className="font-mono">winbox://ip:porta;usuario;senha</code> — dependendo de como a aplicação web que
            gerou o link formata a URL e de qual versão do WinBox você usa, pode ser necessário um pequeno script
            intermediário para limpar o prefixo <code className="font-mono">winbox://</code> antes de passar os
            argumentos ao executável).
          </p>
        </section>

        <div className="space-y-2 rounded-lg bg-muted/40 p-4">
          <p className="font-medium">Se o link não abrir a conexão automaticamente após o registro, me informe:</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>Seu sistema operacional (Windows ou distribuição Linux)</li>
            <li>A versão do WinBox que você está utilizando (WinBox 3 ou WinBox 4)</li>
            <li>O formato exato do link gerado pelo sistema (ocultando senhas reais)</li>
          </ul>
        </div>
      </CardContent>
    </Card>
  )
}

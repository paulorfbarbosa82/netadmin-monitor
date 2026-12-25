import { Component, type ErrorInfo, type ReactNode } from "react"
import { AlertTriangle, RotateCcw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { SupportLinks } from "./SupportLinks"

interface Props {
  children: ReactNode
}

interface State {
  error: Error | null
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("NetAdmin Monitor - erro não tratado:", error, info.componentStack)
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children

    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4 py-8">
        <Card className="w-full max-w-2xl">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-6 w-6" />
              Ocorreu um erro na aplicação
            </CardTitle>
            <CardDescription>
              Tente recarregar a página. Se o problema persistir, entre em contato com o suporte informando os detalhes abaixo.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <pre className="max-h-40 overflow-auto rounded-md bg-muted p-3 text-xs text-muted-foreground whitespace-pre-wrap">
              {error.message || String(error)}
            </pre>
            <div className="flex flex-wrap items-center gap-3">
              <Button onClick={() => window.location.reload()}>
                <RotateCcw className="mr-2 h-4 w-4" />
                Recarregar página
              </Button>
            </div>
            <div className="space-y-2">
              <p className="text-sm font-medium">Precisa de ajuda?</p>
              <SupportLinks error={error.message || String(error)} />
            </div>
          </CardContent>
        </Card>
      </div>
    )
  }
}

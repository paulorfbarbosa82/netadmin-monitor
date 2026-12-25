"use client"

import { useState } from "react"
import { Download, FileSpreadsheet, Upload, X } from "lucide-react"
import { toast } from "react-hot-toast"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { useImportMetricDefinitions, useImportMetricValues } from "@/hooks/useQueries"
import type { MetricImportResult } from "@/types/api"

const DEF_TEMPLATE = `name,display_name,metric_type,unit,collection_method,interval_seconds,warning_threshold,critical_threshold
cpu_usage,Uso de CPU,gauge,%,snmp,60,80,95
memory_usage,Uso de Memória,gauge,%,snmp,60,85,95
interface_traffic_in,Traáfico de Entrada,counter,bytes/s,snmp,60,,
`

const VALUE_TEMPLATE = `time,device_id,metric_name,value,unit
2026-12-25T12:00:00Z,08c0753b-c3d2-412f-a99a-65d19c39be5a,cpu_usage,42.5,%
`

function downloadTemplate(filename: string, content: string) {
  const blob = new Blob([content], { type: "text/csv;charset=utf-8" })
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

export function MetricImportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [mode, setMode] = useState<"definitions" | "values">("definitions")
  const [file, setFile] = useState<File | null>(null)
  const [result, setResult] = useState<MetricImportResult | null>(null)

  const onDone = (res: MetricImportResult) => {
    setResult(res)
    const ok = res.created + res.updated
    if (res.errors.length) {
      toast.error(`${ok} importada(s), ${res.errors.length} erro(s)`)
    } else {
      toast.success(`${res.created} criada(s), ${res.updated} atualizada(s)`)
    }
  }
  const defImport = useImportMetricDefinitions({ onSuccess: onDone, onError: e => toast.error(e.message) })
  const valImport = useImportMetricValues({ onSuccess: onDone, onError: e => toast.error(e.message) })
  const busy = defImport.isPending || valImport.isPending

  const close = () => {
    setFile(null)
    setResult(null)
    onClose()
  }

  const submit = () => {
    if (!file) return
    setResult(null)
    if (mode === "definitions") defImport.mutate(file)
    else valImport.mutate(file)
  }

  return (
    <Dialog open={open} onOpenChange={o => { if (!o) close() }}>
      <DialogContent className="max-w-2xl max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Importar métricas</DialogTitle>
          <DialogDescription>
            Arquivo CSV (separado por vírgula ou ponto e vírgula) ou JSON. Cabeçalhos não diferenciam maiúsculas/minúsculas.
          </DialogDescription>
        </DialogHeader>

        <div className="flex gap-2">
          <Button type="button" variant={mode === "definitions" ? "default" : "outline"} size="sm" onClick={() => { setMode("definitions"); setResult(null) }}>
            Definições de métricas
          </Button>
          <Button type="button" variant={mode === "values" ? "default" : "outline"} size="sm" onClick={() => { setMode("values"); setResult(null) }}>
            Valores (leituras)
          </Button>
        </div>

        <div className="rounded-md border bg-muted/30 p-3 text-xs space-y-2">
          {mode === "definitions" ? (
            <>
              <p className="font-medium">Colunas da lista de definições</p>
              <p>
                <code>name</code> (obrigatório), <code>display_name</code>, <code>metric_type</code> (gauge/counter/histogram/summary),
                <code>unit</code>, <code>collection_method</code>, <code>collection_params</code> (JSON), <code>interval_seconds</code>,
                <code>retention_days</code>, <code>warning_threshold</code>, <code>critical_threshold</code>, <code>tags</code>, <code>enabled</code>.
              </p>
              <p className="text-muted-foreground">Atualiza definições existentes pelo <code>name</code> ou cria novas.</p>
            </>
          ) : (
            <>
              <p className="font-medium">Colunas dos valores (séries temporais)</p>
              <p>
                <code>time</code> (ISO 8601, obrigatório), <code>device_id</code> (UUID ou nome do equipamento cadastrado, obrigatório),
                <code>metric_name</code> (obrigatório), <code>value</code> (número, obrigatório), <code>interface_id</code>,
                <code>metric_type</code>, <code>unit</code>, <code>labels</code> (JSON), <code>source</code>, <code>quality</code> (good/estimated/interpolated/bad).
              </p>
              <p className="text-muted-foreground">Uma linha por leitura; repete a mesma chave (time + device + métrica) para atualizar o valor.</p>
            </>
          )}
          <Button type="button" variant="link" size="sm" className="h-auto p-0" onClick={() =>
            downloadTemplate(mode === "definitions" ? "modelo-definicoes-metricas.csv" : "modelo-valores-metricas.csv",
              mode === "definitions" ? DEF_TEMPLATE : VALUE_TEMPLATE)
          }>
            <Download className="h-3.5 w-3.5 mr-1" /> Baixar modelo CSV
          </Button>
        </div>

        <div className="space-y-2">
          <label className="text-sm font-medium">Arquivo CSV ou JSON</label>
          <div className="flex items-center gap-2">
            <label className="flex flex-1 cursor-pointer items-center gap-2 rounded-md border border-dashed p-3 text-sm hover:bg-muted/40">
              <FileSpreadsheet className="h-5 w-5 text-muted-foreground" />
              <span className="truncate">{file ? file.name : "Selecionar arquivo..."}</span>
              <input
                type="file"
                accept=".csv,.json,text/csv,application/json"
                className="hidden"
                onChange={e => { setFile(e.target.files?.[0] ?? null); setResult(null) }}
              />
            </label>
            {file && (
              <Button type="button" variant="ghost" size="icon" onClick={() => setFile(null)} title="Remover arquivo">
                <X className="h-4 w-4" />
              </Button>
            )}
          </div>
        </div>

        {result && (
          <div className="rounded-md border p-3 text-sm space-y-2">
            <p>
              Total: <strong>{result.total}</strong> · Criados: <strong>{result.created}</strong> · Atualizados: <strong>{result.updated}</strong> · Erros: <strong>{result.errors.length}</strong>
            </p>
            {result.errors.length > 0 && (
              <ul className="max-h-40 overflow-y-auto text-xs text-destructive space-y-1">
                {result.errors.slice(0, 20).map((e, i) => (
                  <li key={i}>Linha {e.line}: {e.error}</li>
                ))}
                {result.errors.length > 20 && <li>... e mais {result.errors.length - 20} erro(s)</li>}
              </ul>
            )}
          </div>
        )}

        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={close}>Fechar</Button>
          <Button type="button" onClick={submit} disabled={!file || busy}>
            <Upload className="h-4 w-4 mr-2" /> {busy ? "Importando..." : "Importar"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

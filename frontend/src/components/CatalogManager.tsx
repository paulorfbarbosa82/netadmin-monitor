import { useState } from "react"
import { Check, Pencil, Plus, Settings2, X } from "lucide-react"
import { toast } from "react-hot-toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog"
import {
  useSites, useCreateSite, useRenameSite,
  useDeviceTypes, useCreateDeviceType, useUpdateDeviceType,
} from "@/hooks/useQueries"

/** Row with inline rename. `fields` are the editable text inputs (1 for sites, 2 for models). */
function EditableRow({ labels, values, onSave, saving }: {
  labels: string[]; values: string[]; onSave: (v: string[]) => void; saving: boolean
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(values)
  const valid = draft.every(v => v.trim().length > 0)
  const changed = draft.some((v, i) => v.trim() !== values[i])

  if (!editing) {
    return (
      <div className="flex items-center justify-between rounded border px-3 py-2">
        <span className="text-sm">{values.join(" ")}</span>
        <Button type="button" variant="ghost" size="icon" title="Renomear"
          onClick={() => { setDraft(values); setEditing(true) }}>
          <Pencil className="h-4 w-4" />
        </Button>
      </div>
    )
  }
  const save = () => { if (valid && changed) onSave(draft.map(v => v.trim())); else setEditing(false) }
  return (
    <div className="flex items-center gap-2 rounded border px-2 py-1.5">
      {draft.map((v, i) => (
        <Input key={i} autoFocus={i === 0} value={v} placeholder={labels[i]} aria-label={labels[i]}
          onChange={e => setDraft(d => d.map((x, j) => (j === i ? e.target.value : x)))}
          onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); save() } if (e.key === "Escape") setEditing(false) }} />
      ))}
      <Button type="button" size="icon" variant="ghost" title="Salvar" disabled={!valid || saving} onClick={save}>
        <Check className="h-4 w-4" />
      </Button>
      <Button type="button" size="icon" variant="ghost" title="Cancelar" onClick={() => setEditing(false)}>
        <X className="h-4 w-4" />
      </Button>
    </div>
  )
}

function AddRow({ labels, onAdd, saving }: { labels: string[]; onAdd: (v: string[]) => void; saving: boolean }) {
  const [vals, setVals] = useState<string[]>(labels.map(() => ""))
  const valid = vals.every(v => v.trim().length > 0)
  const submit = () => { if (valid) { onAdd(vals.map(v => v.trim())); setVals(labels.map(() => "")) } }
  return (
    <div className="flex items-center gap-2">
      {labels.map((l, i) => (
        <Input key={l} value={vals[i]} placeholder={l} aria-label={l}
          onChange={e => setVals(v => v.map((x, j) => (j === i ? e.target.value : x)))}
          onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); submit() } }} />
      ))}
      <Button type="button" disabled={!valid || saving} onClick={submit}>
        <Plus className="h-4 w-4 mr-1" /> Adicionar
      </Button>
    </div>
  )
}

const fail = (e: Error) => toast.error(e.message)

export function SitesManager({ onCreated }: { onCreated?: (id: string) => void }) {
  const [open, setOpen] = useState(false)
  const { data: sites = [] } = useSites()
  const create = useCreateSite({ onSuccess: (s) => { toast.success(`Site "${s.name}" criado`); onCreated?.(s.id) }, onError: fail })
  const rename = useRenameSite({ onSuccess: (s) => toast.success(`Site renomeado para "${s.name}"`), onError: fail })
  return (
    <>
      <Button type="button" variant="outline" size="icon" title="Adicionar ou renomear sites" onClick={() => setOpen(true)}>
        <Settings2 className="h-4 w-4" />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md" onClick={e => e.stopPropagation()}>
          <DialogHeader>
            <DialogTitle>Sites</DialogTitle>
            <DialogDescription>Adicione um site novo ou renomeie um existente.</DialogDescription>
          </DialogHeader>
          <AddRow labels={["Nome do site"]} saving={create.isPending} onAdd={([name]) => create.mutate({ name })} />
          <div className="max-h-64 space-y-2 overflow-y-auto">
            {sites.length === 0 && <p className="text-sm text-muted-foreground">Nenhum site cadastrado.</p>}
            {sites.map(s => (
              <EditableRow key={s.id + s.name} labels={["Nome do site"]} values={[s.name]} saving={rename.isPending}
                onSave={([name]) => rename.mutate({ id: s.id, name })} />
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}

export function DeviceTypesManager({ onCreated }: { onCreated?: (id: string) => void }) {
  const [open, setOpen] = useState(false)
  const { data: types = [] } = useDeviceTypes()
  const create = useCreateDeviceType({ onSuccess: (t) => { toast.success(`Modelo "${t.manufacturer} ${t.model}" criado`); onCreated?.(t.id) }, onError: fail })
  const update = useUpdateDeviceType({ onSuccess: (t) => toast.success(`Modelo atualizado: ${t.manufacturer} ${t.model}`), onError: fail })
  return (
    <>
      <Button type="button" variant="outline" size="icon" title="Adicionar ou renomear modelos" onClick={() => setOpen(true)}>
        <Settings2 className="h-4 w-4" />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg" onClick={e => e.stopPropagation()}>
          <DialogHeader>
            <DialogTitle>Modelos de dispositivo</DialogTitle>
            <DialogDescription>Adicione um modelo novo ou renomeie fabricante/modelo de um existente.</DialogDescription>
          </DialogHeader>
          <AddRow labels={["Fabricante", "Modelo"]} saving={create.isPending}
            onAdd={([manufacturer, model]) => create.mutate({ manufacturer, model })} />
          <div className="max-h-64 space-y-2 overflow-y-auto">
            {types.length === 0 && <p className="text-sm text-muted-foreground">Nenhum modelo cadastrado.</p>}
            {types.map(t => (
              <EditableRow key={t.id + t.model + t.manufacturer} labels={["Fabricante", "Modelo"]}
                values={[t.manufacturer, t.model]} saving={update.isPending}
                onSave={([manufacturer, model]) => update.mutate({ id: t.id, manufacturer, model })} />
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}

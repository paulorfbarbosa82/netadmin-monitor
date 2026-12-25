"use client"

import * as React from "react"
import { Check, ChevronsUpDown, Plus } from "lucide-react"
import { Command } from "cmdk"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { cn } from "@/lib/utils"

export interface ComboboxProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "onChange" | "value"> {
  value?: string
  onChange: (value: string) => void
  options: string[]
  placeholder?: string
  searchPlaceholder?: string
  emptyMessage?: string
  /** Optional short hint per option (e.g. unit: "%", "Mbps"). */
  hints?: Record<string, string>
}

export const Combobox = React.forwardRef<HTMLButtonElement, ComboboxProps>(
  (
    {
      value,
      onChange,
      options,
      placeholder = "Selecione...",
      searchPlaceholder = "Buscar...",
      emptyMessage = "Nenhuma opção encontrada",
      hints,
      className,
      ...props
    },
    ref
  ) => {
    const [open, setOpen] = React.useState(false)
    const [search, setSearch] = React.useState("")
    const unique = React.useMemo(() => [...new Set(options.filter(Boolean))].sort((a, b) => a.localeCompare(b)), [options])
    const query = search.trim()
    const filtered = query
      ? unique.filter(o => o.toLowerCase().includes(query.toLowerCase()))
      : unique
    const custom = query && !unique.some(o => o.toLowerCase() === query.toLowerCase()) ? query : null

    const select = (next: string) => {
      onChange(next)
      setSearch("")
      setOpen(false)
    }

    return (
      <Popover open={open} onOpenChange={o => { setOpen(o); if (!o) setSearch("") }}>
        <PopoverTrigger
          ref={ref}
          role="combobox"
          aria-expanded={open}
          className={cn(
            "flex h-9 w-full items-center justify-between rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50",
            className
          )}
          {...props}
        >
          <span className={cn("truncate", !value && "text-muted-foreground")}>{value || placeholder}</span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </PopoverTrigger>
        <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
          <Command shouldFilter={false}>
            <div className="flex items-center border-b px-3">
              <Command.Input
                value={search}
                onValueChange={setSearch}
                placeholder={searchPlaceholder}
                className="flex h-9 w-full bg-transparent py-2 text-sm outline-none placeholder:text-muted-foreground"
              />
            </div>
            <Command.List className="max-h-60 overflow-y-auto p-1">
              <Command.Empty className="py-6 text-center text-sm text-muted-foreground">{emptyMessage}</Command.Empty>
              {custom && (
                <Command.Item
                  value={custom}
                  onSelect={() => select(custom)}
                  className="relative flex cursor-pointer select-none items-center rounded-sm px-2 py-1.5 text-sm outline-none hover:bg-accent data-[selected=true]:bg-accent"
                >
                  <Plus className="mr-2 h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">Usar &quot;{custom}&quot;</span>
                </Command.Item>
              )}
              {filtered.map(option => (
                <Command.Item
                  key={option}
                  value={option}
                  onSelect={() => select(option)}
                  className="relative flex cursor-pointer select-none items-center rounded-sm px-2 py-1.5 text-sm outline-none hover:bg-accent data-[selected=true]:bg-accent"
                >
                  <Check className={cn("mr-2 h-3.5 w-3.5 shrink-0", value === option ? "opacity-100" : "opacity-0")} />
                  <span className="truncate">{option}</span>
                  {hints?.[option] && (
                    <span className="ml-auto pl-2 text-xs text-muted-foreground">{hints[option]}</span>
                  )}
                </Command.Item>
              ))}
            </Command.List>
          </Command>
        </PopoverContent>
      </Popover>
    )
  }
)
Combobox.displayName = "Combobox"

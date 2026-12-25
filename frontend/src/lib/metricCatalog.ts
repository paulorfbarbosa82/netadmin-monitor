/** Métricas base exibidas por padrão no Monitoramento e no combobox de regras de alerta. */
export const DEFAULT_METRIC_NAMES = [
  "cpu_usage",
  "memory_usage",
  "interface_traffic_in",
  "interface_traffic_out",
]

export const DEFAULT_METRIC_HINTS: Record<string, string> = {
  cpu_usage: "%",
  memory_usage: "%",
  interface_traffic_in: "Mbps",
  interface_traffic_out: "Mbps",
}

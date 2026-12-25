/**
 * Display units and scaling for the most common monitored metrics.
 * CPU/memory are shown in %; interface traffic in Mbits/s (Mbps).
 */

export interface MetricDisplay {
  unit: string
  /** Convert a raw stored value to the display unit. */
  scale: (value: number, rawUnit?: string | null) => number
  /** Format a value already converted to the display unit. */
  format: (value: number) => string
  /** Short label for chart axis ticks. */
  tick: (value: number) => string
  domain?: [number, number | "auto"]
}

const PERCENT_METRICS = ["cpu_usage", "memory_usage"]

export function isPercentMetric(name: string): boolean {
  const n = name.toLowerCase()
  return PERCENT_METRICS.includes(n) || (n.includes("cpu") && !n.includes("traffic")) || n.includes("memory")
}

export function isTrafficMetric(name: string): boolean {
  return name.toLowerCase().includes("traffic") || name.toLowerCase().includes("throughput")
}

export function metricDisplay(name: string, rawUnit?: string | null): MetricDisplay {
  if (isPercentMetric(name)) {
    return {
      unit: "%",
      scale: (v, u) => {
        if (u && u.toLowerCase().includes("%")) return v
        // 0..1 fractions (e.g. 0.42) are converted to 42%
        return v > 0 && v <= 1 ? v * 100 : v
      },
      format: v => `${v.toFixed(1)}%`,
      tick: v => `${Math.round(v)}%`,
      domain: [0, 100],
    }
  }

  if (isTrafficMetric(name)) {
    return {
      unit: "Mbps",
      scale: (v, u) => {
        const uStr = (u || rawUnit || "").toLowerCase()
        if (/mbps|mbit|mb\/s/.test(uStr)) return v
        if (/byte|octet|b\/s/.test(uStr) && !/bit/.test(uStr)) return (v * 8) / 1_000_000
        if (/bps|bit\/s/.test(uStr) || Math.abs(v) >= 100_000) return v / 1_000_000
        // Sem unidade informada e valor pequeno: assumir Mbps
        return v
      },
      format: v => `${v.toFixed(1)} Mbps`,
      tick: v => `${Math.round(v)}`,
      domain: [0, "auto"],
    }
  }

  return {
    unit: rawUnit || "",
    scale: v => v,
    format: v => `${v.toFixed(2)}${rawUnit ? ` ${rawUnit}` : ""}`,
    tick: v => `${Number(v.toFixed(1))}`,
  }
}

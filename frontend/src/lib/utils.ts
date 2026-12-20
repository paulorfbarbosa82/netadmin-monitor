import { type ClassValue, clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatBytes(bytes: number, decimals = 2): string {
  if (bytes === 0) return '0 B'
  const k = 1024
  const dm = decimals < 0 ? 0 : decimals
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB', 'PB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i]
}

export function formatBitrate(bps: number): string {
  if (bps === 0) return '0 bps'
  const k = 1000
  const sizes = ['bps', 'Kbps', 'Mbps', 'Gbps', 'Tbps']
  const i = Math.floor(Math.log(bps) / Math.log(k))
  return (bps / Math.pow(k, i)).toFixed(2) + ' ' + sizes[i]
}

export function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`
  const seconds = Math.floor(ms / 1000)
  if (seconds < 60) return `${seconds}s`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m ${seconds % 60}s`
  const hours = Math.floor(minutes / 60)
  return `${hours}h ${minutes % 60}m`
}

export function formatUptime(uptime: string | number): string {
  if (typeof uptime === 'number') {
    return formatDuration(uptime * 1000)
  }
  // Parse ISO duration or similar
  return uptime
}

export function getStatusColor(status: string): string {
  const colors: Record<string, string> = {
    online: 'text-status-online bg-status-online/10',
    offline: 'text-status-offline bg-status-offline/10',
    warning: 'text-status-warning bg-status-warning/10',
    maintenance: 'text-status-maintenance bg-status-maintenance/10',
    active: 'text-status-online bg-status-online/10',
    inactive: 'text-status-offline bg-status-offline/10',
    pending: 'text-status-warning bg-status-warning/10',
    error: 'text-status-offline bg-status-offline/10',
    success: 'text-status-online bg-status-online/10',
    firing: 'text-severity-critical bg-severity-critical/10',
    acknowledged: 'text-severity-warning bg-severity-warning/10',
    resolved: 'text-status-online bg-status-online/10',
  }
  return colors[status.toLowerCase()] || 'text-muted-foreground bg-muted'
}

export function getSeverityColor(severity: string): string {
  const colors: Record<string, string> = {
    info: 'text-severity-info bg-severity-info/10 border-severity-info/20',
    warning: 'text-severity-warning bg-severity-warning/10 border-severity-warning/20',
    critical: 'text-severity-critical bg-severity-critical/10 border-severity-critical/20',
    disaster: 'text-severity-disaster bg-severity-disaster/10 border-severity-disaster/20',
  }
  return colors[severity.toLowerCase()] || colors.info
}

export function getSeverityIcon(severity: string): string {
  const icons: Record<string, string> = {
    info: 'ℹ️',
    warning: '⚠️',
    critical: '🔴',
    disaster: '💥',
  }
  return icons[severity.toLowerCase()] || icons.info
}

export function truncate(str: string, length: number): string {
  if (str.length <= length) return str
  return str.slice(0, length) + '...'
}

export function debounce<T extends (...args: unknown[]) => unknown>(
  fn: T,
  delay: number
): (...args: Parameters<T>) => void {
  let timeoutId: ReturnType<typeof setTimeout>
  return (...args: Parameters<T>) => {
    clearTimeout(timeoutId)
    timeoutId = setTimeout(() => fn(...args), delay)
  }
}

export function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}

export function generateId(): string {
  return Math.random().toString(36).substring(2, 15)
}
"use client"

import * as React from "react"
import { Link, useLocation } from "react-router-dom"
import { cn } from "@/lib/utils"
import { ShieldCheck, Radar,
  LayoutDashboard,
  Server,
  Wifi,
  AlertTriangle,
  GitBranch,
  Network,
  Database,
  Settings,
  Monitor,
  HelpCircle,
  ChevronLeft,
  ChevronRight,
  Info,
} from "lucide-react"
import { useUIStore } from "@/store/uiStore"
import { useAuth } from "@/hooks/useAuth"
import { hasPermission } from "@/lib/authApi"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Badge } from "@/components/ui/badge"

const navigation = [
  { name: "Dashboard", href: "/", icon: LayoutDashboard, resource: null as string | null },
  { name: "Dispositivos", href: "/devices", icon: Server, resource: "devices" },
  { name: "Interfaces", href: "/interfaces", icon: Wifi, resource: "devices" },
  { name: "Topologia", href: "/topology", icon: Network, resource: "topology" },
  { name: "Monitoramento", href: "/monitoring", icon: Monitor, resource: "monitoring" },
  { name: "Alertas", href: "/alerts", icon: AlertTriangle, resource: "alerts" },
  { name: "Configuração", href: "/config", icon: GitBranch, resource: "config" },
  { name: "Descoberta SNMP", href: "/snmp", icon: Radar, resource: "snmp" },
  { name: "Integrações", href: "/integrations", icon: Database, resource: "integrations" },
  { name: "Usuários e permissões", href: "/users", icon: ShieldCheck, resource: "users" },
  { name: "Sobre", href: "/about", icon: Info, resource: null as string | null },
  { name: "Ajuda", href: "/help", icon: HelpCircle, resource: null as string | null },
]

export function Sidebar() {
  const authUser = useAuth(st => st.user)
  const pathname = useLocation().pathname
  const { sidebarOpen, toggleSidebar, setSidebarOpen } = useUIStore()

  return (
    <aside
      className={cn(
        "fixed left-0 top-0 z-40 h-screen border-r bg-card transition-all duration-300 ease-in-out",
        sidebarOpen ? "w-64" : "w-16"
      )}
    >
      <div className="flex h-full flex-col">
        {/* Logo */}
        <div className={cn("flex h-16 items-center justify-between border-b px-4", !sidebarOpen && "justify-center")}>
          <Link to="/" className="flex items-center gap-2">
            <svg className="h-8 w-8 text-primary" viewBox="0 0 32 32" fill="none">
              <rect width="32" height="32" rx="6" fill="currentColor" />
              <path d="M8 16L14 22L24 10" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            {sidebarOpen && <span className="font-bold text-xl">NetAdmin</span>}
          </Link>
          <Button
            variant="ghost"
            size="icon"
            onClick={toggleSidebar}
            className="h-8 w-8"
            aria-label={sidebarOpen ? "Recolher menu" : "Expandir menu"}
          >
            {sidebarOpen ? <ChevronLeft className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
          </Button>
        </div>

        {/* Navigation */}
        <ScrollArea className="flex-1">
          <nav className="flex flex-col gap-1 p-2" aria-label="Navegação principal">
            {navigation.filter(item => !item.resource || hasPermission(authUser, item.resource)).map((item) => {
              const isActive = pathname === item.href || (item.href !== "/" && pathname.startsWith(item.href))
              return (
                <Link
                  key={item.name}
                  to={item.href}
                  className={cn(
                    "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                    isActive
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:bg-accent hover:text-accent-foreground",
                    !sidebarOpen && "justify-center"
                  )}
                  title={sidebarOpen ? undefined : item.name}
                >
                  <item.icon className="h-5 w-5 flex-shrink-0" aria-hidden="true" />
                  {sidebarOpen && <span>{item.name}</span>}
                </Link>
              )
            })}
          </nav>
        </ScrollArea>

        {/* Bottom */}
        <div className="border-t p-4">
          <Separator className="mb-4" />
          <div className={cn("flex items-center gap-3", !sidebarOpen && "justify-center")}>
            <div className={cn("flex-1 min-w-0", !sidebarOpen && "hidden")}>
              <p className="text-xs font-medium text-muted-foreground">NetAdmin Monitor</p>
              <p className="text-xs text-muted-foreground">v0.1.0</p>
            </div>
          </div>
        </div>
      </div>
    </aside>
  )
}
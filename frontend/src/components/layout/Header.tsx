"use client"

import { cn } from "@/lib/utils"
import * as React from "react"
import { useTheme } from "next-themes"
import { Moon, Sun, Bell, Search, User, LogOut, Menu, X, HelpCircle } from "lucide-react"
import { useUIStore } from "@/store/uiStore"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuLabel } from "@/components/ui/dropdown-menu"
import { Badge } from "@/components/ui/badge"
import { Link, useNavigate } from "react-router-dom"
import { useAuth } from "@/hooks/useAuth"
import { AccountDialog } from "@/components/account/AccountDialog"
import { Separator } from "@/components/ui/separator"

export function Header() {
  const { theme, setTheme } = useTheme()
  const { sidebarOpen, toggleSidebar, realTimeEnabled, setRealTimeEnabled } = useUIStore()
  const [searchQuery, setSearchQuery] = React.useState("")
  const authUser = useAuth(st => st.user)
  const logout = useAuth(st => st.logout)
  const navigate = useNavigate()
  const [accountOpen, setAccountOpen] = React.useState(false)

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-4 border-b bg-card/95 px-4 backdrop-blur supports-[backdrop-filter]:bg-card/60">
      <Button
        variant="ghost"
        size="icon"
        onClick={toggleSidebar}
        className="md:hidden"
        aria-label={sidebarOpen ? "Fechar menu" : "Abrir menu"}
      >
        {sidebarOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
      </Button>

      <div className="flex-1 flex items-center gap-4">
        <div className="relative flex-1 max-w-md hidden sm:block">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            placeholder="Buscar dispositivos, interfaces, alertas..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="h-9 w-full rounded-md border bg-background px-10 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            aria-label="Buscar"
          />
        </div>
      </div>

      <div className="flex items-center gap-2">
        {/* Real-time toggle */}
        <Button
          variant={realTimeEnabled ? "default" : "outline"}
          size="sm"
          onClick={() => setRealTimeEnabled(!realTimeEnabled)}
          className="gap-1 hidden sm:flex"
        >
          <span className={cn("w-2 h-2 rounded-full", realTimeEnabled ? "bg-status-online animate-pulse" : "bg-muted-foreground")} />
          <span>Tempo Real</span>
        </Button>

        <Separator orientation="vertical" className="h-6 hidden sm:block" />

        {/* Help / support */}
        <Button asChild variant="ghost" size="icon" title="Ajuda e suporte">
          <Link to="/help" aria-label="Ajuda e suporte">
            <HelpCircle className="h-5 w-5" />
          </Link>
        </Button>

        {/* Theme toggle */}
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
          aria-label={theme === "dark" ? "Modo claro" : "Modo escuro"}
        >
          {theme === "dark" ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
        </Button>

        {/* Notifications */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="Notificações">
              <Bell className="h-5 w-5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-80">
            <DropdownMenuLabel>Notificações</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="text-sm text-muted-foreground">Nenhuma notificação nova</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        {/* User menu */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="relative h-9 w-9 rounded-full">
              <User className="h-5 w-5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel className="font-normal">
              <div className="flex flex-col space-y-1">
                <p className="text-sm font-medium">{authUser?.full_name || authUser?.username}</p>
                <p className="text-xs text-muted-foreground">{authUser?.email || (authUser?.groups ?? []).join(", ")}</p>
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => setAccountOpen(true)}>Minha conta</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => { logout(); navigate("/login", { replace: true }) }}>
              <LogOut className="mr-2 h-4 w-4" /> Sair
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <AccountDialog open={accountOpen} onClose={() => setAccountOpen(false)} />
    </header>
  )
}
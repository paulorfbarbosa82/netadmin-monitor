import { useEffect, useState } from "react"
import { Outlet } from "react-router-dom"
import { cn } from "@/lib/utils"
import { useUIStore } from "@/store/uiStore"
import { useAuth } from "@/hooks/useAuth"
import { ForcePasswordChange, AccountDialog } from "@/components/account/AccountDialog"
import { Sidebar } from "./Sidebar"
import { Header } from "./Header"

export function Layout() {
  const { sidebarOpen } = useUIStore()
  const user = useAuth(s => s.user)
  const refreshMe = useAuth(s => s.refreshMe)
  const [accountOpen, setAccountOpen] = useState(false)

  // permissions/groups may have changed since the last login
  useEffect(() => { refreshMe() }, [refreshMe])

  return (
    <div className="flex h-screen bg-background overflow-hidden">
      <Sidebar />
      <div className={cn("flex flex-1 flex-col overflow-hidden transition-all", sidebarOpen ? "ml-64" : "ml-16")}>
        <Header />
        {user?.mfa_required && (
          <div className="flex items-center justify-between bg-destructive/10 px-4 py-2 text-sm text-destructive">
            <span>Um dos seus grupos exige verificação em duas etapas (MFA).</span>
            <button className="underline" onClick={() => setAccountOpen(true)}>Configurar agora</button>
          </div>
        )}
        <main className="flex-1 overflow-auto p-4 md:p-6">
          <Outlet />
        </main>
      </div>
      {user?.must_change_password && <ForcePasswordChange />}
      <AccountDialog open={accountOpen} onClose={() => setAccountOpen(false)} />
    </div>
  )
}

"use client"

import * as React from "react"
import { Routes, Route, Navigate } from "react-router-dom"
import { Layout } from "@/components/layout/Layout"
import { Dashboard } from "@/pages/Dashboard"
import { DevicesPage } from "@/pages/DevicesPage"
import { InterfacesPage } from "@/pages/InterfacesPage"
import { TopologyPage } from "@/pages/TopologyPage"
import { MonitoringPage } from "@/pages/MonitoringPage"
import { AlertsPage } from "@/pages/AlertsPage"
import { ConfigPage } from "@/pages/ConfigPage"
import { IntegrationsPage } from "@/pages/IntegrationsPage"
import { SnmpPage } from "@/pages/SnmpPage"
import { UsersPage } from "@/pages/UsersPage"
import { AboutPage } from "@/pages/AboutPage"
import { HelpPage } from "@/pages/HelpPage"
import { hasPermission } from "@/lib/authApi"
import { LoginPage } from "@/pages/LoginPage"
import { useAuth } from "@/hooks/useAuth"

function Guard({ resource, children }: { resource: string; children: React.ReactNode }) {
  const user = useAuth(s => s.user)
  if (!hasPermission(user, resource)) {
    return (
      <div className="mx-auto mt-16 max-w-md rounded-lg border p-6 text-center">
        <h2 className="text-lg font-semibold">Sem permissão</h2>
        <p className="mt-2 text-sm text-muted-foreground">Seu usuário não tem acesso a esta área. Peça a um administrador para incluí-lo em um grupo com a permissão necessária.</p>
      </div>
    )
  }
  return <>{children}</>
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading } = useAuth()

  if (isLoading) {
    return (
      <div className="flex h-screen items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    )
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />
  }

  return <>{children}</>
}

function PublicRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading } = useAuth()

  if (isLoading) {
    return (
      <div className="flex h-screen items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    )
  }

  if (isAuthenticated) {
    return <Navigate to="/" replace />
  }

  return <>{children}</>
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<PublicRoute><LoginPage /></PublicRoute>} />
      <Route element={<ProtectedRoute><Layout /></ProtectedRoute>}>
        <Route path="/" element={<Dashboard />} />
        <Route path="/devices" element={<Guard resource="devices"><DevicesPage /></Guard>} />
        <Route path="/interfaces" element={<Guard resource="devices"><InterfacesPage /></Guard>} />
        <Route path="/topology" element={<Guard resource="topology"><TopologyPage /></Guard>} />
        <Route path="/monitoring" element={<Guard resource="monitoring"><MonitoringPage /></Guard>} />
        <Route path="/alerts" element={<Guard resource="alerts"><AlertsPage /></Guard>} />
        <Route path="/config" element={<Guard resource="config"><ConfigPage /></Guard>} />
        <Route path="/users" element={<Guard resource="users"><UsersPage /></Guard>} />
        <Route path="/snmp" element={<Guard resource="snmp"><SnmpPage /></Guard>} />
        <Route path="/integrations" element={<Guard resource="integrations"><IntegrationsPage /></Guard>} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="/help" element={<HelpPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

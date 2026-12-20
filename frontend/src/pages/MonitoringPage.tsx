"use client"

import * as React from "react"
import { useState } from "react"
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { MetricsTab } from "./monitoring/MetricsTab"
import { AlertRulesTab } from "./monitoring/AlertRulesTab"
import { MaintenanceTab } from "./monitoring/MaintenanceTab"

export function MonitoringPage() {
  return (
    <div className="space-y-6">
      <div><h1 className="text-3xl font-bold tracking-tight">Monitoramento</h1><p className="text-muted-foreground">Métricas, alertas e manutenção</p></div>
      <Tabs defaultValue="metrics" className="space-y-4"><TabsList><TabsTrigger value="metrics">Métricas</TabsTrigger><TabsTrigger value="alert-rules">Regras de Alerta</TabsTrigger><TabsTrigger value="maintenance">Manutenção</TabsTrigger></TabsList><TabsContent value="metrics"><MetricsTab /></TabsContent><TabsContent value="alert-rules"><AlertRulesTab /></TabsContent><TabsContent value="maintenance"><MaintenanceTab /></TabsContent></Tabs>
    </div>
  )
}
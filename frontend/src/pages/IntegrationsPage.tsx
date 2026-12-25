"use client"

import * as React from "react"
import { useState } from "react"
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { SourcesTab } from "./integrations/SourcesTab"
import { BeeswebTab } from "./integrations/BeeswebTab"
import { MikrotikTab } from "./integrations/MikrotikTab"
import { OltTab } from "./integrations/OltTab"
import { NotificationIntegrationsTab } from "./integrations/NotificationIntegrationsTab"

export function IntegrationsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Integrações</h1>
        <p className="text-muted-foreground">Gerencie conexões com sistemas externos</p>
      </div>

      <Tabs defaultValue="sources" className="space-y-4">
        <TabsList>
          <TabsTrigger value="sources">Fontes</TabsTrigger>
          <TabsTrigger value="notifications">Notificações & Agentes</TabsTrigger>
          <TabsTrigger value="beesweb">Beesweb</TabsTrigger>
          <TabsTrigger value="mikrotik">MikroTik</TabsTrigger>
          <TabsTrigger value="olt">OLT / ONU</TabsTrigger>
        </TabsList>

        <TabsContent value="sources">
          <SourcesTab />
        </TabsContent>

        <TabsContent value="notifications">
          <NotificationIntegrationsTab />
        </TabsContent>

        <TabsContent value="beesweb">
          <BeeswebTab />
        </TabsContent>

        <TabsContent value="mikrotik">
          <MikrotikTab />
        </TabsContent>

        <TabsContent value="olt">
          <OltTab />
        </TabsContent>
      </Tabs>
    </div>
  )
}
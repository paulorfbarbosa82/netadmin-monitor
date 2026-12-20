"use client"

import * as React from "react"
import { useState } from "react"
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { BackupsTab } from "./config/BackupsTab"
import { ChangesTab } from "./config/ChangesTab"
import { TemplatesTab } from "./config/TemplatesTab"
import { GoldenConfigTab } from "./config/GoldenConfigTab"

export function ConfigPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Gerenciamento de Configuração</h1>
        <p className="text-muted-foreground">Backups, deployments, templates e compliance</p>
      </div>

      <Tabs defaultValue="backups" className="space-y-4">
        <TabsList>
          <TabsTrigger value="backups">Backups</TabsTrigger>
          <TabsTrigger value="changes">Mudanças/Deployments</TabsTrigger>
          <TabsTrigger value="templates">Templates</TabsTrigger>
          <TabsTrigger value="golden-config">Golden Config</TabsTrigger>
        </TabsList>

        <TabsContent value="backups">
          <BackupsTab />
        </TabsContent>

        <TabsContent value="changes">
          <ChangesTab />
        </TabsContent>

        <TabsContent value="templates">
          <TemplatesTab />
        </TabsContent>

        <TabsContent value="golden-config">
          <GoldenConfigTab />
        </TabsContent>
      </Tabs>
    </div>
  )
}
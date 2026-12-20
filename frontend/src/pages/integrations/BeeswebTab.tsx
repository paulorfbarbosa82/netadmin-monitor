"use client"

import * as React from "react"
import { useState } from "react"
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { BeeswebClientsTab } from "./BeeswebClientsTab"
import { BeeswebTicketsTab } from "./BeeswebTicketsTab"
import { BeeswebServersTab } from "./BeeswebServersTab"

export function BeeswebTab() {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold">Integração Beesweb</h2>
        <p className="text-muted-foreground">Gerenciamento de clientes, tickets e servidores do Beesweb ISP</p>
      </div>

      <Tabs defaultValue="clients" className="space-y-4">
        <TabsList>
          <TabsTrigger value="clients">Clientes</TabsTrigger>
          <TabsTrigger value="tickets">Tickets</TabsTrigger>
          <TabsTrigger value="servers">Servidores</TabsTrigger>
        </TabsList>

        <TabsContent value="clients">
          <BeeswebClientsTab />
        </TabsContent>

        <TabsContent value="tickets">
          <BeeswebTicketsTab />
        </TabsContent>

        <TabsContent value="servers">
          <BeeswebServersTab />
        </TabsContent>
      </Tabs>
    </div>
  )
}
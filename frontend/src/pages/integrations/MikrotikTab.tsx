"use client"

import * as React from "react"
import { useState } from "react"
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { MikrotikSessionsTab } from "./MikrotikSessionsTab"
import { MikrotikInterfacesTab } from "./MikrotikInterfacesTab"

export function MikrotikTab() {
  return (
    <div className="space-y-6">
      <div><h2 className="text-xl font-semibold">Integração MikroTik</h2><p className="text-muted-foreground">Gerenciamento de sessões PPPoE/Hotspot e interfaces</p></div>
      <Tabs defaultValue="sessions" className="space-y-4"><TabsList><TabsTrigger value="sessions">Sessões PPPoE/Hotspot</TabsTrigger><TabsTrigger value="interfaces">Interfaces</TabsTrigger></TabsList><TabsContent value="sessions"><MikrotikSessionsTab /></TabsContent><TabsContent value="interfaces"><MikrotikInterfacesTab /></TabsContent></Tabs>
    </div>
  )
}
"use client"

import * as React from "react"
import { useState } from "react"
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { OltOnusTab } from "./OltOnusTab"
import { OltPonPortsTab } from "./OltPonPortsTab"

export function OltTab() {
  return (
    <div className="space-y-6">
      <div><h2 className="text-xl font-semibold">OLT / ONU Management</h2><p className="text-muted-foreground">Autorização e monitoramento de ONUs nas OLTs</p></div>
      <Tabs defaultValue="onus" className="space-y-4"><TabsList><TabsTrigger value="onus">ONUs</TabsTrigger><TabsTrigger value="pon-ports">Portas PON</TabsTrigger></TabsList><TabsContent value="onus"><OltOnusTab /></TabsContent><TabsContent value="pon-ports"><OltPonPortsTab /></TabsContent></Tabs>
    </div>
  )
}
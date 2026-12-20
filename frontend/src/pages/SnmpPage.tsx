import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { ProfilesTab } from "./snmp/ProfilesTab"
import { DiscoveryTab } from "./snmp/DiscoveryTab"

export function SnmpPage() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Descoberta SNMP</h1>
        <p className="text-muted-foreground">Cadastre as communities e varra a rede para encontrar equipamentos.</p>
      </div>
      <Tabs defaultValue="discovery" className="space-y-4">
        <TabsList>
          <TabsTrigger value="discovery">Descoberta</TabsTrigger>
          <TabsTrigger value="profiles">Communities</TabsTrigger>
        </TabsList>
        <TabsContent value="discovery"><DiscoveryTab /></TabsContent>
        <TabsContent value="profiles"><ProfilesTab /></TabsContent>
      </Tabs>
    </div>
  )
}

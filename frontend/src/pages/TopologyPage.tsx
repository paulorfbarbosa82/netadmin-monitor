"use client"

import * as React from "react"
import { useState, useCallback } from "react"
import ReactFlow, {
  Node,
  Edge,
  Background,
  Controls,
  MiniMap,
  Panel,
  useNodesState,
  useEdgesState,
  addEdge,
  Connection,
  NodeTypes,
  EdgeTypes,
  Handle,
  Position,
  MarkerType,
  ConnectionMode,
} from "reactflow"
import "reactflow/dist/style.css"
import {
  Server,
  Wifi,
  AlertTriangle,
  Network,
  Search,
  ZoomIn,
  ZoomOut,
  RefreshCw,
  Settings,
  Eye,
  Maximize2,
  Minimize2,
} from "lucide-react"
import { useTopologyGraph, useDeviceNeighbors, useTriggerDiscovery } from "@/hooks/useQueries"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { cn, getStatusColor } from "@/lib/utils"
import { toast } from "react-hot-toast"

const nodeTypes: NodeTypes = {
  device: ({ data }) => {
    const { label, status, management_ip, platform, role, device_id } = data
    return (
      <div className={cn("relative min-w-[180px] p-3 rounded-lg border bg-card shadow-lg", getStatusColor(status))}>
        <div className="flex items-center gap-2 mb-2">
          <div className={cn("w-2 h-2 rounded-full", status === "active" && "bg-status-online", status === "offline" && "bg-status-offline", status === "maintenance" && "bg-status-warning")} />
          <Server className="h-4 w-4" />
          <span className="font-medium truncate">{label}</span>
        </div>
        <div className="text-xs text-muted-foreground space-y-1">
          <div className="flex items-center gap-1"><Wifi className="h-3 w-3" /> {role}</div>
          {management_ip && <div className="flex items-center gap-1"><span className="font-mono">{management_ip}</span></div>}
          {platform && <div className="flex items-center gap-1"><Badge variant="secondary" className="text-xs">{platform}</Badge></div>}
        </div>
        <Handle type="target" position={Position.Top} className="absolute top-0 left-1/2 -translate-x-1/2 -translate-y-1/2" />
        <Handle type="source" position={Position.Bottom} className="absolute bottom-0 left-1/2 -translate-x-1/2 translate-y-1/2" />
        <Handle type="source" position={Position.Left} className="absolute left-0 top-1/2 -translate-x-1/2 translate-y-1/2" />
        <Handle type="source" position={Position.Right} className="absolute right-0 top-1/2 translate-x-1/2 translate-y-1/2" />
      </div>
    )
  },
}

const initialNodes: Node[] = []
const initialEdges: Edge[] = []

export function TopologyPage() {
  const [nodes, setNodes, onNodesChange] = useNodesState(initialNodes)
  const [edges, setEdges, onEdgesChange] = useEdgesState(initialEdges)
  const [viewport, setViewport] = useState({ x: 0, y: 0, zoom: 1 })
  const [search, setSearch] = useState("")
  const [protocolFilter, setProtocolFilter] = useState("")
  const [statusFilter, setStatusFilter] = useState("active")
  const [selectedNode, setSelectedNode] = useState<Node | null>(null)
  const [showPanel, setShowPanel] = useState(false)

  const { data: graphData, isLoading, refetch } = useTopologyGraph({
    protocol: protocolFilter || undefined,
    status: statusFilter || undefined,
  })
  const discoverMutation = useTriggerDiscovery()

  React.useEffect(() => {
    if (graphData) {
      const n = graphData.nodes.length
      const radius = Math.max(150, n * 40)
      setNodes(graphData.nodes.map((node, i): Node => ({
        id: node.id,
        type: "device",
        position: node.x != null && node.y != null
          ? { x: node.x, y: node.y }
          : { x: 400 + radius * Math.cos((2 * Math.PI * i) / Math.max(n, 1)), y: 300 + radius * Math.sin((2 * Math.PI * i) / Math.max(n, 1)) },
        data: { label: node.label, status: node.status, ...node.data, data: node.data },
      })))
      setEdges(graphData.edges.map((e): Edge => ({
        id: e.id,
        source: e.source,
        target: e.target,
        label: [e.source_interface, e.target_interface].filter(Boolean).join(" ↔ ") || undefined,
        animated: e.status === "active",
        markerEnd: { type: MarkerType.ArrowClosed },
      })))
    }
  }, [graphData, setNodes, setEdges])

  const onConnect = useCallback((params: Connection) => setEdges((eds) => addEdge(params, eds)), [setEdges])

  const handleNodeClick = (_: React.MouseEvent, node: Node) => {
    setSelectedNode(node)
    setShowPanel(true)
  }

  const handlePaneClick = () => {
    setSelectedNode(null)
    setShowPanel(false)
  }

  return (
    <div className="flex h-full flex-col">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 p-4 border-b bg-card">
        <div>
          <h1 className="text-2xl font-bold">Topologia de Rede</h1>
          <p className="text-sm text-muted-foreground">Mapa LLDP/CDP da infraestrutura</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative hidden sm:block">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input placeholder="Filtrar dispositivos..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-10 w-64" />
          </div>
          <Select value={protocolFilter} onValueChange={setProtocolFilter}>
            <SelectTrigger className="w-[140px]"><SelectValue placeholder="Protocolo" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="">Todos</SelectItem>
              <SelectItem value="lldp">LLDP</SelectItem>
              <SelectItem value="cdp">CDP</SelectItem>
            </SelectContent>
          </Select>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-[140px]"><SelectValue placeholder="Status" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="active">Ativo</SelectItem>
              <SelectItem value="stale">Desatualizado</SelectItem>
            </SelectContent>
          </Select>
          <Button variant="outline" onClick={() => refetch()} disabled={isLoading}>
            <RefreshCw className={cn("h-4 w-4 mr-2", isLoading && "animate-spin")} />
            Atualizar
          </Button>
          <Button variant="outline" onClick={() => discoverMutation.mutate("1")} disabled={discoverMutation.isPending}>
            <Network className="h-4 w-4 mr-2" />
            Descoberta
          </Button>
        </div>
      </div>

      {/* Main Flow Area */}
      <div className="flex-1 relative">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          nodeTypes={nodeTypes}
          onClick={handlePaneClick}
          fitView
          connectionMode={ConnectionMode.Loose}
          onNodeClick={handleNodeClick}
          attributionPosition="bottom-left"
        >
          <Background color="hsl(var(--muted-foreground))" gap={20} />
          <Controls position="top-left" showInteractive={false} />
          <MiniMap position="bottom-right" />
        </ReactFlow>

        {/* Sidebar Panel */}
        {showPanel && selectedNode && (
          <div className="fixed right-0 top-0 bottom-0 z-40 w-80 bg-card border-l shadow-xl overflow-hidden">
            <div className="h-full flex flex-col">
              <div className="p-4 border-b flex items-center justify-between">
                <h3 className="font-semibold">Detalhes do Dispositivo</h3>
                <Button variant="ghost" size="icon" onClick={() => setShowPanel(false)}><Maximize2 className="h-4 w-4" /></Button>
              </div>
              <ScrollArea className="flex-1 p-4">
                <div className="space-y-4">
                  <div>
                    <h4 className="font-medium">{selectedNode.data.label}</h4>
                    <Badge variant={selectedNode.data.status === "active" ? "success" : "secondary"} className="mt-1">{selectedNode.data.status}</Badge>
                  </div>
                  <Separator />
                  <div className="space-y-2 text-sm">
                    {selectedNode.data.data.management_ip && (
                      <div className="flex items-center gap-2 text-muted-foreground"><span>IP:</span> <code className="font-mono">{selectedNode.data.data.management_ip}</code></div>
                    )}
                    {selectedNode.data.data.platform && (
                      <div className="flex items-center gap-2 text-muted-foreground"><span>Plataforma:</span> <Badge variant="secondary">{selectedNode.data.data.platform}</Badge></div>
                    )}
                    <div className="flex items-center gap-2 text-muted-foreground"><span>Função:</span> <Badge variant="secondary">{selectedNode.data.data.role}</Badge></div>
                    {selectedNode.data.data.site_id && (
                      <div className="flex items-center gap-2 text-muted-foreground"><span>Site:</span> {selectedNode.data.data.site_id}</div>
                    )}
                  </div>
                  <Separator />
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" className="flex-1"><Eye className="h-4 w-4 mr-1" /> Ver Detalhes</Button>
                    <Button variant="outline" size="sm" className="flex-1"><Settings className="h-4 w-4 mr-1" /> Configurar</Button>
                  </div>
                </div>
              </ScrollArea>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
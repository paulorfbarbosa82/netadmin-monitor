# NetAdmin Monitor

Sistema completo de gestão e monitoramento de equipamentos de rede para provedores ISP.

## Stack

### Backend
- **FastAPI** (Python 3.12+) - API REST assíncrona
- **PostgreSQL + TimescaleDB** - Banco de dados principal + séries temporais
- **Redis** - Cache e broker Celery
- **Zabbix 7.0** - Monitoramento (via API JSON-RPC)
- **NetBox 4.0** - CMDB/IPAM (via API REST)
- **Celery** - Tasks assíncronas e agendamento

### Frontend
- **React 18** + **TypeScript** + **Vite**
- **TanStack Query** - Gerenciamento de estado servidor
- **Zustand** - Estado global cliente
- **shadcn/ui** + **Tailwind CSS** - Componentes UI
- **React Flow** - Topologia de rede
- **Recharts** - Gráficos de métricas
- **React Hook Form** + **Zod** - Formulários

### Integrações Suportadas
- **MikroTik** (RouterOS REST API + SSH)
- **Zabbix** (JSON-RPC API)
- **NetBox** (REST API)
- **Beesweb** (ISP Management - browser automation)
- **OLTs**: Huawei, FiberHome, Intelbras (SNMP/CLI)
- **Ubiquiti/UniFi** (UCG, UDM, UniFi OS e UniFi Controller) via conta local de gerência (usuário/senha)
- **SNMP** (v1/v2c) — descoberta de dispositivos, interfaces e coleta de métricas IF-MIB

## Estrutura do Projeto

```
netadmin-monitor/
├── backend/                 # FastAPI Application
│   ├── app/
│   │   ├── api/v1/         # Rotas da API
│   │   ├── core/           # Config, DB, Logging, Security
│   │   ├── integrations/   # Clientes Zabbix, MikroTik, NetBox, Beesweb, OLTs
│   │   ├── models/         # SQLAlchemy Models
│   │   └── main.py         # Entry point
│   ├── pyproject.toml      # Dependencies (Poetry)
│   └── Dockerfile
├── frontend/               # React Application
│   ├── src/
│   │   ├── components/     # UI Components (shadcn/ui)
│   │   ├── pages/          # Page Components
│   │   ├── hooks/          # Custom Hooks (TanStack Query)
│   │   ├── store/          # Zustand Stores
│   │   ├── lib/            # Utils, API Client
│   │   └── types/          # TypeScript Types
│   ├── package.json
│   └── vite.config.ts
├── init-scripts/           # SQL Init Scripts
├── docker-compose.yml      # Full Stack
└── .env.example           # Environment Template
```

## Quick Start

### 1. Clone e Configure
```bash
cd netadmin-monitor
cp .env.example .env
# Edite .env com suas credenciais
```

### 2. Suba a Stack
```bash
docker-compose up -d
```

### 3. Acesse
- **Frontend**: http://localhost:3000
- **Backend API**: http://localhost:8001
- **API Docs**: http://localhost:8001/docs
- **Zabbix**: http://localhost:8080 (Admin/zabbix)
- **NetBox**: http://localhost:8000 (admin/admin_dev)
- **Grafana**: http://localhost:3001 (admin/admin_dev)

### 4. Configure Integrações
1. Acesse **Integrações > Fontes**
2. Adicione suas fontes: Zabbix, NetBox, MikroTik, Beesweb, OLTs
3. Teste as conexões
4. Configure sync automático

## Desenvolvimento

### Backend
```bash
cd backend
poetry install
poetry run uvicorn app.main:app --reload
```

### Frontend
```bash
cd frontend
npm install
npm run dev
```

### Banco de Dados
```bash
# Migrations
cd backend
poetry run alembic revision --autogenerate -m "description"
poetry run alembic upgrade head
```

## Funcionalidades Principais

### Inventário (CMDB)
- Sites, Racks, Dispositivos, Interfaces, IPs, VLANs, Cabos
- Sync bidirecional com NetBox
- Device Types com capabilities (SNMP, SSH, API, NETCONF)

### Monitoramento
- Métricas via Zabbix (CPU, RAM, Interfaces, Temperatura, etc.)
- Regras de alerta customizáveis (threshold, rate, expression)
- Janelas de manutenção
- Dashboards em tempo real (WebSocket)

### Configuração
- Backup automático/agendado (Git, S3, Database)
- Deploy de mudanças com aprovação e rollback
- Templates Jinja2
- Golden Config (compliance)

### Topologia
- Descoberta LLDP/CDP automática
- Mapa interativo (React Flow)
- Vizinhos por dispositivo

### Suporte
- Links de suporte por e-mail (`paulo@pbarbosa.net.br`) e WhatsApp (`wa.me/551498373978`)
- Página de Ajuda com verificações rápidas, botões de contato no header, About/Login e `ErrorBoundary`
- Guia para associar o protocolo `winbox://` ao executável do WinBox (registro manual no Windows via `.reg` e no Linux via `.desktop` + `xdg-mime`)

### Acesso a Equipamentos
- Acesso por perfil (switch SSH/browser, MikroTik WinBox/WebFig, Windows RDP, Linux SSH), manual e SNMP importado
- Nunca armazena senhas; detecção automática por role/plataforma/SNMP `sysDescr`
- Endpoint `GET /api/v1/devices/{id}/access` com opções de acesso (`access_profile` + `auto`)

### Interfaces
- Grid exibindo interfaces de todos os equipamentos cadastrados, com combobox de dispositivos (`"Todos"` preselecionado)
- Descoberta automática de interfaces via SNMP v2c IF-MIB (`public`), bulk-sync SNMP-first
- Ação **Monitorar** no grid: habilita coleta periódica SNMP (a cada 60s) das interfaces marcadas, gravando `interface_traffic_in/out` (Mbps), erros e status operacional em TimescaleDB
- Endpoints: `POST /api/v1/interfaces/{id}/monitor`, `POST /api/v1/interfaces/monitor/collect`
- Migração idempotente `010_interface_monitoring.sql` adiciona `monitored` e `snmp_if_index` a `inventory.interfaces`

### Monitoramento
- Importação de definições e valores de métricas via CSV/JSON (upsert por `name` e `time`+`device_id`+`metric_name`), aceitando `,` ou `;`
- Catálogo base compartilhado (`DEFAULT_METRIC_NAMES`): `cpu_usage`, `memory_usage` (`%`) e `interface_traffic_in/out` (`Mbps`)
- Endpoint `GET /api/v1/monitoring/metric-names` retorna nomes base + importados + regras de alerta
- Gráficos em `%` (CPU/memória) e Mbps (tráfego) com dados reais de `/metrics/query` (fallback de amostra)
- Regras de alerta com combobox de métrica preenchido pelo catálogo unificado

### Configuração

### Integração ISP (Beesweb)
- Lookup clientes (telefone, CPF, contrato, login)
- Sincronização PPPoE/Hotspot
- Tickets/OS
- Financeiro (faturas, liberação por observação)
- OLTs/ONUs e CTOs

### OLTs
- Huawei (MA5600/MA5800)
- FiberHome (AN5516/AN5116/AN6000)
- Intelbras (OLT 4840E)
- Autorização/Desautorização ONUs
- Diagnóstico óptico

## Arquitetura de Dados

### Schemas Principais
- `inventory` - Sites, Devices, Interfaces (com `monitored` e `snmp_if_index`), IPs, VLANs, Cables, Racks
- `monitoring` - Metrics (TimescaleDB hypertable), Alerts, Maintenance
- `config` - Backups, Changes, Templates, Golden Configs, Compliance
- `integrations` - Sources, Sync Jobs, Entity Mappings, Beesweb, MikroTik, OLTs, Topology
- `audit` - Audit Logs, API Keys, Settings, Feature Flags, Notifications

### TimescaleDB Hypertables
- `monitoring.metrics` - Chunk interval 1 dia, compressão após 7 dias
- `monitoring.alert_history` - Chunk interval 1 mês

## Segurança
- JWT Authentication (Access + Refresh tokens)
- API Keys com scopes e rate limiting
- Audit Log imutável
- Row Level Security (preparado)
- Secrets via Environment Variables

## Monitoramento da Aplicação
- Health checks: `/health`, `/ready`
- Métricas Prometheus (preparado)
- Structured Logging (JSON)
- OpenTelemetry (preparado)

## Licença
MIT
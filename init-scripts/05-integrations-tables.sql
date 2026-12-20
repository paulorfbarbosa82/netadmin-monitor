-- NetAdmin Monitor - Integrations & Audit Tables

-- Integration Sources (external systems we sync with)
CREATE TABLE integrations.sources (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(100) NOT NULL,
    slug VARCHAR(100) UNIQUE NOT NULL,
    type VARCHAR(50) NOT NULL, -- zabbix, netbox, beesweb, mikrotik, huawei_olt, fiberhome_olt, intelbras_olt, generic
    -- Connection
    base_url VARCHAR(500),
    api_endpoint VARCHAR(500),
    auth_type VARCHAR(20) DEFAULT 'token', -- token, basic, oauth, api_key, ssh
    credentials JSONB DEFAULT '{}', -- Encrypted or references to vault
    -- Config
    config JSONB DEFAULT '{}',
    -- Sync
    sync_enabled BOOLEAN DEFAULT true,
    sync_interval_minutes INT DEFAULT 60,
    last_sync TIMESTAMPTZ,
    last_sync_status integrations.sync_status DEFAULT 'pending',
    last_sync_error TEXT,
    last_sync_stats JSONB DEFAULT '{}',
    -- Status
    status VARCHAR(20) DEFAULT 'active', -- active, inactive, error, maintenance
    -- Metadata
    description TEXT,
    tags TEXT[] DEFAULT '{}',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_sources_type ON integrations.sources(type);
CREATE INDEX idx_sources_status ON integrations.sources(status);
CREATE INDEX idx_sources_sync ON integrations.sources(sync_enabled, last_sync);

-- Sync Jobs (scheduled or manual sync operations)
CREATE TABLE integrations.sync_jobs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    source_id UUID NOT NULL REFERENCES integrations.sources(id) ON DELETE CASCADE,
    job_type VARCHAR(50) NOT NULL, -- full, incremental, devices, interfaces, metrics, alerts
    trigger VARCHAR(20) DEFAULT 'scheduled', -- scheduled, manual, webhook, event
    status integrations.sync_status NOT NULL DEFAULT 'pending',
    -- Progress
    total_items INT DEFAULT 0,
    processed_items INT DEFAULT 0,
    created_items INT DEFAULT 0,
    updated_items INT DEFAULT 0,
    deleted_items INT DEFAULT 0,
    error_items INT DEFAULT 0,
    -- Details
    stats JSONB DEFAULT '{}',
    errors JSONB DEFAULT '[]',
    -- Timing
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    duration_ms INT,
    -- Trigger info
    triggered_by VARCHAR(100),
    trigger_payload JSONB,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_sync_jobs_source ON integrations.sync_jobs(source_id);
CREATE INDEX idx_sync_jobs_status ON integrations.sync_jobs(status);
CREATE INDEX idx_sync_jobs_started ON integrations.sync_jobs(started_at DESC);

-- Entity Mapping (correlation between our IDs and external system IDs)
CREATE TABLE integrations.entity_mappings (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    source_id UUID NOT NULL REFERENCES integrations.sources(id) ON DELETE CASCADE,
    -- Our entity
    entity_type VARCHAR(50) NOT NULL, -- device, interface, ip, vlan, alert, metric
    entity_id UUID NOT NULL,
    -- External entity
    external_id VARCHAR(200) NOT NULL,
    external_type VARCHAR(50),
    external_data JSONB DEFAULT '{}',
    -- Metadata
    confidence DECIMAL(3,2) DEFAULT 1.0, -- 0-1, how confident we are in the mapping
    mapping_method VARCHAR(20) DEFAULT 'auto', -- auto, manual, import
    -- Sync
    last_synced TIMESTAMPTZ,
    sync_hash VARCHAR(64), -- Hash of external_data for change detection
    -- Status
    status VARCHAR(20) DEFAULT 'active', -- active, stale, orphaned, conflict
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (source_id, entity_type, entity_id)
);

CREATE INDEX idx_entity_mappings_external ON integrations.entity_mappings(source_id, external_id);
CREATE INDEX idx_entity_mappings_our_entity ON integrations.entity_mappings(entity_type, entity_id);
CREATE INDEX idx_entity_mappings_status ON integrations.entity_mappings(status);

-- Beesweb Specific: Client/Contract Sync
CREATE TABLE integrations.beesweb_clients (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    source_id UUID NOT NULL REFERENCES integrations.sources(id) ON DELETE CASCADE,
    -- Beesweb IDs
    beesweb_client_id BIGINT NOT NULL,
    beesweb_contract_id BIGINT,
    beesweb_auth_id BIGINT,
    -- Our correlation
    device_id UUID REFERENCES inventory.devices(id),
    interface_id UUID REFERENCES inventory.interfaces(id),
    -- Client data
    name VARCHAR(200),
    document VARCHAR(20), -- CPF/CNPJ (masked in logs)
    email VARCHAR(200),
    phone VARCHAR(30),
    address TEXT,
    city VARCHAR(100),
    state VARCHAR(2),
    zip_code VARCHAR(10),
    -- Contract
    plan_name VARCHAR(100),
    plan_speed_down BIGINT,
    plan_speed_up BIGINT,
    contract_status VARCHAR(20),
    billing_day INT,
    -- Authentication
    pppoe_username VARCHAR(100),
    pppoe_password_hash VARCHAR(100), -- Hashed, not plaintext
    hotspot_username VARCHAR(100),
    hotspot_password_hash VARCHAR(100),
    static_ip INET,
    static_mac MACADDR,
    -- OLT/ONU
    olt_id UUID,
    onu_serial VARCHAR(100),
    onu_port VARCHAR(50),
    cto_id UUID,
    cto_port VARCHAR(50),
    -- Status
    connection_status VARCHAR(20), -- online, offline, blocked, pending
    last_seen TIMESTAMPTZ,
    last_sync TIMESTAMPTZ DEFAULT NOW(),
    sync_hash VARCHAR(64),
    -- Financial
    has_pending_invoice BOOLEAN DEFAULT false,
    last_invoice_due DATE,
    -- Raw data
    raw_data JSONB DEFAULT '{}',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE UNIQUE INDEX idx_beesweb_client_source ON integrations.beesweb_clients(source_id, beesweb_client_id);
CREATE INDEX idx_beesweb_device ON integrations.beesweb_clients(device_id);
CREATE INDEX idx_beesweb_pppoe ON integrations.beesweb_clients(pppoe_username);
CREATE INDEX idx_beesweb_onu ON integrations.beesweb_clients(onu_serial);
CREATE INDEX idx_beesweb_status ON integrations.beesweb_clients(connection_status);

-- MikroTik Specific: PPPoE Sessions / Hotspot Users
CREATE TABLE integrations.mikrotik_sessions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    source_id UUID NOT NULL REFERENCES integrations.sources(id) ON DELETE CASCADE,
    device_id UUID NOT NULL REFERENCES inventory.devices(id) ON DELETE CASCADE,
    -- Session
    session_id VARCHAR(100) NOT NULL,
    username VARCHAR(100) NOT NULL,
    service VARCHAR(20) NOT NULL, -- pppoe, hotspot, pptp, l2tp, sstp, ovpn
    -- Network
    ip INET,
    ipv6_prefix INET,
    caller_id MACADDR,
    -- Interface
    interface_name VARCHAR(100),
    interface_id UUID REFERENCES inventory.interfaces(id),
    -- Timing
    uptime INTERVAL,
    idle_time INTERVAL,
    -- Traffic
    bytes_in BIGINT DEFAULT 0,
    bytes_out BIGINT DEFAULT 0,
    packets_in BIGINT DEFAULT 0,
    packets_out BIGINT DEFAULT 0,
    -- Rate limits
    rate_limit_down BIGINT,
    rate_limit_up BIGINT,
    -- Status
    status VARCHAR(20) DEFAULT 'active',
    last_update TIMESTAMPTZ DEFAULT NOW(),
    -- Raw
    raw_data JSONB DEFAULT '{}',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_mikrotik_sessions_device ON integrations.mikrotik_sessions(device_id);
CREATE INDEX idx_mikrotik_sessions_username ON integrations.mikrotik_sessions(username);
CREATE INDEX idx_mikrotik_sessions_interface ON integrations.mikrotik_sessions(interface_id);
CREATE INDEX idx_mikrotik_sessions_status ON integrations.mikrotik_sessions(status);

-- OLT Specific: ONU Authorization
CREATE TABLE integrations.olt_onus (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    source_id UUID NOT NULL REFERENCES integrations.sources(id) ON DELETE CASCADE,
    device_id UUID NOT NULL REFERENCES inventory.devices(id) ON DELETE CASCADE,
    -- OLT Details
    pon_port VARCHAR(50) NOT NULL,
    onu_id INT NOT NULL,
    serial_number VARCHAR(100) NOT NULL,
    -- Status
    status VARCHAR(20) DEFAULT 'unknown', -- online, offline, rogue, unauthorized, auth_failed
    auth_status VARCHAR(20) DEFAULT 'pending', -- authorized, unauthorized, pending, rejected
    -- Client correlation
    beesweb_client_id UUID REFERENCES integrations.beesweb_clients(id),
    -- Signal
    rx_power DECIMAL(5,2),
    tx_power DECIMAL(5,2),
    distance DECIMAL(6,2),
    -- Profile
    profile_name VARCHAR(100),
    line_profile VARCHAR(100),
    service_profile VARCHAR(100),
    -- VLAN
    ctag INT,
    stag INT,
    -- Timing
    last_online TIMESTAMPTZ,
    last_offline TIMESTAMPTZ,
    registered_at TIMESTAMPTZ,
    last_sync TIMESTAMPTZ DEFAULT NOW(),
    -- Raw
    raw_data JSONB DEFAULT '{}',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (source_id, pon_port, onu_id)
);

CREATE INDEX idx_olt_onus_device ON integrations.olt_onus(device_id);
CREATE INDEX idx_olt_onus_serial ON integrations.olt_onus(serial_number);
CREATE INDEX idx_olt_onus_status ON integrations.olt_onus(status);
CREATE INDEX idx_olt_onus_beesweb ON integrations.olt_onus(beesweb_client_id);

-- Topology (LLDP/CDP neighbors)
CREATE TABLE integrations.topology_links (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    source_id UUID REFERENCES integrations.sources(id),
    -- Local
    local_device_id UUID NOT NULL REFERENCES inventory.devices(id) ON DELETE CASCADE,
    local_interface_id UUID REFERENCES inventory.interfaces(id) ON DELETE SET NULL,
    local_interface_name VARCHAR(100),
    local_chassis_id VARCHAR(100),
    local_port_id VARCHAR(100),
    local_port_desc VARCHAR(200),
    local_sys_name VARCHAR(200),
    local_sys_desc TEXT,
    local_mgmt_addr INET,
    -- Remote
    remote_device_id UUID REFERENCES inventory.devices(id) ON DELETE SET NULL,
    remote_interface_id UUID REFERENCES inventory.interfaces(id) ON DELETE SET NULL,
    remote_interface_name VARCHAR(100),
    remote_chassis_id VARCHAR(100),
    remote_port_id VARCHAR(100),
    remote_port_desc VARCHAR(200),
    remote_sys_name VARCHAR(200),
    remote_sys_desc TEXT,
    remote_mgmt_addr INET,
    remote_platform VARCHAR(100),
    remote_capabilities JSONB DEFAULT '[]',
    -- Protocol
    protocol VARCHAR(10) DEFAULT 'lldp', -- lldp, cdp
    -- Status
    status VARCHAR(20) DEFAULT 'active', -- active, stale, removed
    last_seen TIMESTAMPTZ DEFAULT NOW(),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_topo_local_device ON integrations.topology_links(local_device_id);
CREATE INDEX idx_topo_remote_device ON integrations.topology_links(remote_device_id);
CREATE INDEX idx_topo_local_iface ON integrations.topology_links(local_interface_id);
CREATE INDEX idx_topo_status ON integrations.topology_links(status);
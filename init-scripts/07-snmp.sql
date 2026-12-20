-- SNMP: communities (encrypted) and network discovery. Idempotent: safe to run on every start.
CREATE TABLE IF NOT EXISTS integrations.snmp_profiles (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(100) NOT NULL UNIQUE,
    version VARCHAR(5) NOT NULL DEFAULT 'v2c',
    community_enc TEXT NOT NULL,
    port INTEGER NOT NULL DEFAULT 161,
    timeout_seconds DOUBLE PRECISION NOT NULL DEFAULT 2,
    retries INTEGER NOT NULL DEFAULT 1,
    description TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS integrations.discovery_scans (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(150),
    targets TEXT NOT NULL,
    profile_ids UUID[] NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'pending',
    total_hosts INTEGER NOT NULL DEFAULT 0,
    scanned_hosts INTEGER NOT NULL DEFAULT 0,
    found_hosts INTEGER NOT NULL DEFAULT 0,
    error TEXT,
    started_at TIMESTAMPTZ,
    finished_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS integrations.discovered_devices (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    scan_id UUID REFERENCES integrations.discovery_scans(id) ON DELETE CASCADE,
    ip INET NOT NULL,
    profile_id UUID REFERENCES integrations.snmp_profiles(id) ON DELETE SET NULL,
    sys_name VARCHAR(255),
    sys_descr TEXT,
    sys_object_id VARCHAR(255),
    sys_uptime_seconds BIGINT,
    sys_location VARCHAR(255),
    sys_contact VARCHAR(255),
    vendor VARCHAR(100),
    suggested_role VARCHAR(30) DEFAULT 'other',
    status VARCHAR(20) NOT NULL DEFAULT 'new',
    device_id UUID REFERENCES inventory.devices(id) ON DELETE SET NULL,
    discovered_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (scan_id, ip)
);
CREATE INDEX IF NOT EXISTS idx_discovered_ip ON integrations.discovered_devices (ip);
CREATE INDEX IF NOT EXISTS idx_discovered_status ON integrations.discovered_devices (status);

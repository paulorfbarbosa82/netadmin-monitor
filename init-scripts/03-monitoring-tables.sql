-- NetAdmin Monitor - Monitoring Tables (TimescaleDB hypertables)

-- Metrics (TimescaleDB hypertable)
CREATE TABLE monitoring.metrics (
    time TIMESTAMPTZ NOT NULL,
    device_id UUID NOT NULL REFERENCES inventory.devices(id) ON DELETE CASCADE,
    interface_id UUID REFERENCES inventory.interfaces(id) ON DELETE SET NULL,
    metric_name VARCHAR(100) NOT NULL,
    metric_type monitoring.metric_type NOT NULL DEFAULT 'gauge',
    value DOUBLE PRECISION NOT NULL,
    unit VARCHAR(20),
    -- Labels for high cardinality (stored as JSONB for flexibility)
    labels JSONB DEFAULT '{}',
    -- Source tracking
    source VARCHAR(50) DEFAULT 'zabbix', -- zabbix, snmp, api, netbox
    source_item_id VARCHAR(100),
    -- Quality
    quality VARCHAR(20) DEFAULT 'good', -- good, estimated, interpolated, bad
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Convert to hypertable
SELECT create_hypertable('monitoring.metrics', 'time',
    chunk_time_interval => INTERVAL '1 day',
    if_not_exists => TRUE,
    migrate_data => TRUE
);

-- Indexes for common queries
CREATE INDEX idx_metrics_device_time ON monitoring.metrics (device_id, time DESC);
CREATE INDEX idx_metrics_interface_time ON monitoring.metrics (interface_id, time DESC);
CREATE INDEX idx_metrics_name_time ON monitoring.metrics (metric_name, time DESC);
CREATE INDEX idx_metrics_labels ON monitoring.metrics USING GIN (labels);

-- Enable compression (after data exists)
-- ALTER TABLE monitoring.metrics SET (
--     timescaledb.compress,
--     timescaledb.compress_segmentby = 'device_id, interface_id, metric_name',
--     timescaledb.compress_orderby = 'time DESC'
-- );
-- SELECT add_compression_policy('monitoring.metrics', INTERVAL '7 days');

-- Metric Definitions (what we collect)
CREATE TABLE monitoring.metric_definitions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    device_type_id UUID REFERENCES inventory.device_types(id) ON DELETE CASCADE,
    name VARCHAR(100) NOT NULL,
    display_name VARCHAR(100),
    metric_type monitoring.metric_type NOT NULL DEFAULT 'gauge',
    unit VARCHAR(20),
    description TEXT,
    -- Collection
    collection_method VARCHAR(50) DEFAULT 'snmp', -- snmp, api, ssh, zabbix
    collection_params JSONB DEFAULT '{}', -- OID, API path, command, etc.
    interval_seconds INT DEFAULT 60,
    retention_days INT DEFAULT 30,
    -- Thresholds
    warning_threshold DOUBLE PRECISION,
    critical_threshold DOUBLE PRECISION,
    -- Transform
    transform_expression TEXT, -- e.g., "value / 1024 / 1024" for bytes to MB
    -- Tags
    tags TEXT[] DEFAULT '{}',
    enabled BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (device_type_id, name)
);

CREATE INDEX idx_metric_defs_device_type ON monitoring.metric_definitions(device_type_id);

-- Alert Rules
CREATE TABLE monitoring.alert_rules (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(200) NOT NULL,
    description TEXT,
    -- Scope
    device_type_id UUID REFERENCES inventory.device_types(id),
    site_id UUID REFERENCES inventory.sites(id),
    device_tags TEXT[] DEFAULT '{}',
    interface_tags TEXT[] DEFAULT '{}',
    -- Condition (PromQL-like or simple expression)
    condition_type VARCHAR(20) DEFAULT 'threshold', -- threshold, rate, anomaly, expression
    metric_name VARCHAR(100) NOT NULL,
    operator VARCHAR(10) DEFAULT '>', -- >, <, >=, <=, ==, !=
    threshold_value DOUBLE PRECISION,
    threshold_duration INTERVAL DEFAULT '5m',
    expression TEXT, -- For complex expressions
    -- Severity
    severity VARCHAR(20) NOT NULL DEFAULT 'warning', -- info, warning, critical, disaster
    -- Notification
    notification_channels JSONB DEFAULT '[]', -- [{type: "whatsapp", target: "group_id"}, ...]
    notification_template TEXT,
    -- Lifecycle
    auto_resolve BOOLEAN DEFAULT true,
    resolve_condition TEXT,
    -- Schedule
    active_days TEXT[] DEFAULT '{"mon","tue","wed","thu","fri","sat","sun"}',
    active_time_start TIME DEFAULT '00:00',
    active_time_end TIME DEFAULT '23:59',
    -- Status
    enabled BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    created_by VARCHAR(100)
);

CREATE INDEX idx_alert_rules_device_type ON monitoring.alert_rules(device_type_id);
CREATE INDEX idx_alert_rules_site ON monitoring.alert_rules(site_id);
CREATE INDEX idx_alert_rules_enabled ON monitoring.alert_rules(enabled);

-- Active Alerts
CREATE TABLE monitoring.active_alerts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    rule_id UUID NOT NULL REFERENCES monitoring.alert_rules(id) ON DELETE CASCADE,
    device_id UUID NOT NULL REFERENCES inventory.devices(id) ON DELETE CASCADE,
    interface_id UUID REFERENCES inventory.interfaces(id) ON DELETE SET NULL,
    -- Alert details
    severity VARCHAR(20) NOT NULL,
    message TEXT NOT NULL,
    value DOUBLE PRECISION,
    threshold_value DOUBLE PRECISION,
    -- Labels at trigger time
    labels JSONB DEFAULT '{}',
    -- State
    status VARCHAR(20) DEFAULT 'firing', -- firing, acknowledged, resolved
    acknowledged_by VARCHAR(100),
    acknowledged_at TIMESTAMPTZ,
    resolved_at TIMESTAMPTZ,
    -- Zabbix correlation
    zabbix_event_id BIGINT,
    zabbix_trigger_id BIGINT,
    -- Timing
    started_at TIMESTAMPTZ DEFAULT NOW(),
    last_update TIMESTAMPTZ DEFAULT NOW(),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_active_alerts_device ON monitoring.active_alerts(device_id);
CREATE INDEX idx_active_alerts_status ON monitoring.active_alerts(status);
CREATE INDEX idx_active_alerts_severity ON monitoring.active_alerts(severity);
CREATE INDEX idx_active_alerts_zabbix ON monitoring.active_alerts(zabbix_event_id);

-- Alert History (for reporting)
CREATE TABLE monitoring.alert_history (
    id UUID NOT NULL DEFAULT uuid_generate_v4(),
    rule_id UUID REFERENCES monitoring.alert_rules(id),
    device_id UUID NOT NULL REFERENCES inventory.devices(id) ON DELETE CASCADE,
    interface_id UUID REFERENCES inventory.interfaces(id) ON DELETE SET NULL,
    severity VARCHAR(20) NOT NULL,
    message TEXT NOT NULL,
    value DOUBLE PRECISION,
    threshold_value DOUBLE PRECISION,
    labels JSONB DEFAULT '{}',
    status VARCHAR(20) NOT NULL,
    acknowledged_by VARCHAR(100),
    acknowledged_at TIMESTAMPTZ,
    resolved_at TIMESTAMPTZ,
    started_at TIMESTAMPTZ NOT NULL,
    ended_at TIMESTAMPTZ,
    duration INTERVAL,
    zabbix_event_id BIGINT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    PRIMARY KEY (id, started_at)
);

SELECT create_hypertable('monitoring.alert_history', 'started_at',
    chunk_time_interval => INTERVAL '1 month',
    if_not_exists => TRUE
);

CREATE INDEX idx_alert_history_device ON monitoring.alert_history(device_id);
CREATE INDEX idx_alert_history_started ON monitoring.alert_history(started_at DESC);

-- Maintenance Windows
CREATE TABLE monitoring.maintenance_windows (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(200) NOT NULL,
    description TEXT,
    -- Scope
    device_ids UUID[] DEFAULT '{}',
    site_ids UUID[] DEFAULT '{}',
    device_tags TEXT[] DEFAULT '{}',
    -- Schedule
    start_time TIMESTAMPTZ NOT NULL,
    end_time TIMESTAMPTZ NOT NULL,
    recurrence_rule TEXT, -- RRULE format
    -- Type
    type VARCHAR(20) DEFAULT 'disable_alerts', -- disable_alerts, read_only, data_collection
    -- Status
    status VARCHAR(20) DEFAULT 'scheduled', -- scheduled, active, completed, cancelled
    -- Zabbix correlation
    zabbix_maintenance_id VARCHAR(50),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    created_by VARCHAR(100)
);

CREATE INDEX idx_maint_windows_time ON monitoring.maintenance_windows(start_time, end_time);
CREATE INDEX idx_maint_windows_status ON monitoring.maintenance_windows(status);

-- Zabbix Sync Log
CREATE TABLE monitoring.zabbix_sync_log (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    operation VARCHAR(50) NOT NULL, -- host_create, host_update, template_link, etc.
    object_type VARCHAR(50), -- host, template, item, trigger, graph
    object_id VARCHAR(100),
    device_id UUID REFERENCES inventory.devices(id),
    status integrations.sync_status NOT NULL,
    request JSONB,
    response JSONB,
    error TEXT,
    duration_ms INT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_zabbix_sync_device ON monitoring.zabbix_sync_log(device_id);
CREATE INDEX idx_zabbix_sync_time ON monitoring.zabbix_sync_log(created_at DESC);
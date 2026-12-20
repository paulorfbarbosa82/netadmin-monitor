-- NetAdmin Monitor - Audit & System Tables

-- Audit Log (immutable, append-only)
CREATE TABLE audit.audit_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    -- Who
    user_id VARCHAR(100),
    user_name VARCHAR(200),
    user_ip INET,
    user_agent TEXT,
    session_id VARCHAR(100),
    -- What
    action VARCHAR(50) NOT NULL, -- create, read, update, delete, execute, login, logout, sync, backup, deploy
    resource_type VARCHAR(50) NOT NULL, -- device, interface, config, alert, template, user, etc.
    resource_id UUID,
    resource_name VARCHAR(200),
    -- Details
    old_values JSONB,
    new_values JSONB,
    diff JSONB,
    -- Context
    request_id VARCHAR(100),
    endpoint VARCHAR(200),
    method VARCHAR(10),
    status_code INT,
    -- Result
    success BOOLEAN NOT NULL DEFAULT true,
    error_message TEXT,
    duration_ms INT,
    -- Metadata
    tags TEXT[] DEFAULT '{}',
    extra JSONB DEFAULT '{}',
    -- Timing
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Partition by month for performance
-- (TimescaleDB doesn't support native partitioning on non-hypertables easily,
--  but we can use pg_partman or native partitioning)
-- For now, just index heavily
CREATE INDEX idx_audit_user ON audit.audit_logs(user_id);
CREATE INDEX idx_audit_resource ON audit.audit_logs(resource_type, resource_id);
CREATE INDEX idx_audit_action ON audit.audit_logs(action);
CREATE INDEX idx_audit_created ON audit.audit_logs(created_at DESC);
CREATE INDEX idx_audit_request ON audit.audit_logs(request_id);
CREATE INDEX idx_audit_tags ON audit.audit_logs USING GIN(tags);

-- API Keys (for external integrations)
CREATE TABLE audit.api_keys (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(100) NOT NULL,
    key_hash VARCHAR(64) NOT NULL, -- SHA256 of the key
    key_prefix VARCHAR(8) NOT NULL, -- First 8 chars for identification
    -- Scopes
    scopes TEXT[] DEFAULT '{}', -- read:devices, write:configs, admin:all, etc.
    -- Rate limiting
    rate_limit INT DEFAULT 1000, -- requests per hour
    rate_limit_window VARCHAR(20) DEFAULT 'hour',
    -- IP restrictions
    allowed_ips CIDR[],
    -- Status
    status VARCHAR(20) DEFAULT 'active', -- active, revoked, expired
    expires_at TIMESTAMPTZ,
    last_used_at TIMESTAMPTZ,
    use_count BIGINT DEFAULT 0,
    -- Ownership
    created_by VARCHAR(100) NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_api_keys_hash ON audit.api_keys(key_hash);
CREATE INDEX idx_api_keys_prefix ON audit.api_keys(key_prefix);
CREATE INDEX idx_api_keys_status ON audit.api_keys(status);

-- System Settings (key-value store)
CREATE TABLE audit.system_settings (
    key VARCHAR(100) PRIMARY KEY,
    value JSONB NOT NULL,
    description TEXT,
    is_secret BOOLEAN DEFAULT false,
    category VARCHAR(50) DEFAULT 'general',
    updated_by VARCHAR(100),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Default settings
INSERT INTO audit.system_settings (key, value, description, category) VALUES
('app.name', '"NetAdmin Monitor"', 'Application name', 'general'),
('app.version', '"0.1.0"', 'Application version', 'general'),
('app.timezone', '"America/Sao_Paulo"', 'Default timezone', 'general'),
('app.maintenance_mode', 'false', 'Maintenance mode flag', 'general'),
('sync.default_interval', '60', 'Default sync interval in minutes', 'sync'),
('sync.batch_size', '100', 'Default batch size for sync operations', 'sync'),
('monitoring.default_retention_days', '30', 'Default metric retention', 'monitoring'),
('monitoring.compression_after_days', '7', 'Days before compressing metrics', 'monitoring'),
('alerts.auto_acknowledge_timeout', '3600', 'Auto-acknowledge timeout (seconds)', 'alerts'),
('config.backup_retention_days', '365', 'Config backup retention', 'config'),
('config.max_backups_per_device', '100', 'Max backups to keep per device', 'config'),
('integrations.zabbix_timeout', '30', 'Zabbix API timeout (seconds)', 'integrations'),
('integrations.netbox_timeout', '30', 'NetBox API timeout (seconds)', 'integrations'),
('integrations.mikrotik_timeout', '15', 'MikroTik API timeout (seconds)', 'integrations')
ON CONFLICT (key) DO NOTHING;

-- Feature Flags
CREATE TABLE audit.feature_flags (
    key VARCHAR(100) PRIMARY KEY,
    enabled BOOLEAN NOT NULL DEFAULT false,
    description TEXT,
    rollout_percentage INT DEFAULT 0, -- 0-100 for gradual rollout
    target_users TEXT[] DEFAULT '{}', -- Specific user IDs
    target_roles TEXT[] DEFAULT '{}', -- Roles that get access
    created_by VARCHAR(100),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

INSERT INTO audit.feature_flags (key, enabled, description) VALUES
('feature.topology_map', true, 'Network topology visualization'),
('feature.config_push', true, 'Configuration push/deploy'),
('feature.golden_config', true, 'Golden config compliance'),
('feature.beesweb_sync', true, 'Beesweb ISP integration'),
('feature.olt_management', true, 'OLT/ONU management'),
('feature.mikrotik_api', true, 'MikroTik REST API'),
('feature.real_time_metrics', true, 'WebSocket real-time metrics'),
('feature.ai_assistant', false, 'AI-powered troubleshooting')
ON CONFLICT (key) DO NOTHING;

-- User Preferences
CREATE TABLE audit.user_preferences (
    user_id VARCHAR(100) PRIMARY KEY,
    preferences JSONB DEFAULT '{}',
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Notifications (in-app)
CREATE TABLE audit.notifications (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id VARCHAR(100) NOT NULL,
    type VARCHAR(50) NOT NULL, -- info, warning, error, success, alert
    title VARCHAR(200) NOT NULL,
    message TEXT,
    -- Action
    action_url VARCHAR(500),
    action_label VARCHAR(100),
    -- Related
    resource_type VARCHAR(50),
    resource_id UUID,
    -- Status
    read BOOLEAN DEFAULT false,
    read_at TIMESTAMPTZ,
    -- Timing
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_notifications_user ON audit.notifications(user_id, read, created_at DESC);
CREATE INDEX idx_notifications_resource ON audit.notifications(resource_type, resource_id);
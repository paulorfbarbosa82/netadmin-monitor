-- NetAdmin Monitor - Config Management & Audit Tables

-- Configuration Backups
CREATE TABLE config.backups (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    device_id UUID NOT NULL REFERENCES inventory.devices(id) ON DELETE CASCADE,
    -- Content
    content TEXT NOT NULL,
    content_hash VARCHAR(64) NOT NULL, -- SHA256
    format VARCHAR(20) DEFAULT 'text', -- text, json, xml, binary
    -- Metadata
    backup_type VARCHAR(20) DEFAULT 'scheduled', -- scheduled, manual, pre_change, post_change
    triggered_by VARCHAR(100),
    change_id UUID, -- Reference to config.changes
    -- Versioning
    version VARCHAR(50),
    label VARCHAR(100),
    description TEXT,
    -- Storage
    stored_in VARCHAR(20) DEFAULT 'database', -- database, git, s3, file
    storage_path VARCHAR(500),
    -- Size
    size_bytes BIGINT,
    -- Status
    status VARCHAR(20) DEFAULT 'completed', -- pending, completed, failed
    error TEXT,
    -- Timing
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_backups_device ON config.backups(device_id);
CREATE INDEX idx_backups_hash ON config.backups(content_hash);
CREATE INDEX idx_backups_time ON config.backups(created_at DESC);
CREATE INDEX idx_backups_type ON config.backups(backup_type);

-- Configuration Changes (Deployments)
CREATE TABLE config.changes (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(200) NOT NULL,
    description TEXT,
    -- Scope
    device_ids UUID[] NOT NULL DEFAULT '{}',
    -- Change details
    change_type VARCHAR(50) NOT NULL, -- push_config, template_render, ansible_playbook, script
    source_type VARCHAR(20) DEFAULT 'git', -- git, direct, template
    source_ref VARCHAR(500), -- Git commit, branch, tag, or template name
    content TEXT, -- Direct content if not from git
    -- Variables
    variables JSONB DEFAULT '{}',
    -- Execution
    status config.config_status NOT NULL DEFAULT 'pending',
    execution_mode VARCHAR(20) DEFAULT 'parallel', -- parallel, sequential, rolling
    rollback_on_failure BOOLEAN DEFAULT true,
    -- Approval
    requires_approval BOOLEAN DEFAULT true,
    approved_by VARCHAR(100),
    approved_at TIMESTAMPTZ,
    -- Scheduling
    scheduled_at TIMESTAMPTZ,
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    -- Results
    results JSONB DEFAULT '[]', -- Per-device results
    summary JSONB DEFAULT '{}',
    error TEXT,
    -- Rollback
    rollback_id UUID REFERENCES config.changes(id),
    rolled_back_at TIMESTAMPTZ,
    -- Audit
    created_by VARCHAR(100) NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_changes_status ON config.changes(status);
CREATE INDEX idx_changes_scheduled ON config.changes(scheduled_at);
CREATE INDEX idx_changes_created ON config.changes(created_at DESC);

-- Change Device Results (detail per device)
CREATE TABLE config.change_device_results (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    change_id UUID NOT NULL REFERENCES config.changes(id) ON DELETE CASCADE,
    device_id UUID NOT NULL REFERENCES inventory.devices(id) ON DELETE CASCADE,
    status config.config_status NOT NULL DEFAULT 'pending',
    -- Pre-change
    pre_backup_id UUID REFERENCES config.backups(id),
    pre_hash VARCHAR(64),
    -- Post-change
    post_backup_id UUID REFERENCES config.backups(id),
    post_hash VARCHAR(64),
    -- Diff
    diff TEXT,
    diff_summary JSONB DEFAULT '{}',
    -- Execution
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    duration_ms INT,
    output TEXT,
    error TEXT,
    -- Rollback
    rolled_back BOOLEAN DEFAULT false,
    rollback_output TEXT,
    rollback_error TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_change_results_change ON config.change_device_results(change_id);
CREATE INDEX idx_change_results_device ON config.change_device_results(device_id);
CREATE INDEX idx_change_results_status ON config.change_device_results(status);

-- Configuration Templates (Jinja2)
CREATE TABLE config.templates (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(200) NOT NULL,
    slug VARCHAR(200) UNIQUE NOT NULL,
    description TEXT,
    device_type_id UUID REFERENCES inventory.device_types(id),
    -- Template content
    content TEXT NOT NULL,
    content_hash VARCHAR(64) NOT NULL,
    -- Variables schema (JSON Schema)
    variables_schema JSONB DEFAULT '{}',
    -- Versioning
    version VARCHAR(50) DEFAULT '1.0',
    is_active BOOLEAN DEFAULT true,
    -- Tags
    tags TEXT[] DEFAULT '{}',
    -- Audit
    created_by VARCHAR(100),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_templates_device_type ON config.templates(device_type_id);
CREATE INDEX idx_templates_active ON config.templates(is_active);

-- Golden Config (Compliance)
CREATE TABLE config.golden_configs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(200) NOT NULL,
    description TEXT,
    device_type_id UUID REFERENCES inventory.device_types(id),
    -- Rules
    rules JSONB NOT NULL DEFAULT '[]', -- [{type: "contains", pattern: "...", severity: "critical"}, ...]
    -- Compliance
    compliance_threshold DECIMAL(5,2) DEFAULT 100.0, -- % of rules that must pass
    -- Schedule
    check_interval_hours INT DEFAULT 24,
    -- Status
    enabled BOOLEAN DEFAULT true,
    last_check TIMESTAMPTZ,
    created_by VARCHAR(100),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_golden_device_type ON config.golden_configs(device_type_id);

-- Compliance Results
CREATE TABLE config.compliance_results (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    golden_config_id UUID NOT NULL REFERENCES config.golden_configs(id) ON DELETE CASCADE,
    device_id UUID NOT NULL REFERENCES inventory.devices(id) ON DELETE CASCADE,
    backup_id UUID REFERENCES config.backups(id),
    status VARCHAR(20) NOT NULL, -- compliant, non_compliant, error
    score DECIMAL(5,2), -- 0-100
    passed_rules INT DEFAULT 0,
    failed_rules INT DEFAULT 0,
    total_rules INT DEFAULT 0,
    violations JSONB DEFAULT '[]',
    checked_at TIMESTAMPTZ DEFAULT NOW(),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_compliance_device ON config.compliance_results(device_id);
CREATE INDEX idx_compliance_golden ON config.compliance_results(golden_config_id);
CREATE INDEX idx_compliance_checked ON config.compliance_results(checked_at DESC);
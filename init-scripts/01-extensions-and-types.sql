-- NetAdmin Monitor - Database Initialization
-- Runs on first postgres container startup

-- Enable TimescaleDB extension
CREATE EXTENSION IF NOT EXISTS timescaledb CASCADE;

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Create schemas
CREATE SCHEMA IF NOT EXISTS inventory;
CREATE SCHEMA IF NOT EXISTS monitoring;
CREATE SCHEMA IF NOT EXISTS config;
CREATE SCHEMA IF NOT EXISTS integrations;
CREATE SCHEMA IF NOT EXISTS audit;

-- Grant permissions
GRANT ALL ON SCHEMA inventory TO netadmin;
GRANT ALL ON SCHEMA monitoring TO netadmin;
GRANT ALL ON SCHEMA config TO netadmin;
GRANT ALL ON SCHEMA integrations TO netadmin;
GRANT ALL ON SCHEMA audit TO netadmin;

-- Set search path
ALTER DATABASE netadmin SET search_path = inventory, monitoring, config, integrations, audit, public;

-- Create custom types
CREATE TYPE inventory.device_role AS ENUM (
    'router', 'switch', 'firewall', 'olt', 'access_point',
    'server', 'load_balancer', 'controller', 'other'
);

CREATE TYPE inventory.device_status AS ENUM (
    'active', 'maintenance', 'decommissioned', 'staging', 'offline'
);

CREATE TYPE inventory.interface_type AS ENUM (
    'ethernet', 'sfp', 'sfp+', 'qsfp', 'qsfp+', 'qsfp28',
    'wireless', 'virtual', 'loopback', 'vlan', 'bridge',
    'ppp', 'pppoe', 'gre', 'vxlan', 'ipip', 'eoip',
    'lag', 'bond', 'other'
);

CREATE TYPE monitoring.metric_type AS ENUM (
    'counter', 'gauge', 'histogram', 'summary'
);

CREATE TYPE config.config_status AS ENUM (
    'pending', 'in_progress', 'completed', 'failed', 'rolled_back'
);

CREATE TYPE integrations.sync_status AS ENUM (
    'success', 'partial', 'failed', 'pending'
);
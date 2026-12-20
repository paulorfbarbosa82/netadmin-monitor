-- Users, groups (permissions) and MFA. Idempotent.
CREATE SCHEMA IF NOT EXISTS auth;

CREATE TABLE IF NOT EXISTS auth.groups (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(100) NOT NULL UNIQUE,
    description TEXT,
    permissions TEXT[] NOT NULL DEFAULT '{}',
    require_mfa BOOLEAN NOT NULL DEFAULT FALSE,
    is_system BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS auth.users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    username VARCHAR(64) NOT NULL,
    full_name VARCHAR(150),
    email VARCHAR(200),
    password_hash TEXT NOT NULL,
    password_changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    mfa_secret_enc TEXT,
    mfa_last_step BIGINT NOT NULL DEFAULT 0,
    recovery_codes JSONB NOT NULL DEFAULT '[]',
    failed_attempts INTEGER NOT NULL DEFAULT 0,
    locked_until TIMESTAMPTZ,
    last_login TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_users_username_lower ON auth.users (lower(username));

CREATE TABLE IF NOT EXISTS auth.user_groups (
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    group_id UUID NOT NULL REFERENCES auth.groups(id) ON DELETE CASCADE,
    PRIMARY KEY (user_id, group_id)
);

INSERT INTO auth.groups (name, description, permissions, is_system) VALUES
 ('Administradores', 'Acesso total, inclusive usuários e grupos', ARRAY['*'], TRUE)
ON CONFLICT (name) DO NOTHING;

INSERT INTO auth.groups (name, description, permissions) VALUES
 ('Operadores', 'Opera dispositivos, monitoramento, alertas, topologia e descoberta SNMP; apenas leitura em configuração e integrações',
  ARRAY['devices:read','devices:write','monitoring:read','monitoring:write','alerts:read','alerts:write','topology:read','topology:write','snmp:read','snmp:write','config:read','integrations:read'])
ON CONFLICT (name) DO NOTHING;

INSERT INTO auth.groups (name, description, permissions) VALUES
 ('Somente leitura', 'Consulta tudo, exceto usuários e grupos; não altera nada',
  ARRAY['devices:read','monitoring:read','alerts:read','topology:read','config:read','integrations:read','snmp:read'])
ON CONFLICT (name) DO NOTHING;

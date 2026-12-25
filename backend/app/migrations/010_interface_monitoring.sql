-- Per-interface monitoring flag and SNMP ifIndex. Idempotent.
ALTER TABLE inventory.interfaces ADD COLUMN IF NOT EXISTS monitored BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE inventory.interfaces ADD COLUMN IF NOT EXISTS snmp_if_index INTEGER;

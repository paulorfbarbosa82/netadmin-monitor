-- Device management access settings (SSH / Web / WinBox / WebFig / RDP). Idempotent.
ALTER TABLE inventory.devices ADD COLUMN IF NOT EXISTS access_profile VARCHAR(30) NOT NULL DEFAULT 'auto';
ALTER TABLE inventory.devices ADD COLUMN IF NOT EXISTS access_username VARCHAR(100);
ALTER TABLE inventory.devices ADD COLUMN IF NOT EXISTS ssh_port INTEGER DEFAULT 22;
ALTER TABLE inventory.devices ADD COLUMN IF NOT EXISTS web_scheme VARCHAR(5) DEFAULT 'https';
ALTER TABLE inventory.devices ADD COLUMN IF NOT EXISTS web_port INTEGER;
ALTER TABLE inventory.devices ADD COLUMN IF NOT EXISTS web_url TEXT;
ALTER TABLE inventory.devices ADD COLUMN IF NOT EXISTS winbox_port INTEGER DEFAULT 8291;
ALTER TABLE inventory.devices ADD COLUMN IF NOT EXISTS rdp_port INTEGER DEFAULT 3389;

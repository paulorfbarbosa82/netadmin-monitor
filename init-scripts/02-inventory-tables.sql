-- NetAdmin Monitor - Core Tables
-- Inventory Schema

-- Device Types (vendor/model definitions)
CREATE TABLE inventory.device_types (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    manufacturer VARCHAR(100) NOT NULL,
    model VARCHAR(100) NOT NULL,
    slug VARCHAR(200) UNIQUE NOT NULL,
    part_number VARCHAR(100),
    u_height DECIMAL(3,1) DEFAULT 1.0,
    is_full_depth BOOLEAN DEFAULT true,
    subdevice_role VARCHAR(50),
    description TEXT,
    -- Network specifics
    ports JSONB DEFAULT '[]',  -- Port definitions: [{name, type, speed, label}]
    sensors JSONB DEFAULT '[]', -- Sensor definitions
    capabilities JSONB DEFAULT '{}', -- e.g., {"snmp": true, "ssh": true, "api": true, "netconf": false}
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_device_types_manufacturer ON inventory.device_types(manufacturer);
CREATE INDEX idx_device_types_slug ON inventory.device_types(slug);

-- Sites / Locations
CREATE TABLE inventory.sites (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(100) NOT NULL,
    slug VARCHAR(100) UNIQUE NOT NULL,
    parent_id UUID REFERENCES inventory.sites(id),
    status VARCHAR(20) DEFAULT 'active',
    region VARCHAR(100),
    address TEXT,
    latitude DECIMAL(10, 8),
    longitude DECIMAL(11, 8),
    contact_name VARCHAR(100),
    contact_phone VARCHAR(30),
    contact_email VARCHAR(100),
    description TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_sites_parent ON inventory.sites(parent_id);
CREATE INDEX idx_sites_status ON inventory.sites(status);

-- Devices (Core inventory)
CREATE TABLE inventory.devices (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(200) NOT NULL,
    slug VARCHAR(200),
    site_id UUID NOT NULL REFERENCES inventory.sites(id),
    device_type_id UUID NOT NULL REFERENCES inventory.device_types(id),
    role inventory.device_role NOT NULL DEFAULT 'router',
    status inventory.device_status NOT NULL DEFAULT 'active',
    -- Management
    management_ip INET,
    management_port INT DEFAULT 22,
    management_protocol VARCHAR(20) DEFAULT 'ssh',
    platform VARCHAR(50), -- routeros, ios, ios-xe, nxos, vyos, linux, etc.
    version VARCHAR(50),
    serial_number VARCHAR(100),
    asset_tag VARCHAR(100),
    -- Positioning
    rack_id UUID,
    position DECIMAL(5,1),
    face VARCHAR(10) DEFAULT 'front',
    -- Network
    asn BIGINT,
    loopback_ip INET,
    router_id INET,
    -- Sync metadata
    netbox_id INT,
    zabbix_hostid VARCHAR(50),
    last_sync TIMESTAMPTZ,
    sync_status integrations.sync_status DEFAULT 'pending',
    sync_error TEXT,
    -- Custom fields
    custom_fields JSONB DEFAULT '{}',
    tags TEXT[] DEFAULT '{}',
    description TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    created_by VARCHAR(100),
    updated_by VARCHAR(100)
);

CREATE UNIQUE INDEX idx_devices_site_slug ON inventory.devices(site_id, slug) WHERE slug IS NOT NULL;
CREATE INDEX idx_devices_site ON inventory.devices(site_id);
CREATE INDEX idx_devices_type ON inventory.devices(device_type_id);
CREATE INDEX idx_devices_role ON inventory.devices(role);
CREATE INDEX idx_devices_status ON inventory.devices(status);
CREATE INDEX idx_devices_mgmt_ip ON inventory.devices(management_ip);
CREATE INDEX idx_devices_netbox ON inventory.devices(netbox_id);
CREATE INDEX idx_devices_zabbix ON inventory.devices(zabbix_hostid);
CREATE INDEX idx_devices_tags ON inventory.devices USING GIN(tags);

-- Interfaces
CREATE TABLE inventory.interfaces (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    device_id UUID NOT NULL REFERENCES inventory.devices(id) ON DELETE CASCADE,
    name VARCHAR(100) NOT NULL,
    label VARCHAR(100),
    type inventory.interface_type NOT NULL DEFAULT 'ethernet',
    enabled BOOLEAN DEFAULT true,
    mtu INT DEFAULT 1500,
    mac_address MACADDR,
    description TEXT,
    -- Speed
    speed BIGINT, -- in bps
    duplex VARCHAR(10),
    -- LAG / Bond
    lag_id UUID REFERENCES inventory.interfaces(id),
    -- Parent (for subinterfaces, VLANs)
    parent_id UUID REFERENCES inventory.interfaces(id),
    -- Bridge
    bridge_id UUID REFERENCES inventory.interfaces(id),
    -- VRF
    vrf VARCHAR(100),
    -- 802.1Q
    vlan_id INT,
    vlan_group_id UUID,
    -- Wireless
    ssid VARCHAR(100),
    wireless_channel INT,
    -- PoE
    poe_mode VARCHAR(20),
    poe_power DECIMAL(6,2),
    -- Module bay
    module_bay_id UUID,
    -- Sync
    netbox_id INT,
    last_sync TIMESTAMPTZ,
    -- Monitoring
    monitored BOOLEAN NOT NULL DEFAULT false,
    snmp_if_index INT,
    -- Custom
    custom_fields JSONB DEFAULT '{}',
    tags TEXT[] DEFAULT '{}',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE UNIQUE INDEX idx_interfaces_device_name ON inventory.interfaces(device_id, name);
CREATE INDEX idx_interfaces_lag ON inventory.interfaces(lag_id);
CREATE INDEX idx_interfaces_parent ON inventory.interfaces(parent_id);
CREATE INDEX idx_interfaces_bridge ON inventory.interfaces(bridge_id);
CREATE INDEX idx_interfaces_vlan ON inventory.interfaces(vlan_id);
CREATE INDEX idx_interfaces_netbox ON inventory.interfaces(netbox_id);
CREATE INDEX idx_interfaces_tags ON inventory.interfaces USING GIN(tags);

-- IP Addresses
CREATE TABLE inventory.ip_addresses (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    address CIDR NOT NULL, -- Uses netaddr/cidr type
    vrf_id UUID,
    tenant_id UUID,
    status VARCHAR(20) DEFAULT 'active',
    role VARCHAR(50), -- loopback, secondary, anycast, vip, vrrp, hsrp, glbp
    -- Assignment
    assigned_object_type VARCHAR(50), -- 'interface', 'device', 'virtual'
    assigned_object_id UUID,
    -- NAT
    nat_inside_id UUID REFERENCES inventory.ip_addresses(id),
    nat_outside_id UUID REFERENCES inventory.ip_addresses(id),
    -- DNS
    dns_name VARCHAR(255),
    -- Sync
    netbox_id INT,
    last_sync TIMESTAMPTZ,
    -- Custom
    custom_fields JSONB DEFAULT '{}',
    tags TEXT[] DEFAULT '{}',
    description TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_ip_addresses_address ON inventory.ip_addresses USING GIST(address inet_ops);
CREATE INDEX idx_ip_addresses_assigned ON inventory.ip_addresses(assigned_object_type, assigned_object_id);
CREATE INDEX idx_ip_addresses_vrf ON inventory.ip_addresses(vrf_id);
CREATE INDEX idx_ip_addresses_netbox ON inventory.ip_addresses(netbox_id);
CREATE INDEX idx_ip_addresses_tags ON inventory.ip_addresses USING GIN(tags);

-- VLAN Groups
CREATE TABLE inventory.vlan_groups (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(100) NOT NULL,
    slug VARCHAR(100) UNIQUE NOT NULL,
    description TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- VLANs
CREATE TABLE inventory.vlans (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    site_id UUID REFERENCES inventory.sites(id),
    group_id UUID REFERENCES inventory.vlan_groups(id),
    vid INT NOT NULL,
    name VARCHAR(100) NOT NULL,
    description TEXT,
    status VARCHAR(20) DEFAULT 'active',
    role VARCHAR(50),
    -- Sync
    netbox_id INT,
    last_sync TIMESTAMPTZ,
    -- Custom
    custom_fields JSONB DEFAULT '{}',
    tags TEXT[] DEFAULT '{}',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (site_id, vid)
);

CREATE INDEX idx_vlans_site ON inventory.vlans(site_id);
CREATE INDEX idx_vlans_group ON inventory.vlans(group_id);
CREATE INDEX idx_vlans_netbox ON inventory.vlans(netbox_id);


-- Device Connections (Cables)
CREATE TABLE inventory.cables (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    label VARCHAR(100),
    type VARCHAR(50) DEFAULT 'cat6',
    status VARCHAR(20) DEFAULT 'connected',
    -- Termination A
    termination_a_type VARCHAR(50) NOT NULL, -- 'interface', 'port', 'console', 'power'
    termination_a_id UUID NOT NULL,
    -- Termination B
    termination_b_type VARCHAR(50) NOT NULL,
    termination_b_id UUID NOT NULL,
    -- Physical
    length DECIMAL(6,2),
    length_unit VARCHAR(10) DEFAULT 'm',
    color VARCHAR(20),
    -- Sync
    netbox_id INT,
    last_sync TIMESTAMPTZ,
    -- Custom
    custom_fields JSONB DEFAULT '{}',
    tags TEXT[] DEFAULT '{}',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_cables_termination_a ON inventory.cables(termination_a_type, termination_a_id);
CREATE INDEX idx_cables_termination_b ON inventory.cables(termination_b_type, termination_b_id);
CREATE INDEX idx_cables_netbox ON inventory.cables(netbox_id);

-- Racks
CREATE TABLE inventory.racks (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    site_id UUID NOT NULL REFERENCES inventory.sites(id),
    name VARCHAR(100) NOT NULL,
    u_height INT DEFAULT 42,
    width VARCHAR(10) DEFAULT '19',
    desc_units BOOLEAN DEFAULT false,
    outer_width DECIMAL(6,2),
    outer_depth DECIMAL(6,2),
    outer_unit VARCHAR(10) DEFAULT 'mm',
    -- Sync
    netbox_id INT,
    last_sync TIMESTAMPTZ,
    -- Custom
    custom_fields JSONB DEFAULT '{}',
    tags TEXT[] DEFAULT '{}',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Rack Reservations
CREATE TABLE inventory.rack_reservations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    rack_id UUID NOT NULL REFERENCES inventory.racks(id),
    unit_start INT NOT NULL,
    unit_end INT NOT NULL,
    device_id UUID REFERENCES inventory.devices(id),
    name VARCHAR(100),
    description TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_rack_reservations_rack ON inventory.rack_reservations(rack_id);

-- Power Feeds
CREATE TABLE inventory.power_feeds (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    rack_id UUID REFERENCES inventory.racks(id),
    name VARCHAR(100) NOT NULL,
    status VARCHAR(20) DEFAULT 'active',
    type VARCHAR(20) DEFAULT 'primary',
    supply VARCHAR(50),
    voltage INT,
    amperage INT,
    phase VARCHAR(10),
    -- Sync
    netbox_id INT,
    last_sync TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);
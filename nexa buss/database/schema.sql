-- NexaBus PostgreSQL + PostGIS Database Schema
-- Bengaluru Live Bus Tracking Application

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Users
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    firebase_uid VARCHAR(128) UNIQUE NOT NULL,
    email VARCHAR(255) UNIQUE,
    phone_number VARCHAR(20),
    display_name VARCHAR(120),
    role VARCHAR(20) NOT NULL DEFAULT 'passenger' CHECK (role IN ('passenger', 'driver', 'admin', 'operator')),
    passenger_code VARCHAR(32) UNIQUE,
    fcm_token TEXT,
    notifications_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    settings JSONB NOT NULL DEFAULT '{}'::jsonb,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_firebase_uid ON users(firebase_uid);
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);

-- 2. Bus Routes
CREATE TABLE IF NOT EXISTS bus_routes (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    route_number VARCHAR(32) NOT NULL,
    route_name VARCHAR(200) NOT NULL,
    origin_name VARCHAR(150) NOT NULL,
    destination_name VARCHAR(150) NOT NULL,
    service_type VARCHAR(50) NOT NULL DEFAULT 'Ordinary', -- e.g., Vajra, Vayu Vajra, Ordinary, Metro Feeder
    total_distance_km NUMERIC(7, 2),
    estimated_duration_min INTEGER,
    route_polyline GEOGRAPHY(LINESTRING, 4326),
    encoded_polyline TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    is_demo BOOLEAN NOT NULL DEFAULT FALSE,
    data_source VARCHAR(50) NOT NULL DEFAULT 'DEMO_SIMULATION',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(route_number, origin_name, destination_name)
);

CREATE INDEX IF NOT EXISTS idx_bus_routes_number ON bus_routes(route_number);
CREATE INDEX IF NOT EXISTS idx_bus_routes_origin_dest ON bus_routes(origin_name, destination_name);
CREATE INDEX IF NOT EXISTS idx_bus_routes_polyline ON bus_routes USING GIST(route_polyline);

-- 3. Route Stops (Ordered stops along a route)
CREATE TABLE IF NOT EXISTS route_stops (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    route_id UUID NOT NULL REFERENCES bus_routes(id) ON DELETE CASCADE,
    stop_code VARCHAR(32),
    stop_name VARCHAR(150) NOT NULL,
    stop_order INTEGER NOT NULL,
    location GEOGRAPHY(POINT, 4326) NOT NULL,
    distance_from_start_km NUMERIC(7, 2) NOT NULL DEFAULT 0,
    is_major_hub BOOLEAN NOT NULL DEFAULT FALSE,
    nearby_facilities JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(route_id, stop_order)
);

CREATE INDEX IF NOT EXISTS idx_route_stops_route_id ON route_stops(route_id);
CREATE INDEX IF NOT EXISTS idx_route_stops_name ON route_stops(stop_name);
CREATE INDEX IF NOT EXISTS idx_route_stops_location ON route_stops USING GIST(location);

-- 4. Buses
CREATE TABLE IF NOT EXISTS buses (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    fleet_number VARCHAR(32) UNIQUE NOT NULL,
    registration_number VARCHAR(32) UNIQUE NOT NULL,
    route_id UUID REFERENCES bus_routes(id) ON DELETE SET NULL,
    vehicle_type VARCHAR(50) NOT NULL DEFAULT 'BMTC Non-AC',
    capacity INTEGER DEFAULT 45,
    occupancy_count INTEGER NOT NULL DEFAULT 12 CHECK (occupancy_count >= 0),
    service_status VARCHAR(24) NOT NULL DEFAULT 'ON_TIME' CHECK (service_status IN ('ON_TIME', 'DELAYED', 'BREAKDOWN', 'OFF_DUTY')),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    is_demo BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_buses_route_id ON buses(route_id);
CREATE INDEX IF NOT EXISTS idx_buses_fleet_number ON buses(fleet_number);

-- 5. Authorized GPS Devices
CREATE TABLE IF NOT EXISTS gps_devices (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    device_imei VARCHAR(64) UNIQUE NOT NULL,
    bus_id UUID UNIQUE REFERENCES buses(id) ON DELETE SET NULL,
    api_token_hash VARCHAR(255) NOT NULL,
    firmware_version VARCHAR(32),
    is_authorized BOOLEAN NOT NULL DEFAULT TRUE,
    last_heartbeat_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_gps_devices_bus_id ON gps_devices(bus_id);

-- 6. Bus Locations (Current + Historical telemetry)
CREATE TABLE IF NOT EXISTS bus_locations (
    id BIGSERIAL PRIMARY KEY,
    bus_id UUID NOT NULL REFERENCES buses(id) ON DELETE CASCADE,
    route_id UUID REFERENCES bus_routes(id) ON DELETE SET NULL,
    location GEOGRAPHY(POINT, 4326) NOT NULL,
    latitude DOUBLE PRECISION NOT NULL,
    longitude DOUBLE PRECISION NOT NULL,
    speed_kmh NUMERIC(6, 2) NOT NULL DEFAULT 0 CHECK (speed_kmh >= 0 AND speed_kmh <= 140),
    heading NUMERIC(5, 2) NOT NULL DEFAULT 0 CHECK (heading >= 0 AND heading <= 360),
    next_stop_id UUID REFERENCES route_stops(id) ON DELETE SET NULL,
    gps_timestamp TIMESTAMPTZ NOT NULL,
    received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    is_latest BOOLEAN NOT NULL DEFAULT TRUE,
    source_type VARCHAR(30) NOT NULL DEFAULT 'DEMO_SIMULATION' -- 'GPS_DEVICE' | 'GTFS_RT' | 'DEMO_SIMULATION'
);

CREATE INDEX IF NOT EXISTS idx_bus_locations_bus_latest ON bus_locations(bus_id, is_latest) WHERE is_latest = TRUE;
CREATE INDEX IF NOT EXISTS idx_bus_locations_route_latest ON bus_locations(route_id, is_latest) WHERE is_latest = TRUE;
CREATE INDEX IF NOT EXISTS idx_bus_locations_geo ON bus_locations USING GIST(location) WHERE is_latest = TRUE;
CREATE INDEX IF NOT EXISTS idx_bus_locations_timestamp ON bus_locations(gps_timestamp DESC);

-- 7. Bus Schedules
CREATE TABLE IF NOT EXISTS bus_schedules (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    route_id UUID NOT NULL REFERENCES bus_routes(id) ON DELETE CASCADE,
    bus_id UUID REFERENCES buses(id) ON DELETE SET NULL,
    departure_time TIME NOT NULL,
    arrival_time TIME,
    frequency_minutes INTEGER,
    day_of_week VARCHAR(20) NOT NULL DEFAULT 'DAILY', -- 'DAILY', 'WEEKDAY', 'WEEKEND'
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_bus_schedules_route ON bus_schedules(route_id);

-- 8. Favourites (Saved routes & stops per user)
CREATE TABLE IF NOT EXISTS favourites (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    favourite_type VARCHAR(20) NOT NULL CHECK (favourite_type IN ('route', 'stop', 'bus')),
    route_id UUID REFERENCES bus_routes(id) ON DELETE CASCADE,
    stop_id UUID REFERENCES route_stops(id) ON DELETE CASCADE,
    bus_id UUID REFERENCES buses(id) ON DELETE CASCADE,
    notify_on_approach BOOLEAN NOT NULL DEFAULT TRUE,
    approach_radius_meters INTEGER NOT NULL DEFAULT 500,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_favourites_user_id ON favourites(user_id);

-- 9. Notifications
CREATE TABLE IF NOT EXISTS notifications (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE, -- NULL for broadcast disruption alerts
    title VARCHAR(160) NOT NULL,
    body TEXT NOT NULL,
    notification_type VARCHAR(40) NOT NULL CHECK (
        notification_type IN (
            'BUS_APPROACHING',
            'BUS_DELAY',
            'ROUTE_CHANGE',
            'TICKET_CONFIRMATION',
            'PASS_EXPIRY',
            'SERVICE_DISRUPTION',
            'SYSTEM_INFO'
        )
    ),
    route_id UUID REFERENCES bus_routes(id) ON DELETE SET NULL,
    stop_id UUID REFERENCES route_stops(id) ON DELETE SET NULL,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    sent_via_fcm BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON notifications(user_id, is_read, created_at DESC);


-- 10. Digital Bus Passes
CREATE TABLE IF NOT EXISTS bus_passes (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    pass_code VARCHAR(40) UNIQUE NOT NULL,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    pass_type VARCHAR(40) NOT NULL DEFAULT 'MONTHLY_ALL_ROUTES',
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'EXPIRED', 'SUSPENDED')),
    valid_from TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    valid_until TIMESTAMPTZ NOT NULL,
    qr_hmac_nonce VARCHAR(64) NOT NULL,
    last_scanned_at TIMESTAMPTZ,
    last_scanned_bus_id UUID REFERENCES buses(id) ON DELETE SET NULL,
    is_demo BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_bus_passes_user_id ON bus_passes(user_id);
CREATE INDEX IF NOT EXISTS idx_bus_passes_code ON bus_passes(pass_code);

-- 11. Digital Bus Tickets
CREATE TABLE IF NOT EXISTS digital_tickets (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    ticket_code VARCHAR(40) UNIQUE NOT NULL,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    route_id UUID NOT NULL REFERENCES bus_routes(id) ON DELETE CASCADE,
    from_stop_id UUID REFERENCES route_stops(id) ON DELETE SET NULL,
    to_stop_id UUID REFERENCES route_stops(id) ON DELETE SET NULL,
    from_stop_name VARCHAR(150) NOT NULL,
    to_stop_name VARCHAR(150) NOT NULL,
    fare_inr NUMERIC(8, 2) NOT NULL CHECK (fare_inr >= 0),
    passenger_count INTEGER NOT NULL DEFAULT 1 CHECK (passenger_count >= 1 AND passenger_count <= 6),
    payment_mode VARCHAR(30) NOT NULL DEFAULT 'DEMO_PAYMENT',
    status VARCHAR(20) NOT NULL DEFAULT 'VALID' CHECK (status IN ('VALID', 'USED', 'EXPIRED', 'CANCELLED')),
    qr_hmac_nonce VARCHAR(64) NOT NULL,
    journey_date DATE NOT NULL DEFAULT CURRENT_DATE,
    valid_until TIMESTAMPTZ NOT NULL,
    validated_at TIMESTAMPTZ,
    validated_by_bus_id UUID REFERENCES buses(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_digital_tickets_user_id ON digital_tickets(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_digital_tickets_code ON digital_tickets(ticket_code);

-- 12. QR Scan History
CREATE TABLE IF NOT EXISTS qr_scan_history (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    scanner_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    scanner_role VARCHAR(20) NOT NULL,
    scan_target_type VARCHAR(20) NOT NULL CHECK (scan_target_type IN ('PASS', 'TICKET', 'UNKNOWN')),
    target_id UUID,
    target_code VARCHAR(64),
    passenger_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    bus_id UUID REFERENCES buses(id) ON DELETE SET NULL,
    route_id UUID REFERENCES bus_routes(id) ON DELETE SET NULL,
    result_status VARCHAR(20) NOT NULL CHECK (result_status IN ('VALID', 'EXPIRED', 'DUPLICATE', 'INVALID')),
    reason TEXT,
    scanned_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_qr_scan_history_scanned_at ON qr_scan_history(scanned_at DESC);
CREATE INDEX IF NOT EXISTS idx_qr_scan_history_scanner ON qr_scan_history(scanner_user_id, scanned_at DESC);

-- 13. Drivers
CREATE TABLE IF NOT EXISTS drivers (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    employee_code VARCHAR(32) UNIQUE NOT NULL,
    full_name VARCHAR(120) NOT NULL,
    license_number VARCHAR(64) NOT NULL,
    assigned_bus_id UUID REFERENCES buses(id) ON DELETE SET NULL,
    assigned_route_id UUID REFERENCES bus_routes(id) ON DELETE SET NULL,
    service_status VARCHAR(24) NOT NULL DEFAULT 'ON_DUTY' CHECK (service_status IN ('ON_DUTY', 'DELAYED', 'BREAKDOWN', 'OFF_DUTY')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_drivers_bus ON drivers(assigned_bus_id);

-- 14. Driver & Service Reports
CREATE TABLE IF NOT EXISTS service_reports (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    driver_id UUID REFERENCES drivers(id) ON DELETE SET NULL,
    bus_id UUID REFERENCES buses(id) ON DELETE SET NULL,
    route_id UUID REFERENCES bus_routes(id) ON DELETE SET NULL,
    report_type VARCHAR(24) NOT NULL CHECK (report_type IN ('DELAY', 'BREAKDOWN', 'ROUTE_CHANGE', 'OTHER')),
    severity VARCHAR(20) NOT NULL DEFAULT 'MEDIUM' CHECK (severity IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
    delay_minutes INTEGER DEFAULT 0,
    description TEXT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'ACKNOWLEDGED', 'RESOLVED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    resolved_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_service_reports_created ON service_reports(created_at DESC);

-- 15. Digital Wallet Accounts (Sandbox Payment Mode)
CREATE TABLE IF NOT EXISTS wallet_accounts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    balance_inr NUMERIC(10, 2) NOT NULL DEFAULT 250.00 CHECK (balance_inr >= 0),
    currency VARCHAR(10) NOT NULL DEFAULT 'INR',
    is_sandbox BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 16. Wallet & Payment Transactions
CREATE TABLE IF NOT EXISTS wallet_transactions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    transaction_code VARCHAR(40) UNIQUE NOT NULL,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    txn_type VARCHAR(30) NOT NULL CHECK (txn_type IN ('TOPUP', 'TICKET_PAYMENT', 'PASS_PAYMENT', 'METRO_PAYMENT', 'REFUND')),
    payment_method VARCHAR(30) NOT NULL DEFAULT 'SANDBOX_UPI',
    amount_inr NUMERIC(10, 2) NOT NULL CHECK (amount_inr > 0),
    reference_code VARCHAR(64),
    description TEXT,
    refund_status VARCHAR(20) NOT NULL DEFAULT 'NONE' CHECK (refund_status IN ('NONE', 'REQUESTED', 'REFUNDED')),
    receipt_json JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_wallet_txn_user ON wallet_transactions(user_id, created_at DESC);

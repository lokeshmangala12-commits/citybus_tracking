-- NexaBus DEMO Seed Data
-- IMPORTANT: All records below are marked is_demo = TRUE and data_source = 'DEMO_SIMULATION'
-- for testing and demonstration when no authorized live BMTC feed is configured.

-- Demo Routes
INSERT INTO bus_routes (id, route_number, route_name, origin_name, destination_name, service_type, total_distance_km, estimated_duration_min, route_polyline, is_active, is_demo, data_source)
VALUES
(
    '11111111-1111-1111-1111-111111111101',
    '500-D',
    'Hebbal to Silk Board (Demo)',
    'Hebbal',
    'Central Silk Board',
    'Vajra AC',
    24.5,
    65,
    ST_GeogFromText('LINESTRING(77.5913 13.0358, 77.6387 13.0160, 77.6648 12.9915, 77.6974 12.9592, 77.6512 12.9279, 77.6229 12.9177)'),
    TRUE,
    TRUE,
    'DEMO_SIMULATION'
),
(
    '11111111-1111-1111-1111-111111111102',
    '335-E',
    'Majestic to Whitefield (Demo)',
    'Kempegowda Bus Station (Majestic)',
    'Whitefield TTMC',
    'Vajra AC',
    21.8,
    60,
    ST_GeogFromText('LINESTRING(77.5713 12.9778, 77.5946 12.9716, 77.6408 12.9784, 77.6974 12.9592, 77.7499 12.9698)'),
    TRUE,
    TRUE,
    'DEMO_SIMULATION'
),
(
    '11111111-1111-1111-1111-111111111103',
    '356-C',
    'Majestic to Electronic City (Demo)',
    'Kempegowda Bus Station (Majestic)',
    'Electronic City Phase 1',
    'Ordinary',
    19.4,
    55,
    ST_GeogFromText('LINESTRING(77.5713 12.9778, 77.5855 12.9591, 77.6101 12.9345, 77.6229 12.9177, 77.6602 12.8452)'),
    TRUE,
    TRUE,
    'DEMO_SIMULATION'
)
ON CONFLICT DO NOTHING;

-- Demo Route Stops for 500-D
INSERT INTO route_stops (id, route_id, stop_code, stop_name, stop_order, location, distance_from_start_km, is_major_hub)
VALUES
('22222222-2222-2222-2222-222222220101', '11111111-1111-1111-1111-111111111101', 'HBL-01', 'Hebbal', 1, ST_GeogFromText('POINT(77.5913 13.0358)'), 0.0, TRUE),
('22222222-2222-2222-2222-222222220102', '11111111-1111-1111-1111-111111111101', 'KRP-02', 'KR Puram', 2, ST_GeogFromText('POINT(77.6648 12.9915)'), 9.8, TRUE),
('22222222-2222-2222-2222-222222220103', '11111111-1111-1111-1111-111111111101', 'MTH-03', 'Marathahalli Bridge', 3, ST_GeogFromText('POINT(77.6974 12.9592)'), 15.2, TRUE),
('22222222-2222-2222-2222-222222220104', '11111111-1111-1111-1111-111111111101', 'HSR-04', 'HSR Layout Agara', 4, ST_GeogFromText('POINT(77.6512 12.9279)'), 20.9, FALSE),
('22222222-2222-2222-2222-222222220105', '11111111-1111-1111-1111-111111111101', 'SLK-05', 'Central Silk Board', 5, ST_GeogFromText('POINT(77.6229 12.9177)'), 24.5, TRUE)
ON CONFLICT DO NOTHING;

-- Demo Route Stops for 335-E
INSERT INTO route_stops (id, route_id, stop_code, stop_name, stop_order, location, distance_from_start_km, is_major_hub)
VALUES
('22222222-2222-2222-2222-222222220201', '11111111-1111-1111-1111-111111111102', 'KBS-01', 'Kempegowda Bus Station (Majestic)', 1, ST_GeogFromText('POINT(77.5713 12.9778)'), 0.0, TRUE),
('22222222-2222-2222-2222-222222220202', '11111111-1111-1111-1111-111111111102', 'MGR-02', 'MG Road', 2, ST_GeogFromText('POINT(77.5946 12.9716)'), 3.1, TRUE),
('22222222-2222-2222-2222-222222220203', '11111111-1111-1111-1111-111111111102', 'IND-03', 'Indiranagar', 3, ST_GeogFromText('POINT(77.6408 12.9784)'), 8.4, FALSE),
('22222222-2222-2222-2222-222222220204', '11111111-1111-1111-1111-111111111102', 'MTH-04', 'Marathahalli Bridge', 4, ST_GeogFromText('POINT(77.6974 12.9592)'), 15.1, TRUE),
('22222222-2222-2222-2222-222222220205', '11111111-1111-1111-1111-111111111102', 'WTF-05', 'Whitefield TTMC', 5, ST_GeogFromText('POINT(77.7499 12.9698)'), 21.8, TRUE)
ON CONFLICT DO NOTHING;

-- Demo Route Stops for 356-C
INSERT INTO route_stops (id, route_id, stop_code, stop_name, stop_order, location, distance_from_start_km, is_major_hub)
VALUES
('22222222-2222-2222-2222-222222220301', '11111111-1111-1111-1111-111111111103', 'KBS-01', 'Kempegowda Bus Station (Majestic)', 1, ST_GeogFromText('POINT(77.5713 12.9778)'), 0.0, TRUE),
('22222222-2222-2222-2222-222222220302', '11111111-1111-1111-1111-111111111103', 'KRM-02', 'Koramangala', 2, ST_GeogFromText('POINT(77.6101 12.9345)'), 7.2, TRUE),
('22222222-2222-2222-2222-222222220303', '11111111-1111-1111-1111-111111111103', 'SLK-03', 'Central Silk Board', 3, ST_GeogFromText('POINT(77.6229 12.9177)'), 10.4, TRUE),
('22222222-2222-2222-2222-222222220304', '11111111-1111-1111-1111-111111111103', 'ELC-04', 'Electronic City Phase 1', 4, ST_GeogFromText('POINT(77.6602 12.8452)'), 19.4, TRUE)
ON CONFLICT DO NOTHING;

-- Demo Buses
INSERT INTO buses (id, fleet_number, registration_number, route_id, vehicle_type, capacity, is_active, is_demo)
VALUES
('33333333-3333-3333-3333-333333330001', 'DEMO-BMTC-500D-1', 'KA-01-DEMO-5001', '11111111-1111-1111-1111-111111111101', 'Vajra AC', 42, TRUE, TRUE),
('33333333-3333-3333-3333-333333330002', 'DEMO-BMTC-335E-1', 'KA-01-DEMO-3351', '11111111-1111-1111-1111-111111111102', 'Vajra AC', 42, TRUE, TRUE),
('33333333-3333-3333-3333-333333330003', 'DEMO-BMTC-356C-1', 'KA-01-DEMO-3561', '11111111-1111-1111-1111-111111111103', 'Ordinary', 50, TRUE, TRUE)
ON CONFLICT DO NOTHING;


-- Update nearby facilities for demo stops
UPDATE route_stops SET nearby_facilities = '["Metro Feeder", "Restroom", "Drinking Water", "Shelter"]'::jsonb WHERE stop_code = 'HBL-01';
UPDATE route_stops SET nearby_facilities = '["Namma Metro Purple Line", "Railway Station", "Ticket Counter", "Restroom"]'::jsonb WHERE stop_code = 'KRP-02';
UPDATE route_stops SET nearby_facilities = '["ATM", "Pharmacy", "Food Court", "Bus Shelter"]'::jsonb WHERE stop_code = 'MTH-03';
UPDATE route_stops SET nearby_facilities = '["Namma Metro", "BMTC TTMC", "Restroom", "Parking", "Ticket Counter"]'::jsonb WHERE stop_code = 'KBS-01';
UPDATE route_stops SET nearby_facilities = '["Namma Metro Purple Line", "ATM", "Wheelchair Ramp"]'::jsonb WHERE stop_code = 'MGR-02';
UPDATE route_stops SET nearby_facilities = '["TTMC Terminal", "Restroom", "EV Charging", "Food Kiosk"]'::jsonb WHERE stop_code = 'WTF-05';
UPDATE route_stops SET nearby_facilities = '["Metro Interchange", "Bus Shelter", "CCTV"]'::jsonb WHERE stop_code = 'SLK-03';

-- Demo Users (Passenger, Driver, Admin)
INSERT INTO users (id, firebase_uid, email, phone_number, display_name, role, passenger_code, notifications_enabled)
VALUES
('44444444-4444-4444-4444-444444440001', 'demo-passenger-1', 'passenger@nexabus.in', '+91-9876543210', 'Aarav Sharma (Demo)', 'passenger', 'NB-USR-DEMO01', TRUE),
('44444444-4444-4444-4444-444444440002', 'demo-driver-1', 'driver@nexabus.in', '+91-9876543211', 'Ramesh Kumar (Driver)', 'driver', 'NB-DRV-DEMO01', TRUE),
('44444444-4444-4444-4444-444444440003', 'demo-admin-1', 'admin@nexabus.in', '+91-9876543212', 'NexaBus Operations Admin', 'admin', 'NB-ADM-DEMO01', TRUE)
ON CONFLICT (firebase_uid) DO NOTHING;

-- Demo Driver Assignment
INSERT INTO drivers (id, user_id, employee_code, full_name, license_number, assigned_bus_id, assigned_route_id, service_status)
VALUES
('55555555-5555-5555-5555-555555550001', '44444444-4444-4444-4444-444444440002', 'BMTC-DRV-5001', 'Ramesh Kumar', 'KA01-20190045123', '33333333-3333-3333-3333-333333330001', '11111111-1111-1111-1111-111111111101', 'ON_DUTY')
ON CONFLICT DO NOTHING;

-- Demo Bus Occupancy
UPDATE buses SET occupancy_count = 14 WHERE id = '33333333-3333-3333-3333-333333330001';
UPDATE buses SET occupancy_count = 34 WHERE id = '33333333-3333-3333-3333-333333330002';
UPDATE buses SET occupancy_count = 49 WHERE id = '33333333-3333-3333-3333-333333330003';

-- Demo Broadcast Notification
INSERT INTO notifications (id, user_id, title, body, notification_type, route_id)
VALUES
('66666666-6666-6666-6666-666666660001', NULL, 'Outer Ring Road Traffic Advisory (Demo)', 'Route 500-D buses may experience a 5-8 min delay near Marathahalli Bridge.', 'BUS_DELAY', '11111111-1111-1111-1111-111111111101')
ON CONFLICT DO NOTHING;

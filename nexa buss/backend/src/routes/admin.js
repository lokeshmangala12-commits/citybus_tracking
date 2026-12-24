import { Router } from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import { query, checkDatabaseHealth } from '../config/db.js';
import { requireAdmin } from '../middleware/auth.js';
import { classifyGpsStatus } from '../services/etaService.js';
import { createTransitProvider } from '../providers/transitProvider.js';
import { broadcastProviderMode } from '../services/wsService.js';
import { classifyCapacity } from '../services/capacityService.js';
import { generateNonce, generatePassCode } from '../services/qrService.js';

const router = Router();
router.use(requireAdmin);

// System status & GPS connectivity overview
router.get('/status', async (req, res, next) => {
  try {
    const dbHealth = await checkDatabaseHealth();
    const provider = req.app.get('transitProvider');
    const devicesRes = await query(
      `SELECT d.id, d.device_imei, d.is_authorized, d.last_heartbeat_at,
              b.id AS bus_id, b.fleet_number, b.registration_number,
              bl.speed_kmh, bl.latitude, bl.longitude, bl.gps_timestamp
       FROM gps_devices d
       LEFT JOIN buses b ON b.id = d.bus_id
       LEFT JOIN bus_locations bl ON bl.bus_id = b.id AND bl.is_latest = TRUE
       ORDER BY d.created_at DESC`
    );

    const devices = devicesRes.rows.map((d) => ({
      ...d,
      connectivityStatus: classifyGpsStatus(d.gps_timestamp || d.last_heartbeat_at),
    }));

    res.json({
      database: dbHealth,
      transitMode: provider?.mode || 'DEMO',
      isSimulated: Boolean(provider?.isSimulated),
      devices,
    });
  } catch (err) {
    next(err);
  }
});

// Switch active transit data provider mode (DEMO | BMTC_OFFICIAL | GTFS_RT)
const providerModeSchema = z.object({
  mode: z.enum(['DEMO', 'BMTC_OFFICIAL', 'GTFS_RT']),
});

router.post('/provider-mode', (req, res) => {
  const parsed = providerModeSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid provider mode', details: parsed.error.flatten() });
  }

  const prevProvider = req.app.get('transitProvider');
  if (prevProvider && typeof prevProvider.stop === 'function') {
    prevProvider.stop();
  }

  const nextProvider = createTransitProvider(parsed.data.mode);
  if (typeof nextProvider.start === 'function') {
    nextProvider.start(2500);
  }
  req.app.set('transitProvider', nextProvider);
  broadcastProviderMode(nextProvider.mode, nextProvider.isSimulated);

  res.json({
    mode: nextProvider.mode,
    isSimulated: Boolean(nextProvider.isSimulated),
    configured: typeof nextProvider.isConfigured === 'function' ? nextProvider.isConfigured() : true,
  });
});

// Add bus
const busSchema = z.object({
  fleetNumber: z.string().min(2).max(32),
  registrationNumber: z.string().min(4).max(32),
  routeId: z.string().uuid().optional().nullable(),
  vehicleType: z.string().default('BMTC Non-AC'),
  capacity: z.number().int().min(10).max(120).default(45),
});

router.post('/buses', async (req, res, next) => {
  try {
    const parsed = busSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid bus payload', details: parsed.error.flatten() });
    }
    const { fleetNumber, registrationNumber, routeId, vehicleType, capacity } = parsed.data;
    const result = await query(
      `INSERT INTO buses (fleet_number, registration_number, route_id, vehicle_type, capacity, is_demo)
       VALUES ($1, $2, $3, $4, $5, FALSE)
       RETURNING *`,
      [fleetNumber, registrationNumber, routeId || null, vehicleType, capacity]
    );
    res.status(201).json({ bus: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

// Create route
const routeSchema = z.object({
  routeNumber: z.string().min(1).max(32),
  routeName: z.string().min(3).max(200),
  originName: z.string().min(2).max(150),
  destinationName: z.string().min(2).max(150),
  serviceType: z.string().default('Ordinary'),
  totalDistanceKm: z.number().positive().optional(),
  estimatedDurationMin: z.number().int().positive().optional(),
});

router.post('/routes', async (req, res, next) => {
  try {
    const parsed = routeSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid route payload', details: parsed.error.flatten() });
    }
    const { routeNumber, routeName, originName, destinationName, serviceType, totalDistanceKm, estimatedDurationMin } =
      parsed.data;

    const result = await query(
      `INSERT INTO bus_routes (route_number, route_name, origin_name, destination_name, service_type, total_distance_km, estimated_duration_min, is_demo, data_source)
       VALUES ($1, $2, $3, $4, $5, $6, $7, FALSE, 'ADMIN_MANAGED')
       RETURNING *`,
      [routeNumber, routeName, originName, destinationName, serviceType, totalDistanceKm || null, estimatedDurationMin || null]
    );
    res.status(201).json({ route: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

// Add stop to route
const stopSchema = z.object({
  routeId: z.string().uuid(),
  stopCode: z.string().max(32).optional(),
  stopName: z.string().min(2).max(150),
  stopOrder: z.number().int().positive(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  distanceFromStartKm: z.number().min(0).default(0),
  isMajorHub: z.boolean().default(false),
});

router.post('/stops', async (req, res, next) => {
  try {
    const parsed = stopSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid stop payload', details: parsed.error.flatten() });
    }
    const { routeId, stopCode, stopName, stopOrder, latitude, longitude, distanceFromStartKm, isMajorHub } =
      parsed.data;

    const result = await query(
      `INSERT INTO route_stops (route_id, stop_code, stop_name, stop_order, location, distance_from_start_km, is_major_hub)
       VALUES ($1, $2, $3, $4, ST_SetSRID(ST_MakePoint($6, $5), 4326)::geography, $7, $8)
       RETURNING id, route_id, stop_code, stop_name, stop_order, distance_from_start_km, is_major_hub`,
      [routeId, stopCode || null, stopName, stopOrder, latitude, longitude, distanceFromStartKm, isMajorHub]
    );
    res.status(201).json({ stop: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

// Register authorized GPS device
const deviceSchema = z.object({
  deviceImei: z.string().min(8).max(64),
  busId: z.string().uuid().optional().nullable(),
  firmwareVersion: z.string().max(32).optional(),
});

router.post('/gps-devices', async (req, res, next) => {
  try {
    const parsed = deviceSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid GPS device payload', details: parsed.error.flatten() });
    }
    const rawToken = crypto.randomBytes(24).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');

    const result = await query(
      `INSERT INTO gps_devices (device_imei, bus_id, api_token_hash, firmware_version, is_authorized)
       VALUES ($1, $2, $3, $4, TRUE)
       RETURNING id, device_imei, bus_id, firmware_version, is_authorized, created_at`,
      [parsed.data.deviceImei, parsed.data.busId || null, tokenHash, parsed.data.firmwareVersion || null]
    );

    res.status(201).json({
      device: result.rows[0],
      deviceToken: rawToken, // Shown once on creation
    });
  } catch (err) {
    next(err);
  }
});

// Dashboard Statistics
router.get('/stats', async (_req, res, next) => {
  try {
    const [buses, routes, stops, users, drivers, passes, tickets, scans, reports] = await Promise.all([
      query('SELECT COUNT(*)::int AS count FROM buses WHERE is_active = TRUE'),
      query('SELECT COUNT(*)::int AS count FROM bus_routes WHERE is_active = TRUE'),
      query('SELECT COUNT(*)::int AS count FROM route_stops'),
      query("SELECT COUNT(*)::int AS count FROM users WHERE role = 'passenger'"),
      query('SELECT COUNT(*)::int AS count FROM drivers'),
      query("SELECT COUNT(*)::int AS count FROM bus_passes WHERE status = 'ACTIVE'"),
      query('SELECT COUNT(*)::int AS count, COALESCE(SUM(fare_inr), 0)::numeric AS revenue FROM digital_tickets'),
      query('SELECT COUNT(*)::int AS count FROM qr_scan_history'),
      query("SELECT COUNT(*)::int AS count FROM service_reports WHERE status = 'OPEN'"),
    ]);

    res.json({
      stats: {
        activeBuses: buses.rows[0].count,
        activeRoutes: routes.rows[0].count,
        totalStops: stops.rows[0].count,
        passengers: users.rows[0].count,
        drivers: drivers.rows[0].count,
        activePasses: passes.rows[0].count,
        totalTickets: tickets.rows[0].count,
        demoTicketRevenueInr: Number(tickets.rows[0].revenue || 0),
        totalQrScans: scans.rows[0].count,
        openServiceReports: reports.rows[0].count,
      },
    });
  } catch (err) {
    next(err);
  }
});

// List & Edit Buses
router.get('/buses', async (_req, res, next) => {
  try {
    const result = await query(
      `SELECT b.*, r.route_number, r.route_name
       FROM buses b
       LEFT JOIN bus_routes r ON r.id = b.route_id
       ORDER BY b.created_at DESC`
    );
    const buses = result.rows.map((b) => ({
      ...b,
      capacityInfo: classifyCapacity(b.occupancy_count, b.capacity),
    }));
    res.json({ buses });
  } catch (err) {
    next(err);
  }
});

router.patch('/buses/:id', async (req, res, next) => {
  try {
    const { fleetNumber, registrationNumber, routeId, vehicleType, capacity, occupancyCount, serviceStatus, isActive } =
      req.body;
    const result = await query(
      `UPDATE buses
       SET fleet_number = COALESCE($1, fleet_number),
           registration_number = COALESCE($2, registration_number),
           route_id = COALESCE($3, route_id),
           vehicle_type = COALESCE($4, vehicle_type),
           capacity = COALESCE($5, capacity),
           occupancy_count = COALESCE($6, occupancy_count),
           service_status = COALESCE($7, service_status),
           is_active = COALESCE($8, is_active),
           updated_at = NOW()
       WHERE id = $9
       RETURNING *`,
      [
        fleetNumber ?? null,
        registrationNumber ?? null,
        routeId ?? null,
        vehicleType ?? null,
        capacity ?? null,
        occupancyCount ?? null,
        serviceStatus ?? null,
        isActive ?? null,
        req.params.id,
      ]
    );
    if (result.rowCount === 0) return res.status(404).json({ error: 'Bus not found' });
    res.json({ bus: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

// List & Edit Routes
router.get('/routes', async (_req, res, next) => {
  try {
    const result = await query('SELECT * FROM bus_routes ORDER BY route_number ASC');
    res.json({ routes: result.rows });
  } catch (err) {
    next(err);
  }
});

router.patch('/routes/:id', async (req, res, next) => {
  try {
    const { routeNumber, routeName, originName, destinationName, serviceType, isActive } = req.body;
    const result = await query(
      `UPDATE bus_routes
       SET route_number = COALESCE($1, route_number),
           route_name = COALESCE($2, route_name),
           origin_name = COALESCE($3, origin_name),
           destination_name = COALESCE($4, destination_name),
           service_type = COALESCE($5, service_type),
           is_active = COALESCE($6, is_active),
           updated_at = NOW()
       WHERE id = $7
       RETURNING *`,
      [routeNumber ?? null, routeName ?? null, originName ?? null, destinationName ?? null, serviceType ?? null, isActive ?? null, req.params.id]
    );
    if (result.rowCount === 0) return res.status(404).json({ error: 'Route not found' });
    res.json({ route: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

// List, Edit & Delete Stops
router.get('/stops', async (_req, res, next) => {
  try {
    const result = await query(
      `SELECT rs.id, rs.route_id, rs.stop_code, rs.stop_name, rs.stop_order, rs.distance_from_start_km,
              rs.is_major_hub, rs.nearby_facilities,
              ST_Y(rs.location::geometry) AS lat, ST_X(rs.location::geometry) AS lon,
              r.route_number
       FROM route_stops rs
       JOIN bus_routes r ON r.id = rs.route_id
       ORDER BY r.route_number, rs.stop_order`
    );
    res.json({ stops: result.rows });
  } catch (err) {
    next(err);
  }
});

router.patch('/stops/:id', async (req, res, next) => {
  try {
    const { stopCode, stopName, stopOrder, isMajorHub, nearbyFacilities } = req.body;
    const result = await query(
      `UPDATE route_stops
       SET stop_code = COALESCE($1, stop_code),
           stop_name = COALESCE($2, stop_name),
           stop_order = COALESCE($3, stop_order),
           is_major_hub = COALESCE($4, is_major_hub),
           nearby_facilities = COALESCE($5::jsonb, nearby_facilities)
       WHERE id = $6
       RETURNING id, route_id, stop_code, stop_name, stop_order, is_major_hub, nearby_facilities`,
      [
        stopCode ?? null,
        stopName ?? null,
        stopOrder ?? null,
        isMajorHub ?? null,
        nearbyFacilities ? JSON.stringify(nearbyFacilities) : null,
        req.params.id,
      ]
    );
    if (result.rowCount === 0) return res.status(404).json({ error: 'Stop not found' });
    res.json({ stop: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

router.delete('/stops/:id', async (req, res, next) => {
  try {
    const result = await query('DELETE FROM route_stops WHERE id = $1 RETURNING id', [req.params.id]);
    if (result.rowCount === 0) return res.status(404).json({ error: 'Stop not found' });
    res.json({ deleted: true, id: req.params.id });
  } catch (err) {
    next(err);
  }
});

// Manage Passenger & User Accounts
router.get('/users', async (_req, res, next) => {
  try {
    const result = await query(
      `SELECT id, firebase_uid, email, phone_number, display_name, role, passenger_code, is_active, created_at
       FROM users ORDER BY created_at DESC LIMIT 100`
    );
    res.json({ users: result.rows });
  } catch (err) {
    next(err);
  }
});

router.patch('/users/:id', async (req, res, next) => {
  try {
    const { role, isActive, displayName } = req.body;
    const result = await query(
      `UPDATE users
       SET role = COALESCE($1, role),
           is_active = COALESCE($2, is_active),
           display_name = COALESCE($3, display_name),
           updated_at = NOW()
       WHERE id = $4
       RETURNING id, email, display_name, role, passenger_code, is_active`,
      [role ?? null, isActive ?? null, displayName ?? null, req.params.id]
    );
    if (result.rowCount === 0) return res.status(404).json({ error: 'User not found' });
    res.json({ user: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

// Manage Drivers
router.get('/drivers', async (_req, res, next) => {
  try {
    const result = await query(
      `SELECT d.*, b.fleet_number, r.route_number
       FROM drivers d
       LEFT JOIN buses b ON b.id = d.assigned_bus_id
       LEFT JOIN bus_routes r ON r.id = d.assigned_route_id
       ORDER BY d.created_at DESC`
    );
    res.json({ drivers: result.rows });
  } catch (err) {
    next(err);
  }
});

router.post('/drivers', async (req, res, next) => {
  try {
    const { employeeCode, fullName, licenseNumber, assignedBusId, assignedRouteId, email } = req.body;
    if (!employeeCode || !fullName || !licenseNumber) {
      return res.status(400).json({ error: 'employeeCode, fullName, and licenseNumber are required' });
    }
    let userId = null;
    if (email) {
      const uid = `driver-${employeeCode.toLowerCase()}`;
      const uRes = await query(
        `INSERT INTO users (firebase_uid, email, display_name, role, passenger_code)
         VALUES ($1, $2, $3, 'driver', $4)
         ON CONFLICT (firebase_uid) DO UPDATE SET role = 'driver'
         RETURNING id`,
        [uid, email, fullName, `NB-DRV-${crypto.randomBytes(3).toString('hex').toUpperCase()}`]
      );
      userId = uRes.rows[0].id;
    }

    const result = await query(
      `INSERT INTO drivers (user_id, employee_code, full_name, license_number, assigned_bus_id, assigned_route_id)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [userId, employeeCode, fullName, licenseNumber, assignedBusId || null, assignedRouteId || null]
    );
    res.status(201).json({ driver: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

router.patch('/drivers/:id', async (req, res, next) => {
  try {
    const { assignedBusId, assignedRouteId, serviceStatus, fullName } = req.body;
    const result = await query(
      `UPDATE drivers
       SET assigned_bus_id = COALESCE($1, assigned_bus_id),
           assigned_route_id = COALESCE($2, assigned_route_id),
           service_status = COALESCE($3, service_status),
           full_name = COALESCE($4, full_name),
           updated_at = NOW()
       WHERE id = $5
       RETURNING *`,
      [assignedBusId ?? null, assignedRouteId ?? null, serviceStatus ?? null, fullName ?? null, req.params.id]
    );
    if (result.rowCount === 0) return res.status(404).json({ error: 'Driver not found' });
    res.json({ driver: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

// Create & Manage Bus Passes
router.get('/passes', async (_req, res, next) => {
  try {
    const result = await query(
      `SELECT p.*, u.display_name, u.email, u.passenger_code
       FROM bus_passes p
       JOIN users u ON u.id = p.user_id
       ORDER BY p.created_at DESC LIMIT 100`
    );
    res.json({ passes: result.rows });
  } catch (err) {
    next(err);
  }
});

router.post('/passes', async (req, res, next) => {
  try {
    const { userId, passType = 'MONTHLY_ALL_ROUTES', daysValid = 30 } = req.body;
    if (!userId) return res.status(400).json({ error: 'userId is required' });
    const passCode = generatePassCode();
    const nonce = generateNonce();
    const validUntil = new Date(Date.now() + Number(daysValid) * 24 * 60 * 60 * 1000).toISOString();
    const result = await query(
      `INSERT INTO bus_passes (pass_code, user_id, pass_type, status, valid_until, qr_hmac_nonce)
       VALUES ($1, $2, $3, 'ACTIVE', $4, $5)
       RETURNING *`,
      [passCode, userId, passType, validUntil, nonce]
    );
    res.status(201).json({ pass: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

router.patch('/passes/:id', async (req, res, next) => {
  try {
    const { status, passType } = req.body;
    const result = await query(
      `UPDATE bus_passes
       SET status = COALESCE($1, status),
           pass_type = COALESCE($2, pass_type),
           updated_at = NOW()
       WHERE id = $3
       RETURNING *`,
      [status ?? null, passType ?? null, req.params.id]
    );
    if (result.rowCount === 0) return res.status(404).json({ error: 'Pass not found' });
    res.json({ pass: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

// View QR Scan History
router.get('/qr-scans', async (_req, res, next) => {
  try {
    const result = await query(
      `SELECT h.*, pu.display_name AS passenger_name, pu.passenger_code, b.fleet_number, r.route_number
       FROM qr_scan_history h
       LEFT JOIN users pu ON pu.id = h.passenger_user_id
       LEFT JOIN buses b ON b.id = h.bus_id
       LEFT JOIN bus_routes r ON r.id = h.route_id
       ORDER BY h.scanned_at DESC LIMIT 100`
    );
    res.json({ scans: result.rows });
  } catch (err) {
    next(err);
  }
});

// View & Verify Digital Tickets
router.get('/tickets', async (_req, res, next) => {
  try {
    const result = await query(
      `SELECT t.*, u.display_name AS passenger_name, u.passenger_code, r.route_number
       FROM digital_tickets t
       JOIN users u ON u.id = t.user_id
       JOIN bus_routes r ON r.id = t.route_id
       ORDER BY t.created_at DESC LIMIT 100`
    );
    res.json({ tickets: result.rows });
  } catch (err) {
    next(err);
  }
});

router.patch('/tickets/:id/verify', async (req, res, next) => {
  try {
    const result = await query(
      `UPDATE digital_tickets
       SET status = 'USED', validated_at = COALESCE(validated_at, NOW())
       WHERE id = $1
       RETURNING *`,
      [req.params.id]
    );
    if (result.rowCount === 0) return res.status(404).json({ error: 'Ticket not found' });
    res.json({ ticket: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

// View & Resolve Service Reports
router.get('/reports', async (_req, res, next) => {
  try {
    const result = await query(
      `SELECT sr.*, d.full_name AS driver_name, d.employee_code, b.fleet_number, r.route_number
       FROM service_reports sr
       LEFT JOIN drivers d ON d.id = sr.driver_id
       LEFT JOIN buses b ON b.id = sr.bus_id
       LEFT JOIN bus_routes r ON r.id = sr.route_id
       ORDER BY sr.created_at DESC LIMIT 100`
    );
    res.json({ reports: result.rows });
  } catch (err) {
    next(err);
  }
});

router.patch('/reports/:id', async (req, res, next) => {
  try {
    const { status } = req.body;
    const result = await query(
      `UPDATE service_reports
       SET status = COALESCE($1, status),
           resolved_at = CASE WHEN $1 = 'RESOLVED' THEN NOW() ELSE resolved_at END
       WHERE id = $2
       RETURNING *`,
      [status ?? null, req.params.id]
    );
    if (result.rowCount === 0) return res.status(404).json({ error: 'Report not found' });
    res.json({ report: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

export default router;

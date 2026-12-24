import { Router } from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import { query } from '../config/db.js';
import { config } from '../config/env.js';
import {
  cardinalDirection,
  classifyGpsStatus,
  predictRouteEta,
} from '../services/etaService.js';
import {
  broadcastBusArrival,
  broadcastBusUpdate,
  broadcastRouteUpdate,
} from '../services/wsService.js';

const router = Router();

const gpsPayloadSchema = z.object({
  busId: z.string().uuid(),
  latitude: z.number().min(12.5).max(13.5), // Bengaluru metro bounding validation
  longitude: z.number().min(77.1).max(78.1),
  speed: z.number().min(0).max(140),
  heading: z.number().min(0).max(360),
  gpsTimestamp: z.string().datetime(),
});

export function validateGpsFreshness(gpsTimestamp, now = new Date()) {
  const ts = new Date(gpsTimestamp);
  if (Number.isNaN(ts.getTime())) return { valid: false, reason: 'Invalid timestamp' };
  const ageSeconds = (now.getTime() - ts.getTime()) / 1000;
  if (ageSeconds < -30) {
    return { valid: false, reason: 'GPS timestamp is in the future' };
  }
  if (ageSeconds > config.gps.staleRejectSeconds) {
    return { valid: false, reason: `Stale GPS update (${Math.round(ageSeconds)}s old)` };
  }
  return { valid: true, ageSeconds };
}

// Secure GPS device ingestion endpoint
router.post('/ingest', async (req, res, next) => {
  try {
    const deviceImei = req.headers['x-device-imei'];
    const deviceToken = req.headers['x-device-token'];
    if (!deviceImei || !deviceToken) {
      return res.status(401).json({ error: 'Device IMEI and token headers are required' });
    }

    const parsed = gpsPayloadSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid GPS telemetry payload', details: parsed.error.flatten() });
    }

    const { busId, latitude, longitude, speed, heading, gpsTimestamp } = parsed.data;
    const freshness = validateGpsFreshness(gpsTimestamp);
    if (!freshness.valid) {
      return res.status(422).json({ error: freshness.reason });
    }

    // Verify authorized GPS device
    const tokenHash = crypto.createHash('sha256').update(String(deviceToken)).digest('hex');
    const deviceRes = await query(
      `SELECT id, bus_id, is_authorized FROM gps_devices
       WHERE device_imei = $1 AND api_token_hash = $2`,
      [String(deviceImei), tokenHash]
    );

    if (deviceRes.rowCount === 0 || !deviceRes.rows[0].is_authorized) {
      return res.status(403).json({ error: 'Unauthorized GPS device' });
    }

    if (deviceRes.rows[0].bus_id && deviceRes.rows[0].bus_id !== busId) {
      return res.status(403).json({ error: 'GPS device is not assigned to this busId' });
    }

    const busRes = await query(
      `SELECT b.id, b.route_id, b.fleet_number, b.registration_number, b.vehicle_type,
              r.route_number, r.route_name, r.origin_name, r.destination_name
       FROM buses b
       LEFT JOIN bus_routes r ON r.id = b.route_id
       WHERE b.id = $1`,
      [busId]
    );
    if (busRes.rowCount === 0) {
      return res.status(404).json({ error: 'Bus not found' });
    }
    const bus = busRes.rows[0];

    await query('UPDATE bus_locations SET is_latest = FALSE WHERE bus_id = $1 AND is_latest = TRUE', [busId]);

    const insertRes = await query(
      `INSERT INTO bus_locations (bus_id, route_id, location, latitude, longitude, speed_kmh, heading, gps_timestamp, is_latest, source_type)
       VALUES ($1, $2, ST_SetSRID(ST_MakePoint($4, $3), 4326)::geography, $3, $4, $5, $6, $7, TRUE, 'GPS_DEVICE')
       RETURNING id, received_at`,
      [busId, bus.route_id, latitude, longitude, speed, heading, gpsTimestamp]
    );

    await query('UPDATE gps_devices SET last_heartbeat_at = NOW() WHERE id = $1', [deviceRes.rows[0].id]);

    let eta = null;
    if (bus.route_id) {
      const stopsRes = await query(
        `SELECT id, stop_name, stop_order, distance_from_start_km,
                ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lon
         FROM route_stops WHERE route_id = $1 ORDER BY stop_order ASC`,
        [bus.route_id]
      );
      eta = predictRouteEta({
        busLat: latitude,
        busLon: longitude,
        observedSpeedKmh: speed,
        stops: stopsRes.rows,
      });
    }

    const livePayload = {
      busId,
      fleetNumber: bus.fleet_number,
      registrationNumber: bus.registration_number,
      routeId: bus.route_id,
      routeNumber: bus.route_number,
      routeName: bus.route_name,
      originName: bus.origin_name,
      destinationName: bus.destination_name,
      vehicleType: bus.vehicle_type,
      latitude,
      longitude,
      speedKmh: speed,
      heading,
      directionLabel: cardinalDirection(heading),
      gpsTimestamp,
      status: classifyGpsStatus(gpsTimestamp),
      isDemo: false,
      dataSource: 'GPS_DEVICE',
      ...(eta || {}),
    };

    broadcastBusUpdate(livePayload);
    if (livePayload.nextStop && livePayload.distanceToNextStopKm != null && livePayload.distanceToNextStopKm <= 0.35) {
      broadcastBusArrival({
        busId,
        routeId: bus.route_id,
        routeNumber: bus.route_number,
        fleetNumber: bus.fleet_number,
        stop: livePayload.nextStop,
        etaMinutes: livePayload.nextStop.etaMinutes,
        isDemo: false,
      });
    }
    if (bus.route_id) {
      broadcastRouteUpdate({
        routeId: bus.route_id,
        routeNumber: bus.route_number,
        busId,
        isDemo: false,
      });
    }

    res.status(201).json({
      accepted: true,
      locationId: insertRes.rows[0].id,
      receivedAt: insertRes.rows[0].received_at,
    });
  } catch (err) {
    next(err);
  }
});

// Live bus locations endpoint (combines DB live positions or active provider)
router.get('/live/buses', async (req, res, next) => {
  try {
    const provider = req.app.get('transitProvider');
    if (provider && provider.mode === 'DEMO') {
      return res.json({
        mode: 'DEMO',
        isSimulated: true,
        notice: 'DEMO mode active: simulated Bengaluru buses for testing.',
        buses: provider.getLiveVehicles(),
      });
    }

    const result = await query(
      `SELECT b.id AS "busId", b.fleet_number AS "fleetNumber", b.registration_number AS "registrationNumber",
              b.vehicle_type AS "vehicleType",
              r.id AS "routeId", r.route_number AS "routeNumber", r.route_name AS "routeName",
              r.origin_name AS "originName", r.destination_name AS "destinationName",
              bl.latitude, bl.longitude, bl.speed_kmh AS "speedKmh", bl.heading,
              bl.gps_timestamp AS "gpsTimestamp", bl.source_type AS "dataSource", b.is_demo AS "isDemo"
       FROM bus_locations bl
       JOIN buses b ON b.id = bl.bus_id
       LEFT JOIN bus_routes r ON r.id = bl.route_id
       WHERE bl.is_latest = TRUE AND b.is_active = TRUE`
    );

    const buses = result.rows.map((b) => ({
      ...b,
      directionLabel: cardinalDirection(Number(b.heading || 0)),
      status: classifyGpsStatus(b.gpsTimestamp),
    }));

    res.json({
      mode: provider?.mode || config.transit.mode,
      isSimulated: false,
      gpsConnected: buses.some((b) => b.status === 'LIVE'),
      buses,
    });
  } catch (err) {
    next(err);
  }
});

// Demo simulation playback controls (pause, resume, playback speed)
router.get('/live/simulation', (req, res) => {
  const provider = req.app.get('transitProvider');
  if (!provider || provider.mode !== 'DEMO') {
    return res.json({ isSimulated: false, isPaused: false, speedMultiplier: 1 });
  }
  res.json(provider.getSimulationState());
});

router.post('/live/simulation', (req, res) => {
  const provider = req.app.get('transitProvider');
  if (!provider || provider.mode !== 'DEMO') {
    return res.status(400).json({ error: 'Simulation controls are only available in DEMO mode' });
  }
  const { action, speedMultiplier } = req.body || {};
  if (action === 'pause') provider.pause();
  if (action === 'resume') provider.resume();
  if (speedMultiplier != null) provider.setSpeedMultiplier(speedMultiplier);
  res.json(provider.getSimulationState());
});

export default router;

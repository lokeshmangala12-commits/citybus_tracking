import { Router } from 'express';
import { query } from '../config/db.js';
import { classifyGpsStatus, predictRouteEta } from '../services/etaService.js';

const router = Router();

// List all active routes with timetable summary (first bus, last bus, frequency)
router.get('/', async (_req, res, next) => {
  try {
    const result = await query(
      `SELECT r.id, r.route_number, r.route_name, r.origin_name, r.destination_name,
              r.service_type, r.total_distance_km, r.estimated_duration_min, r.is_demo, r.data_source,
              MIN(bs.departure_time)::text AS first_bus_time,
              MAX(bs.departure_time)::text AS last_bus_time,
              MIN(bs.frequency_minutes) AS frequency_minutes,
              COUNT(DISTINCT rs.id)::int AS stop_count
       FROM bus_routes r
       LEFT JOIN route_stops rs ON rs.route_id = r.id
       LEFT JOIN bus_schedules bs ON bs.route_id = r.id AND bs.is_active = TRUE
       WHERE r.is_active = TRUE
       GROUP BY r.id
       ORDER BY r.route_number ASC`
    );
    res.json({ count: result.rowCount, routes: result.rows });
  } catch (err) {
    next(err);
  }
});

// Get route timetable (first/last bus, frequency, scheduled departures)
router.get('/:id/timetable', async (req, res, next) => {
  try {
    const schedRes = await query(
      `SELECT id, departure_time::text AS departure_time, arrival_time::text AS arrival_time,
              frequency_minutes, day_of_week
       FROM bus_schedules
       WHERE route_id = $1 AND is_active = TRUE
       ORDER BY departure_time ASC`,
      [req.params.id]
    );
    const schedules = schedRes.rows;
    res.json({
      routeId: req.params.id,
      firstBus: schedules[0]?.departure_time || '05:30:00',
      lastBus: schedules[schedules.length - 1]?.departure_time || '22:45:00',
      frequencyMinutes: schedules[0]?.frequency_minutes || 15,
      isScheduledReference: schedules.length === 0,
      schedules,
    });
  } catch (err) {
    next(err);
  }
});

// Search routes by route number, origin, destination, or stop name
router.get('/search', async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim();
    const origin = String(req.query.origin || '').trim();
    const destination = String(req.query.destination || '').trim();

    let sql = `
      SELECT DISTINCT r.id, r.route_number, r.route_name, r.origin_name, r.destination_name,
             r.service_type, r.total_distance_km, r.estimated_duration_min, r.is_demo, r.data_source
      FROM bus_routes r
      LEFT JOIN route_stops rs ON rs.route_id = r.id
      WHERE r.is_active = TRUE
    `;
    const params = [];

    if (q) {
      params.push(`%${q}%`);
      sql += ` AND (r.route_number ILIKE $${params.length} OR r.route_name ILIKE $${params.length} OR r.origin_name ILIKE $${params.length} OR r.destination_name ILIKE $${params.length} OR rs.stop_name ILIKE $${params.length})`;
    }
    if (origin) {
      params.push(`%${origin}%`);
      sql += ` AND (r.origin_name ILIKE $${params.length} OR rs.stop_name ILIKE $${params.length})`;
    }
    if (destination) {
      params.push(`%${destination}%`);
      sql += ` AND (r.destination_name ILIKE $${params.length} OR rs.stop_name ILIKE $${params.length})`;
    }

    sql += ' ORDER BY r.route_number LIMIT 40';
    const result = await query(sql, params);
    res.json({ count: result.rowCount, routes: result.rows });
  } catch (err) {
    next(err);
  }
});

// Get route details + ordered stops + live buses on route
router.get('/:id', async (req, res, next) => {
  try {
    const routeRes = await query(
      `SELECT id, route_number, route_name, origin_name, destination_name,
              service_type, total_distance_km, estimated_duration_min, encoded_polyline,
              ST_AsGeoJSON(route_polyline)::json AS geojson, is_demo, data_source
       FROM bus_routes WHERE id = $1`,
      [req.params.id]
    );
    if (routeRes.rowCount === 0) {
      return res.status(404).json({ error: 'Route not found' });
    }

    const stopsRes = await query(
      `SELECT id, stop_code, stop_name, stop_order, distance_from_start_km, is_major_hub,
              ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lon
       FROM route_stops
       WHERE route_id = $1
       ORDER BY stop_order ASC`,
      [req.params.id]
    );

    const busesRes = await query(
      `SELECT b.id, b.fleet_number, b.registration_number, b.vehicle_type,
              bl.latitude, bl.longitude, bl.speed_kmh, bl.heading, bl.gps_timestamp, bl.source_type
       FROM buses b
       LEFT JOIN bus_locations bl ON bl.bus_id = b.id AND bl.is_latest = TRUE
       WHERE b.route_id = $1 AND b.is_active = TRUE`,
      [req.params.id]
    );

    const stops = stopsRes.rows;
    const liveBuses = busesRes.rows.map((bus) => ({
      ...bus,
      status: classifyGpsStatus(bus.gps_timestamp),
      eta:
        bus.latitude != null && bus.longitude != null
          ? predictRouteEta({
              busLat: Number(bus.latitude),
              busLon: Number(bus.longitude),
              observedSpeedKmh: Number(bus.speed_kmh || 0),
              stops,
            })
          : null,
    }));

    res.json({
      route: routeRes.rows[0],
      stops,
      liveBuses,
    });
  } catch (err) {
    next(err);
  }
});

// Get ordered stops for a route
router.get('/:id/stops', async (req, res, next) => {
  try {
    const result = await query(
      `SELECT id, stop_code, stop_name, stop_order, distance_from_start_km, is_major_hub,
              ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lon
       FROM route_stops
       WHERE route_id = $1
       ORDER BY stop_order ASC`,
      [req.params.id]
    );
    res.json({ count: result.rowCount, stops: result.rows });
  } catch (err) {
    next(err);
  }
});

export default router;

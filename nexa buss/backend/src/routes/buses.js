import { Router } from 'express';
import { query } from '../config/db.js';
import { classifyGpsStatus, predictRouteEta } from '../services/etaService.js';
import { classifyCapacity } from '../services/capacityService.js';

const router = Router();

// Search buses by fleet number, registration number, or route number
router.get('/search', async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim();
    if (!q) {
      return res.status(400).json({ error: 'Query parameter q is required' });
    }

    const like = `%${q}%`;
    const result = await query(
      `SELECT b.id, b.fleet_number, b.registration_number, b.vehicle_type, b.capacity, b.occupancy_count, b.service_status, b.is_demo,
              r.id AS route_id, r.route_number, r.route_name, r.origin_name, r.destination_name,
              bl.latitude, bl.longitude, bl.speed_kmh, bl.heading, bl.gps_timestamp, bl.source_type
       FROM buses b
       LEFT JOIN bus_routes r ON b.route_id = r.id
       LEFT JOIN bus_locations bl ON bl.bus_id = b.id AND bl.is_latest = TRUE
       WHERE b.is_active = TRUE
         AND (
           b.fleet_number ILIKE $1
           OR b.registration_number ILIKE $1
           OR r.route_number ILIKE $1
           OR r.route_name ILIKE $1
         )
       ORDER BY r.route_number, b.fleet_number
       LIMIT 30`,
      [like]
    );

    const buses = result.rows.map((row) => ({
      ...row,
      status: classifyGpsStatus(row.gps_timestamp),
      capacityInfo: classifyCapacity(row.occupancy_count, row.capacity),
    }));

    res.json({ count: buses.length, buses });
  } catch (err) {
    next(err);
  }
});

// Get full bus details + live position + route-aware ETA prediction
router.get('/:id', async (req, res, next) => {
  try {
    const busRes = await query(
      `SELECT b.id, b.fleet_number, b.registration_number, b.vehicle_type, b.capacity, b.occupancy_count, b.service_status, b.is_demo,
              r.id AS route_id, r.route_number, r.route_name, r.origin_name, r.destination_name,
              r.total_distance_km, r.estimated_duration_min,
              bl.latitude, bl.longitude, bl.speed_kmh, bl.heading, bl.gps_timestamp, bl.source_type
       FROM buses b
       LEFT JOIN bus_routes r ON b.route_id = r.id
       LEFT JOIN bus_locations bl ON bl.bus_id = b.id AND bl.is_latest = TRUE
       WHERE b.id = $1`,
      [req.params.id]
    );

    if (busRes.rowCount === 0) {
      return res.status(404).json({ error: 'Bus not found' });
    }

    const bus = busRes.rows[0];
    let eta = null;

    if (bus.route_id && bus.latitude != null && bus.longitude != null) {
      const stopsRes = await query(
        `SELECT id, stop_name, stop_order, distance_from_start_km,
                ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lon
         FROM route_stops
         WHERE route_id = $1
         ORDER BY stop_order ASC`,
        [bus.route_id]
      );
      eta = predictRouteEta({
        busLat: Number(bus.latitude),
        busLon: Number(bus.longitude),
        observedSpeedKmh: Number(bus.speed_kmh || 0),
        stops: stopsRes.rows,
      });
    }

    res.json({
      bus: {
        ...bus,
        status: classifyGpsStatus(bus.gps_timestamp),
        capacityInfo: classifyCapacity(bus.occupancy_count, bus.capacity),
        eta,
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;

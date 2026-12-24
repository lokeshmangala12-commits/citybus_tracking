import { Router } from 'express';
import { z } from 'zod';
import { query } from '../config/db.js';
import { classifyGpsStatus } from '../services/etaService.js';

const router = Router();

const geoSchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  radiusMeters: z.coerce.number().min(100).max(15000).default(2000),
});

// PostGIS nearby bus stops query
router.get('/stops', async (req, res, next) => {
  try {
    const parsed = geoSchema.safeParse(req.query);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Valid lat and lng query parameters required' });
    }

    const { lat, lng, radiusMeters } = parsed.data;
    const result = await query(
      `SELECT rs.id, rs.stop_code, rs.stop_name, rs.is_major_hub,
              r.id AS route_id, r.route_number, r.route_name,
              ST_Y(rs.location::geometry) AS lat,
              ST_X(rs.location::geometry) AS lon,
              ROUND(ST_Distance(rs.location, ST_SetSRID(ST_MakePoint($2, $1), 4326)::geography))::int AS distance_meters
       FROM route_stops rs
       JOIN bus_routes r ON r.id = rs.route_id
       WHERE ST_DWithin(rs.location, ST_SetSRID(ST_MakePoint($2, $1), 4326)::geography, $3)
       ORDER BY distance_meters ASC
       LIMIT 30`,
      [lat, lng, radiusMeters]
    );

    res.json({ count: result.rowCount, stops: result.rows });
  } catch (err) {
    next(err);
  }
});

// PostGIS nearby live buses query
router.get('/buses', async (req, res, next) => {
  try {
    const parsed = geoSchema.safeParse(req.query);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Valid lat and lng query parameters required' });
    }

    const { lat, lng, radiusMeters } = parsed.data;
    const result = await query(
      `SELECT b.id, b.fleet_number, b.registration_number, b.vehicle_type, b.is_demo,
              r.id AS route_id, r.route_number, r.route_name,
              bl.latitude, bl.longitude, bl.speed_kmh, bl.heading, bl.gps_timestamp, bl.source_type,
              ROUND(ST_Distance(bl.location, ST_SetSRID(ST_MakePoint($2, $1), 4326)::geography))::int AS distance_meters
       FROM bus_locations bl
       JOIN buses b ON b.id = bl.bus_id
       LEFT JOIN bus_routes r ON r.id = bl.route_id
       WHERE bl.is_latest = TRUE
         AND ST_DWithin(bl.location, ST_SetSRID(ST_MakePoint($2, $1), 4326)::geography, $3)
       ORDER BY distance_meters ASC
       LIMIT 30`,
      [lat, lng, radiusMeters]
    );

    const buses = result.rows.map((row) => ({
      ...row,
      status: classifyGpsStatus(row.gps_timestamp),
    }));

    res.json({ count: buses.length, buses });
  } catch (err) {
    next(err);
  }
});

export default router;

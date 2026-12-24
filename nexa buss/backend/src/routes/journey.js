import { Router } from 'express';
import { query } from '../config/db.js';
import { planJourneys } from '../services/journeyPlannerService.js';
import { SIMULATED_METRO_CORRIDORS } from './metro.js';

const router = Router();

router.get('/plan', async (req, res, next) => {
  try {
    const from = String(req.query.from || '').trim();
    const to = String(req.query.to || '').trim();
    const sort = String(req.query.sort || 'fastest').toLowerCase();
    const includeMetro = req.query.includeMetro !== 'false';
    const lat = req.query.lat != null ? Number(req.query.lat) : null;
    const lng = req.query.lng != null ? Number(req.query.lng) : null;

    if (!from || !to) {
      return res.status(400).json({ error: 'Both from and to query parameters are required' });
    }

    const routesRes = await query(
      `SELECT id, route_number, route_name, origin_name, destination_name, service_type
       FROM bus_routes WHERE is_active = TRUE`
    );
    const stopsRes = await query(
      `SELECT id, route_id, stop_name, stop_order, distance_from_start_km,
              ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lon
       FROM route_stops ORDER BY route_id, stop_order ASC`
    );

    const stopsByRoute = new Map();
    for (const s of stopsRes.rows) {
      if (!stopsByRoute.has(s.route_id)) stopsByRoute.set(s.route_id, []);
      stopsByRoute.get(s.route_id).push(s);
    }

    const routesWithStops = routesRes.rows.map((r) => ({
      ...r,
      stops: stopsByRoute.get(r.id) || [],
    }));

    const options = planJourneys({
      fromQuery: from,
      toQuery: to,
      routesWithStops,
      metroCorridors: includeMetro ? SIMULATED_METRO_CORRIDORS : [],
      userLat: Number.isNaN(lat) ? null : lat,
      userLon: Number.isNaN(lng) ? null : lng,
    });

    if (sort === 'shortest') {
      options.sort((a, b) => a.totalDistanceKm - b.totalDistanceKm);
    }

    res.json({
      from,
      to,
      sort,
      count: options.length,
      options,
    });
  } catch (err) {
    next(err);
  }
});

export default router;

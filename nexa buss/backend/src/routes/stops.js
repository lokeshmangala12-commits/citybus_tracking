import { Router } from 'express';
import { query } from '../config/db.js';
import { classifyGpsStatus, haversineKm, predictRouteEta } from '../services/etaService.js';
import { fuzzyScore, POPULAR_DESTINATIONS } from '../services/searchService.js';

const router = Router();

// Fuzzy stop search + popular Bengaluru destinations
router.get('/search', async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim();
    const result = await query(
      `SELECT rs.id, rs.stop_code, rs.stop_name, rs.is_major_hub,
              r.id AS route_id, r.route_number, r.route_name,
              ST_Y(rs.location::geometry) AS lat, ST_X(rs.location::geometry) AS lon
       FROM route_stops rs
       JOIN bus_routes r ON r.id = rs.route_id
       ORDER BY rs.stop_name ASC`
    );

    const scored = result.rows
      .map((row) => ({ ...row, matchScore: q ? fuzzyScore(q, row.stop_name) : 1 }))
      .filter((row) => row.matchScore >= 0.55)
      .sort((a, b) => b.matchScore - a.matchScore)
      .slice(0, 25);

    res.json({
      count: scored.length,
      stops: scored,
      popularDestinations: POPULAR_DESTINATIONS,
    });
  } catch (err) {
    next(err);
  }
});

// Bus Stop Information Page data
router.get('/:id', async (req, res, next) => {
  try {
    const userLat = req.query.lat != null ? Number(req.query.lat) : null;
    const userLon = req.query.lng != null ? Number(req.query.lng) : null;

    const stopRes = await query(
      `SELECT rs.id, rs.stop_code, rs.stop_name, rs.stop_order, rs.distance_from_start_km, rs.is_major_hub,
              rs.nearby_facilities, rs.route_id, ST_Y(rs.location::geometry) AS lat, ST_X(rs.location::geometry) AS lon
       FROM route_stops rs
       WHERE rs.id = $1`,
      [req.params.id]
    );
    if (stopRes.rowCount === 0) {
      return res.status(404).json({ error: 'Bus stop not found' });
    }
    const stop = stopRes.rows[0];

    const routesRes = await query(
      `SELECT DISTINCT r.id, r.route_number, r.route_name, r.origin_name, r.destination_name, r.service_type
       FROM bus_routes r
       JOIN route_stops rs ON rs.route_id = r.id
       WHERE rs.stop_name ILIKE $1`,
      [stop.stop_name]
    );

    const nearbyStopsRes = await query(
      `SELECT rs.id, rs.stop_code, rs.stop_name,
              ST_Y(rs.location::geometry) AS lat, ST_X(rs.location::geometry) AS lon,
              ROUND(ST_Distance(rs.location, ST_SetSRID(ST_MakePoint($2, $1), 4326)::geography))::int AS distance_meters
       FROM route_stops rs
       WHERE rs.id <> $3
         AND ST_DWithin(rs.location, ST_SetSRID(ST_MakePoint($2, $1), 4326)::geography, 1500)
       ORDER BY distance_meters ASC
       LIMIT 10`,
      [stop.lat, stop.lon, stop.id]
    );

    const distanceFromUserMeters =
      userLat != null && userLon != null && !Number.isNaN(userLat) && !Number.isNaN(userLon)
        ? Math.round(haversineKm(userLat, userLon, stop.lat, stop.lon) * 1000)
        : null;

    res.json({
      stop: {
        ...stop,
        distanceFromUserMeters,
      },
      availableRoutes: routesRes.rows,
      nearbyStops: nearbyStopsRes.rows,
    });
  } catch (err) {
    next(err);
  }
});

// Live Arrival Board for a bus stop
router.get('/:id/arrivals', async (req, res, next) => {
  try {
    const stopRes = await query(
      `SELECT id, stop_code, stop_name, stop_order, route_id,
              ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lon
       FROM route_stops WHERE id = $1`,
      [req.params.id]
    );
    if (stopRes.rowCount === 0) {
      return res.status(404).json({ error: 'Bus stop not found' });
    }
    const stop = stopRes.rows[0];

    const busesRes = await query(
      `SELECT b.id AS bus_id, b.fleet_number, b.registration_number, b.vehicle_type,
              r.id AS route_id, r.route_number, r.route_name, r.destination_name,
              bl.latitude, bl.longitude, bl.speed_kmh, bl.gps_timestamp, bl.source_type,
              bs.departure_time AS scheduled_time
       FROM route_stops rs
       JOIN bus_routes r ON r.id = rs.route_id
       JOIN buses b ON b.route_id = r.id AND b.is_active = TRUE
       LEFT JOIN bus_locations bl ON bl.bus_id = b.id AND bl.is_latest = TRUE
       LEFT JOIN bus_schedules bs ON bs.route_id = r.id AND bs.is_active = TRUE
       WHERE rs.stop_name ILIKE $1`,
      [stop.stop_name]
    );

    const routeStopsRes = await query(
      `SELECT id, route_id, stop_name, stop_order, distance_from_start_km,
              ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lon
       FROM route_stops WHERE route_id = $1 ORDER BY stop_order ASC`,
      [stop.route_id]
    );

    const arrivals = busesRes.rows
      .map((row) => {
        const gpsStatus = classifyGpsStatus(row.gps_timestamp);
        let expectedMinutes = null;
        let operatingStatus = 'OUT_OF_SERVICE';

        if (row.latitude != null && row.longitude != null) {
          const eta = predictRouteEta({
            busLat: Number(row.latitude),
            busLon: Number(row.longitude),
            observedSpeedKmh: Number(row.speed_kmh || 0),
            stops: routeStopsRes.rows,
            targetStopOrder: stop.stop_order,
          });
          expectedMinutes = eta.etaMinutes;
          if (gpsStatus === 'OFFLINE') operatingStatus = 'OUT_OF_SERVICE';
          else if (expectedMinutes != null && expectedMinutes <= 5) operatingStatus = 'APPROACHING';
          else if (gpsStatus === 'DELAYED') operatingStatus = 'DELAYED';
          else operatingStatus = 'RUNNING';
        }

        const expectedArrivalTime =
          expectedMinutes != null ? new Date(Date.now() + expectedMinutes * 60000).toISOString() : null;

        return {
          busId: row.bus_id,
          busNumber: row.fleet_number,
          registrationNumber: row.registration_number,
          routeNumber: row.route_number,
          routeDestination: row.destination_name,
          expectedMinutes,
          expectedArrivalTime,
          isPrediction: true,
          scheduledTime: row.scheduled_time || null,
          delayMinutes: gpsStatus === 'DELAYED' ? 6 : 0,
          operatingStatus,
          gpsStatus,
          lastDataUpdate: row.gps_timestamp || null,
        };
      })
      .sort((a, b) => (a.expectedMinutes ?? 9999) - (b.expectedMinutes ?? 9999));

    res.json({
      stopId: stop.id,
      stopName: stop.stop_name,
      lastRefreshedAt: new Date().toISOString(),
      arrivals,
    });
  } catch (err) {
    next(err);
  }
});

export default router;

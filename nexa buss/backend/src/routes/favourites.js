import { Router } from 'express';
import { z } from 'zod';
import { query } from '../config/db.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const result = await query(
      `SELECT f.id, f.favourite_type, f.notify_on_approach, f.approach_radius_meters, f.created_at,
              r.id AS route_id, r.route_number, r.route_name, r.origin_name, r.destination_name,
              rs.id AS stop_id, rs.stop_name, rs.stop_code
       FROM favourites f
       JOIN users u ON u.id = f.user_id
       LEFT JOIN bus_routes r ON r.id = f.route_id
       LEFT JOIN route_stops rs ON rs.id = f.stop_id
       WHERE u.firebase_uid = $1
       ORDER BY f.created_at DESC`,
      [req.user.uid]
    );
    res.json({ favourites: result.rows });
  } catch (err) {
    next(err);
  }
});

const favSchema = z.object({
  favouriteType: z.enum(['route', 'stop', 'bus']),
  routeId: z.string().uuid().optional(),
  stopId: z.string().uuid().optional(),
  busId: z.string().uuid().optional(),
  notifyOnApproach: z.boolean().default(true),
  approachRadiusMeters: z.number().int().min(100).max(3000).default(500),
});

router.post('/', requireAuth, async (req, res, next) => {
  try {
    const parsed = favSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid favourite payload', details: parsed.error.flatten() });
    }

    const userRes = await query(
      `INSERT INTO users (firebase_uid, email) VALUES ($1, $2)
       ON CONFLICT (firebase_uid) DO UPDATE SET updated_at = NOW()
       RETURNING id`,
      [req.user.uid, req.user.email]
    );
    const userId = userRes.rows[0].id;
    const { favouriteType, routeId, stopId, busId, notifyOnApproach, approachRadiusMeters } = parsed.data;

    const result = await query(
      `INSERT INTO favourites (user_id, favourite_type, route_id, stop_id, bus_id, notify_on_approach, approach_radius_meters)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [userId, favouriteType, routeId || null, stopId || null, busId || null, notifyOnApproach, approachRadiusMeters]
    );

    res.status(201).json({ favourite: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', requireAuth, async (req, res, next) => {
  try {
    const result = await query(
      `DELETE FROM favourites f
       USING users u
       WHERE f.id = $1 AND f.user_id = u.id AND u.firebase_uid = $2
       RETURNING f.id`,
      [req.params.id, req.user.uid]
    );
    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'Favourite not found' });
    }
    res.json({ deleted: true, id: req.params.id });
  } catch (err) {
    next(err);
  }
});

export default router;

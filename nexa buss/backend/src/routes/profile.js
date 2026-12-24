import { Router } from 'express';
import { z } from 'zod';
import { query } from '../config/db.js';
import { ensureDbUser, requireAuth } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

router.get('/', async (req, res, next) => {
  try {
    const user = await ensureDbUser(req.user);
    res.json({ profile: user });
  } catch (err) {
    next(err);
  }
});

const updateProfileSchema = z.object({
  displayName: z.string().min(2).max(120).optional(),
  phoneNumber: z.string().max(20).optional().nullable(),
  notificationsEnabled: z.boolean().optional(),
  settings: z.record(z.any()).optional(),
});

router.patch('/', async (req, res, next) => {
  try {
    const parsed = updateProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid profile update payload', details: parsed.error.flatten() });
    }
    const dbUser = await ensureDbUser(req.user);
    const { displayName, phoneNumber, notificationsEnabled, settings } = parsed.data;

    const result = await query(
      `UPDATE users
       SET display_name = COALESCE($1, display_name),
           phone_number = COALESCE($2, phone_number),
           notifications_enabled = COALESCE($3, notifications_enabled),
           settings = COALESCE($4::jsonb, settings),
           updated_at = NOW()
       WHERE id = $5
       RETURNING id, firebase_uid, email, phone_number, display_name, role, passenger_code, notifications_enabled, settings, created_at`,
      [
        displayName ?? null,
        phoneNumber ?? null,
        notificationsEnabled ?? null,
        settings ? JSON.stringify(settings) : null,
        dbUser.id,
      ]
    );
    res.json({ profile: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

router.get('/journey-history', async (req, res, next) => {
  try {
    const dbUser = await ensureDbUser(req.user);
    const ticketsRes = await query(
      `SELECT t.id, t.ticket_code AS reference_code, 'TICKET' AS trip_type,
              r.route_number, r.route_name, t.from_stop_name, t.to_stop_name,
              t.fare_inr, t.status, t.journey_date, t.created_at
       FROM digital_tickets t
       JOIN bus_routes r ON r.id = t.route_id
       WHERE t.user_id = $1
       ORDER BY t.created_at DESC
       LIMIT 30`,
      [dbUser.id]
    );

    const passScansRes = await query(
      `SELECT h.id, h.target_code AS reference_code, 'PASS_BOARDING' AS trip_type,
              r.route_number, r.route_name, b.fleet_number, h.result_status AS status, h.scanned_at AS created_at
       FROM qr_scan_history h
       LEFT JOIN buses b ON b.id = h.bus_id
       LEFT JOIN bus_routes r ON r.id = COALESCE(h.route_id, b.route_id)
       WHERE h.passenger_user_id = $1 AND h.scan_target_type = 'PASS' AND h.result_status = 'VALID'
       ORDER BY h.scanned_at DESC
       LIMIT 20`,
      [dbUser.id]
    );

    const journeys = [...ticketsRes.rows, ...passScansRes.rows].sort(
      (a, b) => new Date(b.created_at) - new Date(a.created_at)
    );
    res.json({ count: journeys.length, journeys });
  } catch (err) {
    next(err);
  }
});

export default router;

import { Router } from 'express';
import { z } from 'zod';
import { query } from '../config/db.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const result = await query(
      `INSERT INTO users (firebase_uid, email, role)
       VALUES ($1, $2, 'passenger')
       ON CONFLICT (firebase_uid) DO UPDATE SET email = COALESCE(EXCLUDED.email, users.email)
       RETURNING id, firebase_uid, email, phone_number, display_name, role, notifications_enabled, created_at`,
      [req.user.uid, req.user.email]
    );
    res.json({ user: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

const fcmSchema = z.object({
  fcmToken: z.string().min(10),
  notificationsEnabled: z.boolean().optional(),
});

router.post('/register-token', requireAuth, async (req, res, next) => {
  try {
    const parsed = fcmSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid FCM payload', details: parsed.error.flatten() });
    }

    const { fcmToken, notificationsEnabled } = parsed.data;
    const result = await query(
      `UPDATE users
       SET fcm_token = $1,
           notifications_enabled = COALESCE($2, notifications_enabled),
           updated_at = NOW()
       WHERE firebase_uid = $3
       RETURNING id, notifications_enabled`,
      [fcmToken, notificationsEnabled ?? null, req.user.uid]
    );

    res.json({ updated: result.rowCount > 0, user: result.rows[0] || null });
  } catch (err) {
    next(err);
  }
});

export default router;

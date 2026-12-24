import { Router } from 'express';
import { query } from '../config/db.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const typeFilter = req.query.type ? String(req.query.type).toUpperCase() : null;
    const params = [req.user.uid];
    let filterSql = '';
    if (typeFilter && typeFilter !== 'ALL') {
      params.push(typeFilter);
      filterSql = 'AND n.notification_type = $2';
    }

    const result = await query(
      `SELECT n.id, n.title, n.body, n.notification_type, n.route_id, n.stop_id, n.is_read, n.created_at
       FROM notifications n
       LEFT JOIN users u ON u.id = n.user_id
       WHERE (u.firebase_uid = $1 OR n.user_id IS NULL)
       ${filterSql}
       ORDER BY n.created_at DESC
       LIMIT 60`,
      params
    );
    res.json({ notifications: result.rows });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/read', requireAuth, async (req, res, next) => {
  try {
    const result = await query(
      `UPDATE notifications n
       SET is_read = TRUE
       FROM users u
       WHERE n.id = $1 AND n.user_id = u.id AND u.firebase_uid = $2
       RETURNING n.id, n.is_read`,
      [req.params.id, req.user.uid]
    );
    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'Notification not found' });
    }
    res.json({ notification: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

router.post('/mark-all-read', requireAuth, async (req, res, next) => {
  try {
    await query(
      `UPDATE notifications n
       SET is_read = TRUE
       FROM users u
       WHERE n.user_id = u.id AND u.firebase_uid = $1 AND n.is_read = FALSE`,
      [req.user.uid]
    );
    res.json({ updated: true });
  } catch (err) {
    next(err);
  }
});

export default router;

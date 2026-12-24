import crypto from 'node:crypto';
import { getFirebaseAdmin } from '../config/firebase.js';
import { config } from '../config/env.js';
import { query } from '../config/db.js';

const ALLOWED_DEMO_ROLES = new Set(['passenger', 'driver', 'admin', 'operator']);

/**
 * Ensures the authenticated user exists in PostgreSQL `users` table and returns the DB row.
 */
export async function ensureDbUser(user) {
  const passengerCode = `NB-USR-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const res = await query(
    `INSERT INTO users (firebase_uid, email, display_name, role, passenger_code)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (firebase_uid) DO UPDATE
       SET email = COALESCE(EXCLUDED.email, users.email),
           passenger_code = COALESCE(users.passenger_code, EXCLUDED.passenger_code)
     RETURNING id, firebase_uid, email, phone_number, display_name, role, passenger_code, notifications_enabled, settings, is_active, created_at`,
    [
      user.uid,
      user.email || `${user.uid}@nexabus.local`,
      user.displayName || user.email || 'NexaBus Passenger',
      user.role || 'passenger',
      passengerCode,
    ]
  );
  return res.rows[0];
}

/**
 * Verifies Firebase ID token from Authorization: Bearer <token>.
 * In development without Firebase configured, supports explicit x-demo-user header ONLY when NODE_ENV !== 'production'.
 */
export async function requireAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;

    if (!token) {
      if (config.nodeEnv !== 'production' && req.headers['x-demo-user']) {
        const requestedRole = String(req.headers['x-demo-role'] || 'passenger').toLowerCase();
        const role = ALLOWED_DEMO_ROLES.has(requestedRole) ? requestedRole : 'passenger';
        req.user = {
          uid: String(req.headers['x-demo-user']),
          email: `${String(req.headers['x-demo-user'])}@nexabus.local`,
          role,
          isDemoUser: true,
        };
        return next();
      }
      return res.status(401).json({ error: 'Authentication required' });
    }

    const fb = getFirebaseAdmin();
    if (!fb) {
      return res.status(503).json({ error: 'Authentication service unavailable' });
    }

    const decoded = await fb.auth().verifyIdToken(token);
    const dbRes = await query(
      'SELECT id, role, is_active, passenger_code FROM users WHERE firebase_uid = $1',
      [decoded.uid]
    );

    const dbUser = dbRes.rows[0];
    if (dbUser && dbUser.is_active === false) {
      return res.status(403).json({ error: 'Account is suspended' });
    }

    req.user = {
      id: dbUser?.id || null,
      uid: decoded.uid,
      email: decoded.email || null,
      role: dbUser?.role || decoded.role || 'passenger',
      passengerCode: dbUser?.passenger_code || null,
    };
    return next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired authentication token' });
  }
}

/**
 * Role-based access control for administrator routes.
 * Accepts either a valid ADMIN_API_KEY header (for server/dashboard ops) or an authenticated admin user.
 */
export function requireAdmin(req, res, next) {
  const apiKey = req.headers['x-admin-api-key'];
  if (config.security.adminApiKey && apiKey === config.security.adminApiKey) {
    req.user = { uid: 'admin-api-key', role: 'admin' };
    return next();
  }

  return requireAuth(req, res, () => {
    if (req.user?.role !== 'admin') {
      return res.status(403).json({ error: 'Administrator privileges required' });
    }
    return next();
  });
}

/**
 * Role-based access control for QR Scanner & Driver operations.
 * Only 'driver' or 'admin' roles (or valid ADMIN_API_KEY) are permitted.
 */
export function requireDriverOrAdmin(req, res, next) {
  const apiKey = req.headers['x-admin-api-key'];
  if (config.security.adminApiKey && apiKey === config.security.adminApiKey) {
    req.user = { uid: 'admin-api-key', role: 'admin' };
    return next();
  }

  return requireAuth(req, res, () => {
    if (req.user?.role !== 'driver' && req.user?.role !== 'admin') {
      return res.status(403).json({ error: 'Driver or administrator privileges required' });
    }
    return next();
  });
}

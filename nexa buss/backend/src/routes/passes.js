import { Router } from 'express';
import { z } from 'zod';
import { query } from '../config/db.js';
import { ensureDbUser, requireAuth } from '../middleware/auth.js';
import {
  generateNonce,
  generatePassCode,
  generateQrSvg,
  signQrToken,
} from '../services/qrService.js';

const router = Router();
router.use(requireAuth);

const PASS_CATALOG = {
  ORDINARY_PASS: { name: 'Ordinary Pass', days: 30, priceInr: 1200, description: 'Valid on all Non-AC BMTC Ordinary city buses (Demo Reference).' },
  EXPRESS_PASS: { name: 'Express Pass', days: 30, priceInr: 1500, description: 'Valid on Ordinary and Limited-Stop Express services (Demo Reference).' },
  VAJRA_GOLD_PASS: { name: 'Vajra Gold Pass', days: 30, priceInr: 2000, description: 'Unlimited travel on AC Vajra and Ordinary BMTC services (Demo Reference).' },
  VAYU_VAJRA_PASS: { name: 'Vayu Vajra Pass', days: 30, priceInr: 3200, description: 'Includes Kempegowda International Airport (KIA) AC Vayu Vajra routes (Demo Reference).' },
  NICE_ROAD_PASS: { name: 'NICE Road Pass', days: 30, priceInr: 2400, description: 'Valid on NICE Road express corridor & feeder routes (Demo Reference).' },
  DAILY_COMMUTER: { name: 'Daily Commuter Pass', days: 1, priceInr: 80, description: '24-hour unlimited city bus travel (Demo Reference).' },
  WEEKLY_PASS: { name: 'Weekly Pass', days: 7, priceInr: 450, description: '7-day unlimited non-AC travel (Demo Reference).' },
  MONTHLY_ALL_ROUTES: { name: 'Monthly All Routes', days: 30, priceInr: 1200, description: '30-day all-route city pass (Demo Reference).' },
  VAJRA_AC_MONTHLY: { name: 'Vajra AC Monthly', days: 30, priceInr: 2000, description: '30-day AC Vajra pass (Demo Reference).' },
  STUDENT_PASS: { name: 'Student Pass', days: 90, priceInr: 600, description: 'Quarterly concessional student pass (Demo Reference).' },
};

const PASS_DURATIONS = Object.fromEntries(
  Object.entries(PASS_CATALOG).map(([k, v]) => [k, v.days])
);

// Pass catalog (names, prices, validity)
router.get('/catalog', (_req, res) => {
  res.json({
    isDemo: true,
    notice: 'Demo pass catalog & reference pricing — not an official BMTC pass purchase.',
    passes: Object.entries(PASS_CATALOG).map(([type, info]) => ({ type, ...info })),
  });
});

// List all active & expired passes for the user
router.get('/history', async (req, res, next) => {
  try {
    const dbUser = await ensureDbUser(req.user);
    const result = await query(
      `SELECT * FROM bus_passes WHERE user_id = $1 ORDER BY created_at DESC LIMIT 30`,
      [dbUser.id]
    );
    const passes = result.rows.map((p) => formatPassResponse(p, dbUser));
    res.json({
      active: passes.filter((p) => p.status === 'ACTIVE'),
      expired: passes.filter((p) => p.status !== 'ACTIVE'),
    });
  } catch (err) {
    next(err);
  }
});

async function createDefaultPassForUser(dbUser, passType = 'MONTHLY_ALL_ROUTES') {
  const days = PASS_DURATIONS[passType] || 30;
  const passCode = generatePassCode();
  const nonce = generateNonce();
  const validFrom = new Date();
  const validUntil = new Date(validFrom.getTime() + days * 24 * 60 * 60 * 1000);

  const res = await query(
    `INSERT INTO bus_passes (pass_code, user_id, pass_type, status, valid_from, valid_until, qr_hmac_nonce, is_demo)
     VALUES ($1, $2, $3, 'ACTIVE', $4, $5, $6, $7)
     RETURNING *`,
    [passCode, dbUser.id, passType, validFrom.toISOString(), validUntil.toISOString(), nonce, Boolean(dbUser.firebase_uid?.startsWith('demo-'))]
  );
  return res.rows[0];
}

function formatPassResponse(pass, dbUser) {
  const now = new Date();
  const expired = new Date(pass.valid_until) < now;
  const effectiveStatus = pass.status === 'ACTIVE' && expired ? 'EXPIRED' : pass.status;
  const daysRemaining = Math.max(0, Math.ceil((new Date(pass.valid_until) - now) / (1000 * 60 * 60 * 24)));
  const qrToken = signQrToken({ type: 'PASS', code: pass.pass_code, nonce: pass.qr_hmac_nonce });
  const qrSvg = generateQrSvg(qrToken, 220);

  return {
    id: pass.id,
    passCode: pass.pass_code,
    passengerId: dbUser.passenger_code || dbUser.id,
    passengerName: dbUser.display_name || dbUser.email,
    passengerEmail: dbUser.email,
    passType: pass.pass_type,
    status: effectiveStatus,
    validFrom: pass.valid_from,
    validUntil: pass.valid_until,
    daysRemaining,
    isDemo: Boolean(pass.is_demo),
    qrToken,
    qrSvg,
    lastScannedAt: pass.last_scanned_at,
  };
}

// Get or auto-issue the authenticated passenger's digital bus pass
router.get('/me', async (req, res, next) => {
  try {
    const dbUser = await ensureDbUser(req.user);
    const existing = await query(
      `SELECT * FROM bus_passes WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [dbUser.id]
    );

    let pass = existing.rows[0];
    if (!pass) {
      pass = await createDefaultPassForUser(dbUser);
    } else if (pass.status === 'ACTIVE' && new Date(pass.valid_until) < new Date()) {
      const upd = await query(
        `UPDATE bus_passes SET status = 'EXPIRED', updated_at = NOW() WHERE id = $1 RETURNING *`,
        [pass.id]
      );
      pass = upd.rows[0];
    }

    const formatted = formatPassResponse(pass, dbUser);

    // Emit pass expiry reminder notification if expiring within 3 days
    if (formatted.status === 'ACTIVE' && formatted.daysRemaining <= 3) {
      await query(
        `INSERT INTO notifications (user_id, title, body, notification_type)
         SELECT $1, $2, $3, 'PASS_EXPIRY'
         WHERE NOT EXISTS (
           SELECT 1 FROM notifications
           WHERE user_id = $1 AND notification_type = 'PASS_EXPIRY'
             AND created_at > NOW() - INTERVAL '24 hours'
         )`,
        [
          dbUser.id,
          'Bus Pass Expiring Soon',
          `Your ${formatted.passType} (${formatted.passCode}) expires in ${formatted.daysRemaining} day(s). Renew it to avoid interruption.`,
        ]
      );
    }

    res.json({ pass: formatted });
  } catch (err) {
    next(err);
  }
});

// Renew passenger bus pass (rotates nonce so old QR screenshots cannot be reused)
const renewSchema = z.object({
  passType: z
    .enum([
      'ORDINARY_PASS',
      'EXPRESS_PASS',
      'VAJRA_GOLD_PASS',
      'VAYU_VAJRA_PASS',
      'NICE_ROAD_PASS',
      'DAILY_COMMUTER',
      'WEEKLY_PASS',
      'MONTHLY_ALL_ROUTES',
      'VAJRA_AC_MONTHLY',
      'STUDENT_PASS',
    ])
    .optional(),
});

router.post('/renew', async (req, res, next) => {
  try {
    const parsed = renewSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid pass renewal payload', details: parsed.error.flatten() });
    }

    const dbUser = await ensureDbUser(req.user);
    const existing = await query(
      `SELECT * FROM bus_passes WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [dbUser.id]
    );

    const passType = parsed.data.passType || existing.rows[0]?.pass_type || 'MONTHLY_ALL_ROUTES';
    const days = PASS_DURATIONS[passType] || 30;
    const now = new Date();
    const baseDate =
      existing.rows[0] && new Date(existing.rows[0].valid_until) > now
        ? new Date(existing.rows[0].valid_until)
        : now;
    const validUntil = new Date(baseDate.getTime() + days * 24 * 60 * 60 * 1000);
    const newNonce = generateNonce();

    let pass;
    if (existing.rows[0]) {
      const upd = await query(
        `UPDATE bus_passes
         SET pass_type = $1,
             status = 'ACTIVE',
             valid_until = $2,
             qr_hmac_nonce = $3,
             updated_at = NOW()
         WHERE id = $4
         RETURNING *`,
        [passType, validUntil.toISOString(), newNonce, existing.rows[0].id]
      );
      pass = upd.rows[0];
    } else {
      pass = await createDefaultPassForUser(dbUser, passType);
    }

    await query(
      `INSERT INTO notifications (user_id, title, body, notification_type)
       VALUES ($1, $2, $3, 'SYSTEM_INFO')`,
      [
        dbUser.id,
        'Digital Bus Pass Renewed',
        `Pass ${pass.pass_code} (${pass.pass_type}) is active until ${new Date(pass.valid_until).toLocaleDateString()}.`,
      ]
    );

    res.json({ pass: formatPassResponse(pass, dbUser) });
  } catch (err) {
    next(err);
  }
});

// Return raw SVG image for download
router.get('/:id/qr.svg', async (req, res, next) => {
  try {
    const dbUser = await ensureDbUser(req.user);
    const result = await query(
      `SELECT * FROM bus_passes WHERE id = $1 AND user_id = $2`,
      [req.params.id, dbUser.id]
    );
    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'Bus pass not found' });
    }
    const pass = result.rows[0];
    const token = signQrToken({ type: 'PASS', code: pass.pass_code, nonce: pass.qr_hmac_nonce });
    const svg = generateQrSvg(token, 320);
    res.setHeader('Content-Type', 'image/svg+xml');
    res.setHeader('Content-Disposition', `attachment; filename="${pass.pass_code}.svg"`);
    res.send(svg);
  } catch (err) {
    next(err);
  }
});

export default router;

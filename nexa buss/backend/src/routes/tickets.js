import { Router } from 'express';
import { z } from 'zod';
import { query } from '../config/db.js';
import { ensureDbUser, requireAuth } from '../middleware/auth.js';
import {
  generateNonce,
  generateQrSvg,
  generateTicketCode,
  signQrToken,
} from '../services/qrService.js';

const router = Router();

export function calculateTicketFare({ distanceKm, serviceType = 'Ordinary' }) {
  const dist = Math.max(1, Number(distanceKm) || 3);
  const isAc = /vajra|ac/i.test(serviceType);
  const baseFare = isAc ? 20 : 10;
  const perKm = isAc ? 3.5 : 1.75;
  const raw = baseFare + dist * perKm;
  return Math.max(baseFare, Math.round(raw / 5) * 5);
}

// Estimate ticket fare between two stops on a route
router.get('/estimate', async (req, res, next) => {
  try {
    const { routeId, fromStopId, toStopId } = req.query;
    const passengerCount = Math.min(6, Math.max(1, Number(req.query.passengerCount || 1)));
    if (!routeId || !fromStopId || !toStopId) {
      return res.status(400).json({ error: 'routeId, fromStopId, and toStopId are required' });
    }

    const routeRes = await query('SELECT id, route_number, route_name, service_type FROM bus_routes WHERE id = $1', [
      routeId,
    ]);
    if (routeRes.rowCount === 0) {
      return res.status(404).json({ error: 'Route not found' });
    }
    const route = routeRes.rows[0];

    const stopsRes = await query(
      `SELECT id, stop_name, stop_order, distance_from_start_km
       FROM route_stops
       WHERE route_id = $1 AND id IN ($2, $3)`,
      [routeId, fromStopId, toStopId]
    );
    if (stopsRes.rowCount < 2) {
      return res.status(400).json({ error: 'Both stops must belong to the selected route' });
    }

    const fromStop = stopsRes.rows.find((s) => s.id === fromStopId);
    const toStop = stopsRes.rows.find((s) => s.id === toStopId);
    const distanceKm = Math.max(
      1,
      Math.abs(Number(toStop.distance_from_start_km) - Number(fromStop.distance_from_start_km))
    );
    const unitFareInr = calculateTicketFare({ distanceKm, serviceType: route.service_type });
    const fareInr = unitFareInr * passengerCount;

    res.json({
      route,
      fromStop,
      toStop,
      passengerCount,
      unitFareInr,
      distanceKm: Number(distanceKm.toFixed(2)),
      fareInr,
      paymentMode: 'DEMO_PAYMENT',
      paymentNotice: 'Demo payment mode active — no real money is charged. Not an official BMTC ticket.',
    });
  } catch (err) {
    next(err);
  }
});

router.use(requireAuth);

const bookTicketSchema = z.object({
  routeId: z.string().uuid(),
  fromStopId: z.string().uuid(),
  toStopId: z.string().uuid(),
  passengerCount: z.coerce.number().int().min(1).max(6).default(1),
  journeyDate: z.string().optional(),
  paymentMode: z.enum(['DEMO_PAYMENT', 'SANDBOX_WALLET', 'SANDBOX_UPI']).default('DEMO_PAYMENT'),
});

// Book a digital bus ticket (Demo Payment)
router.post('/book', async (req, res, next) => {
  try {
    const parsed = bookTicketSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid ticket booking payload', details: parsed.error.flatten() });
    }

    const { routeId, fromStopId, toStopId, passengerCount, journeyDate, paymentMode } = parsed.data;
    if (fromStopId === toStopId) {
      return res.status(400).json({ error: 'Source and destination stops must be different' });
    }

    const dbUser = await ensureDbUser(req.user);

    const routeRes = await query('SELECT id, route_number, route_name, service_type FROM bus_routes WHERE id = $1', [
      routeId,
    ]);
    if (routeRes.rowCount === 0) {
      return res.status(404).json({ error: 'Route not found' });
    }
    const route = routeRes.rows[0];

    const stopsRes = await query(
      `SELECT id, stop_name, distance_from_start_km FROM route_stops WHERE route_id = $1 AND id IN ($2, $3)`,
      [routeId, fromStopId, toStopId]
    );
    if (stopsRes.rowCount < 2) {
      return res.status(400).json({ error: 'Invalid source or destination stop for this route' });
    }

    const fromStop = stopsRes.rows.find((s) => s.id === fromStopId);
    const toStop = stopsRes.rows.find((s) => s.id === toStopId);
    const distanceKm = Math.max(
      1,
      Math.abs(Number(toStop.distance_from_start_km) - Number(fromStop.distance_from_start_km))
    );
    const fareInr = calculateTicketFare({ distanceKm, serviceType: route.service_type }) * passengerCount;

    const ticketCode = generateTicketCode();
    const nonce = generateNonce();
    const validUntil = new Date(Date.now() + 12 * 60 * 60 * 1000); // 12-hour validity window
    const journeyDateStr = journeyDate || new Date().toISOString().slice(0, 10);

    const insertRes = await query(
      `INSERT INTO digital_tickets
        (ticket_code, user_id, route_id, from_stop_id, to_stop_id, from_stop_name, to_stop_name, fare_inr, passenger_count, payment_mode, status, qr_hmac_nonce, journey_date, valid_until)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'VALID', $11, $12, $13)
       RETURNING *`,
      [
        ticketCode,
        dbUser.id,
        routeId,
        fromStopId,
        toStopId,
        fromStop.stop_name,
        toStop.stop_name,
        fareInr,
        passengerCount,
        paymentMode,
        nonce,
        journeyDateStr,
        validUntil.toISOString(),
      ]
    );

    const ticket = insertRes.rows[0];
    const qrToken = signQrToken({ type: 'TICKET', code: ticket.ticket_code, nonce: ticket.qr_hmac_nonce });
    const qrSvg = generateQrSvg(qrToken, 200);

    await query(
      `INSERT INTO notifications (user_id, title, body, notification_type, route_id, stop_id)
       VALUES ($1, $2, $3, 'TICKET_CONFIRMATION', $4, $5)`,
      [
        dbUser.id,
        `Ticket Confirmed: ${route.route_number}`,
        `${fromStop.stop_name} → ${toStop.stop_name} (₹${fareInr} Demo Payment). Ticket ID: ${ticket.ticket_code}`,
        routeId,
        fromStopId,
      ]
    );

    res.status(201).json({
      ticket: {
        ...ticket,
        routeNumber: route.route_number,
        routeName: route.route_name,
        serviceType: route.service_type,
        passengerId: dbUser.passenger_code || dbUser.id,
        passengerName: dbUser.display_name || dbUser.email,
        qrToken,
        qrSvg,
        isDemoPayment: true,
      },
    });
  } catch (err) {
    next(err);
  }
});

// Get passenger's ticket history
router.get('/history', async (req, res, next) => {
  try {
    const dbUser = await ensureDbUser(req.user);
    const result = await query(
      `SELECT t.*, r.route_number, r.route_name, r.service_type
       FROM digital_tickets t
       JOIN bus_routes r ON r.id = t.route_id
       WHERE t.user_id = $1
       ORDER BY t.created_at DESC
       LIMIT 50`,
      [dbUser.id]
    );

    const tickets = result.rows.map((t) => {
      const qrToken = signQrToken({ type: 'TICKET', code: t.ticket_code, nonce: t.qr_hmac_nonce });
      return {
        ...t,
        qrToken,
        qrSvg: generateQrSvg(qrToken, 180),
        isDemoPayment: t.payment_mode === 'DEMO_PAYMENT',
      };
    });

    res.json({ count: tickets.length, tickets });
  } catch (err) {
    next(err);
  }
});

// Get single ticket by ID
router.get('/:id', async (req, res, next) => {
  try {
    const dbUser = await ensureDbUser(req.user);
    const result = await query(
      `SELECT t.*, r.route_number, r.route_name, r.service_type
       FROM digital_tickets t
       JOIN bus_routes r ON r.id = t.route_id
       WHERE t.id = $1 AND (t.user_id = $2 OR $3 = 'admin')`,
      [req.params.id, dbUser.id, req.user.role]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'Ticket not found' });
    }
    const t = result.rows[0];
    const qrToken = signQrToken({ type: 'TICKET', code: t.ticket_code, nonce: t.qr_hmac_nonce });
    res.json({
      ticket: {
        ...t,
        passengerId: dbUser.passenger_code || dbUser.id,
        passengerName: dbUser.display_name || dbUser.email,
        qrToken,
        qrSvg: generateQrSvg(qrToken, 220),
        isDemoPayment: t.payment_mode === 'DEMO_PAYMENT',
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;

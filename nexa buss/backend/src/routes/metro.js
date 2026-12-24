import { Router } from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import { query } from '../config/db.js';
import { ensureDbUser, requireAuth } from '../middleware/auth.js';
import { planJourneys } from '../services/journeyPlannerService.js';
import { generateQrSvg, signQrToken } from '../services/qrService.js';

const router = Router();

export const SIMULATED_METRO_LINES = [
  {
    id: 'PURPLE_LINE',
    name: 'Purple Line (Challaghatta ↔ Whitefield)',
    color: '#7c3aed',
    frequencyMin: 6,
    stations: [
      { code: 'MTR-KBG', name: 'Kempegowda Bus Station (Majestic)', lat: 12.9756, lon: 77.5728, interchange: ['Green Line', 'BMTC KBS'] },
      { code: 'MTR-MGR', name: 'MG Road', lat: 12.9756, lon: 77.6066, interchange: ['BMTC Corridor'] },
      { code: 'MTR-IND', name: 'Indiranagar', lat: 12.9784, lon: 77.6408, interchange: ['BMTC 335-E'] },
      { code: 'MTR-KRP', name: 'KR Puram', lat: 12.9999, lon: 77.6952, interchange: ['BMTC 500-D'] },
      { code: 'MTR-WTF', name: 'Whitefield TTMC', lat: 12.9964, lon: 77.7565, interchange: ['BMTC Whitefield'] },
    ],
  },
  {
    id: 'GREEN_LINE',
    name: 'Green Line (Nagasandra ↔ Silk Institute)',
    color: '#16a34a',
    frequencyMin: 7,
    stations: [
      { code: 'MTR-YPR', name: 'Yeshwanthpur', lat: 13.0238, lon: 77.5504, interchange: ['BMTC Yeshwanthpur'] },
      { code: 'MTR-KBG', name: 'Kempegowda Bus Station (Majestic)', lat: 12.9756, lon: 77.5728, interchange: ['Purple Line', 'BMTC KBS'] },
      { code: 'MTR-KRM', name: 'KR Market', lat: 12.9635, lon: 77.5767, interchange: ['BMTC KR Market'] },
      { code: 'MTR-BSK', name: 'Banashankari', lat: 12.9154, lon: 77.5736, interchange: ['BMTC Banashankari'] },
    ],
  },
  {
    id: 'YELLOW_LINE',
    name: 'Yellow Line (RV Road ↔ Bommasandra)',
    color: '#ca8a04',
    frequencyMin: 10,
    stations: [
      { code: 'MTR-SLK', name: 'Central Silk Board', lat: 12.9177, lon: 77.6229, interchange: ['BMTC 500-D', 'BMTC 356-C'] },
      { code: 'MTR-ELC', name: 'Electronic City Phase 1', lat: 12.8452, lon: 77.6602, interchange: ['BMTC 356-C'] },
    ],
  },
];

export const SIMULATED_METRO_CORRIDORS = [
  { lineName: 'Purple Line', fromStation: 'MG Road', toStation: 'Whitefield TTMC', distanceKm: 18.7, durationMin: 32, stopsCount: 4 },
  { lineName: 'Purple Line', fromStation: 'KR Puram', toStation: 'Whitefield TTMC', distanceKm: 12.0, durationMin: 20, stopsCount: 2 },
  { lineName: 'Yellow Line', fromStation: 'Central Silk Board', toStation: 'Electronic City Phase 1', distanceKm: 9.0, durationMin: 16, stopsCount: 2 },
];

// Metro stations, lines, and interchange overview (Simulated until official BMRCL API connected)
router.get('/overview', (_req, res) => {
  res.json({
    isSimulated: true,
    notice: 'Simulated Namma Metro data for demonstration until an official BMRCL API is connected.',
    lines: SIMULATED_METRO_LINES,
  });
});

// Combined Bus + Metro journey planner
router.get('/plan', async (req, res, next) => {
  try {
    const from = String(req.query.from || '').trim();
    const to = String(req.query.to || '').trim();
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
      metroCorridors: SIMULATED_METRO_CORRIDORS,
    });

    res.json({
      isSimulated: true,
      notice: 'Metro segments use simulated Namma Metro schedules.',
      from,
      to,
      options,
    });
  } catch (err) {
    next(err);
  }
});

// Book a simulated Demo Metro QR Ticket
const metroTicketSchema = z.object({
  lineId: z.string().min(2),
  fromStation: z.string().min(2),
  toStation: z.string().min(2),
  passengerCount: z.coerce.number().int().min(1).max(6).default(1),
});

router.post('/tickets/book', requireAuth, async (req, res, next) => {
  try {
    const parsed = metroTicketSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid metro ticket payload', details: parsed.error.flatten() });
    }
    const { lineId, fromStation, toStation, passengerCount } = parsed.data;
    if (fromStation === toStation) {
      return res.status(400).json({ error: 'Origin and destination metro stations must differ' });
    }

    await ensureDbUser(req.user);
    const ticketCode = `MTK-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const nonce = crypto.randomBytes(8).toString('hex');
    const farePerPassenger = 30;
    const totalFareInr = farePerPassenger * passengerCount;

    const qrToken = signQrToken({ type: 'METRO_DEMO', code: ticketCode, nonce });
    const qrSvg = generateQrSvg(qrToken, 190);

    res.status(201).json({
      ticket: {
        ticketCode,
        lineId,
        fromStation,
        toStation,
        passengerCount,
        fareInr: totalFareInr,
        status: 'VALID',
        isDemo: true,
        notice: 'SIMULATED METRO DEMO TICKET — Not valid for actual BMRCL travel.',
        validUntil: new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString(),
        qrToken,
        qrSvg,
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;

import { Router } from 'express';
import { z } from 'zod';
import { query } from '../config/db.js';
import { ensureDbUser, requireDriverOrAdmin } from '../middleware/auth.js';
import { verifyQrToken } from '../services/qrService.js';

const router = Router();
router.use(requireDriverOrAdmin);

const validateSchema = z.object({
  qrToken: z.string().min(4).optional(),
  manualCode: z.string().min(4).max(64).optional(),
  busId: z.string().uuid().optional().nullable(),
});

async function recordScan({
  scannerUserId,
  scannerRole,
  targetType,
  targetId = null,
  targetCode = null,
  passengerUserId = null,
  busId = null,
  routeId = null,
  resultStatus,
  reason,
}) {
  await query(
    `INSERT INTO qr_scan_history
      (scanner_user_id, scanner_role, scan_target_type, target_id, target_code, passenger_user_id, bus_id, route_id, result_status, reason)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [scannerUserId, scannerRole, targetType, targetId, targetCode, passengerUserId, busId, routeId, resultStatus, reason]
  );
}

/**
 * Validates a scanned QR token or manual Pass/Ticket ID against backend DB records.
 * Never trusts passenger details embedded in QR text.
 */
router.post('/validate', async (req, res, next) => {
  try {
    const parsed = validateSchema.safeParse(req.body);
    if (!parsed.success || (!parsed.data.qrToken && !parsed.data.manualCode)) {
      return res.status(400).json({ error: 'Either qrToken or manualCode is required' });
    }

    const scannerDbUser = req.user.uid === 'admin-api-key' ? null : await ensureDbUser(req.user);
    const scannerUserId = scannerDbUser?.id || null;
    const scannerRole = req.user.role || 'driver';
    const busId = parsed.data.busId || null;

    let lookupType = null;
    let lookupCode = null;
    let tokenNonce = null;

    if (parsed.data.qrToken) {
      const verified = verifyQrToken(parsed.data.qrToken);
      if (!verified.valid) {
        await recordScan({
          scannerUserId,
          scannerRole,
          targetType: 'UNKNOWN',
          targetCode: parsed.data.qrToken.slice(0, 60),
          busId,
          resultStatus: 'INVALID',
          reason: verified.reason,
        });
        return res.status(400).json({
          valid: false,
          status: 'INVALID',
          message: verified.reason,
        });
      }
      lookupType = verified.type;
      lookupCode = verified.code;
      tokenNonce = verified.nonce;
    } else {
      const code = parsed.data.manualCode.trim().toUpperCase();
      lookupCode = code;
      if (code.startsWith('NB-PASS-')) lookupType = 'PASS';
      else if (code.startsWith('NB-TKT-')) lookupType = 'TICKET';
      else {
        await recordScan({
          scannerUserId,
          scannerRole,
          targetType: 'UNKNOWN',
          targetCode: code,
          busId,
          resultStatus: 'INVALID',
          reason: 'Unrecognized pass or ticket ID prefix',
        });
        return res.status(404).json({
          valid: false,
          status: 'INVALID',
          message: 'Unrecognized pass or ticket ID format (expected NB-PASS-... or NB-TKT-...)',
        });
      }
    }

    if (lookupType === 'PASS') {
      const passRes = await query(
        `SELECT p.*, u.display_name, u.email, u.passenger_code
         FROM bus_passes p
         JOIN users u ON u.id = p.user_id
         WHERE p.pass_code = $1`,
        [lookupCode]
      );

      if (passRes.rowCount === 0) {
        await recordScan({
          scannerUserId,
          scannerRole,
          targetType: 'PASS',
          targetCode: lookupCode,
          busId,
          resultStatus: 'INVALID',
          reason: 'Pass ID not found in backend records',
        });
        return res.status(404).json({ valid: false, status: 'INVALID', message: 'Bus pass not found' });
      }

      const pass = passRes.rows[0];
      if (tokenNonce && pass.qr_hmac_nonce !== tokenNonce) {
        await recordScan({
          scannerUserId,
          scannerRole,
          targetType: 'PASS',
          targetId: pass.id,
          targetCode: pass.pass_code,
          passengerUserId: pass.user_id,
          busId,
          resultStatus: 'INVALID',
          reason: 'Superseded or revoked QR code nonce',
        });
        return res.status(403).json({
          valid: false,
          status: 'INVALID',
          message: 'This QR code has been superseded by a newer pass renewal.',
        });
      }

      const isExpired = pass.status !== 'ACTIVE' || new Date(pass.valid_until) < new Date();
      if (isExpired) {
        await recordScan({
          scannerUserId,
          scannerRole,
          targetType: 'PASS',
          targetId: pass.id,
          targetCode: pass.pass_code,
          passengerUserId: pass.user_id,
          busId,
          resultStatus: 'EXPIRED',
          reason: `Pass status is ${pass.status}, valid until ${pass.valid_until}`,
        });
        return res.json({
          valid: false,
          status: 'EXPIRED',
          message: 'Bus pass is expired or inactive.',
          passenger: {
            passengerId: pass.passenger_code || pass.user_id,
            name: pass.display_name || pass.email,
            email: pass.email,
          },
          pass: {
            passCode: pass.pass_code,
            passType: pass.pass_type,
            status: 'EXPIRED',
            validUntil: pass.valid_until,
          },
        });
      }

      // Duplicate rapid scan guard on same bus within 5 minutes
      if (
        pass.last_scanned_at &&
        Date.now() - new Date(pass.last_scanned_at).getTime() < 5 * 60 * 1000 &&
        (!busId || pass.last_scanned_bus_id === busId)
      ) {
        await recordScan({
          scannerUserId,
          scannerRole,
          targetType: 'PASS',
          targetId: pass.id,
          targetCode: pass.pass_code,
          passengerUserId: pass.user_id,
          busId,
          resultStatus: 'DUPLICATE',
          reason: 'Pass already validated within the last 5 minutes on this bus',
        });
        return res.json({
          valid: false,
          status: 'DUPLICATE',
          message: 'Duplicate scan blocked: pass was already validated moments ago.',
          passenger: {
            passengerId: pass.passenger_code || pass.user_id,
            name: pass.display_name || pass.email,
            email: pass.email,
          },
          pass: {
            passCode: pass.pass_code,
            passType: pass.pass_type,
            status: pass.status,
            validUntil: pass.valid_until,
          },
        });
      }

      await query(
        `UPDATE bus_passes SET last_scanned_at = NOW(), last_scanned_bus_id = $1 WHERE id = $2`,
        [busId, pass.id]
      );

      await recordScan({
        scannerUserId,
        scannerRole,
        targetType: 'PASS',
        targetId: pass.id,
        targetCode: pass.pass_code,
        passengerUserId: pass.user_id,
        busId,
        resultStatus: 'VALID',
        reason: 'Pass verified against backend records',
      });

      return res.json({
        valid: true,
        status: 'VALID',
        targetType: 'PASS',
        message: 'Valid Digital Bus Pass',
        passenger: {
          passengerId: pass.passenger_code || pass.user_id,
          name: pass.display_name || pass.email,
          email: pass.email,
        },
        pass: {
          passCode: pass.pass_code,
          passType: pass.pass_type,
          status: pass.status,
          validFrom: pass.valid_from,
          validUntil: pass.valid_until,
        },
      });
    }

    // TICKET validation
    const ticketRes = await query(
      `SELECT t.*, u.display_name, u.email, u.passenger_code, r.route_number, r.route_name
       FROM digital_tickets t
       JOIN users u ON u.id = t.user_id
       JOIN bus_routes r ON r.id = t.route_id
       WHERE t.ticket_code = $1`,
      [lookupCode]
    );

    if (ticketRes.rowCount === 0) {
      await recordScan({
        scannerUserId,
        scannerRole,
        targetType: 'TICKET',
        targetCode: lookupCode,
        busId,
        resultStatus: 'INVALID',
        reason: 'Ticket ID not found',
      });
      return res.status(404).json({ valid: false, status: 'INVALID', message: 'Digital ticket not found' });
    }

    const ticket = ticketRes.rows[0];
    if (tokenNonce && ticket.qr_hmac_nonce !== tokenNonce) {
      await recordScan({
        scannerUserId,
        scannerRole,
        targetType: 'TICKET',
        targetId: ticket.id,
        targetCode: ticket.ticket_code,
        passengerUserId: ticket.user_id,
        busId,
        routeId: ticket.route_id,
        resultStatus: 'INVALID',
        reason: 'Ticket QR nonce mismatch',
      });
      return res.status(403).json({ valid: false, status: 'INVALID', message: 'Invalid ticket QR signature.' });
    }

    if (ticket.status === 'USED') {
      await recordScan({
        scannerUserId,
        scannerRole,
        targetType: 'TICKET',
        targetId: ticket.id,
        targetCode: ticket.ticket_code,
        passengerUserId: ticket.user_id,
        busId,
        routeId: ticket.route_id,
        resultStatus: 'DUPLICATE',
        reason: `Ticket already used at ${ticket.validated_at}`,
      });
      return res.json({
        valid: false,
        status: 'DUPLICATE',
        targetType: 'TICKET',
        message: 'Ticket already used (duplicate validation prevented).',
        passenger: {
          passengerId: ticket.passenger_code || ticket.user_id,
          name: ticket.display_name || ticket.email,
        },
        ticket: {
          ticketCode: ticket.ticket_code,
          routeNumber: ticket.route_number,
          fromStop: ticket.from_stop_name,
          toStop: ticket.to_stop_name,
          fareInr: ticket.fare_inr,
          status: ticket.status,
        },
      });
    }

    if (ticket.status !== 'VALID' || new Date(ticket.valid_until) < new Date()) {
      await recordScan({
        scannerUserId,
        scannerRole,
        targetType: 'TICKET',
        targetId: ticket.id,
        targetCode: ticket.ticket_code,
        passengerUserId: ticket.user_id,
        busId,
        routeId: ticket.route_id,
        resultStatus: 'EXPIRED',
        reason: 'Ticket expired or cancelled',
      });
      return res.json({
        valid: false,
        status: 'EXPIRED',
        targetType: 'TICKET',
        message: 'Digital ticket is expired or cancelled.',
        ticket: {
          ticketCode: ticket.ticket_code,
          status: 'EXPIRED',
          validUntil: ticket.valid_until,
        },
      });
    }

    await query(
      `UPDATE digital_tickets SET status = 'USED', validated_at = NOW(), validated_by_bus_id = $1 WHERE id = $2`,
      [busId, ticket.id]
    );

    await recordScan({
      scannerUserId,
      scannerRole,
      targetType: 'TICKET',
      targetId: ticket.id,
      targetCode: ticket.ticket_code,
      passengerUserId: ticket.user_id,
      busId,
      routeId: ticket.route_id,
      resultStatus: 'VALID',
      reason: 'Digital ticket validated and marked USED',
    });

    res.json({
      valid: true,
      status: 'VALID',
      targetType: 'TICKET',
      message: 'Valid Digital Ticket — Marked as Used',
      passenger: {
        passengerId: ticket.passenger_code || ticket.user_id,
        name: ticket.display_name || ticket.email,
        email: ticket.email,
      },
      ticket: {
        ticketCode: ticket.ticket_code,
        routeNumber: ticket.route_number,
        routeName: ticket.route_name,
        fromStop: ticket.from_stop_name,
        toStop: ticket.to_stop_name,
        fareInr: ticket.fare_inr,
        paymentMode: ticket.payment_mode,
        status: 'USED',
      },
    });
  } catch (err) {
    next(err);
  }
});

// Get QR scan history (for drivers & admins)
router.get('/history', async (req, res, next) => {
  try {
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 40)));
    const result = await query(
      `SELECT h.*,
              pu.display_name AS passenger_name, pu.passenger_code,
              su.display_name AS scanner_name,
              b.fleet_number, r.route_number
       FROM qr_scan_history h
       LEFT JOIN users pu ON pu.id = h.passenger_user_id
       LEFT JOIN users su ON su.id = h.scanner_user_id
       LEFT JOIN buses b ON b.id = h.bus_id
       LEFT JOIN bus_routes r ON r.id = h.route_id
       ORDER BY h.scanned_at DESC
       LIMIT $1`,
      [limit]
    );
    res.json({ count: result.rowCount, scans: result.rows });
  } catch (err) {
    next(err);
  }
});

export default router;

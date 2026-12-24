import { Router } from 'express';
import { z } from 'zod';
import { query } from '../config/db.js';
import { ensureDbUser, requireDriverOrAdmin } from '../middleware/auth.js';
import { classifyCapacity } from '../services/capacityService.js';

const router = Router();
router.use(requireDriverOrAdmin);

async function resolveDriverContext(req) {
  const dbUser = req.user.uid === 'admin-api-key' ? null : await ensureDbUser(req.user);
  let driverRes = null;
  if (dbUser) {
    driverRes = await query(
      `SELECT d.*,
              b.fleet_number, b.registration_number, b.vehicle_type, b.capacity, b.occupancy_count, b.service_status AS bus_service_status,
              r.route_number, r.route_name, r.origin_name, r.destination_name
       FROM drivers d
       LEFT JOIN buses b ON b.id = d.assigned_bus_id
       LEFT JOIN bus_routes r ON r.id = COALESCE(d.assigned_route_id, b.route_id)
       WHERE d.user_id = $1`,
      [dbUser.id]
    );
  }

  // Fallback to first active driver in dev/admin preview
  if (!driverRes || driverRes.rowCount === 0) {
    driverRes = await query(
      `SELECT d.*,
              b.fleet_number, b.registration_number, b.vehicle_type, b.capacity, b.occupancy_count, b.service_status AS bus_service_status,
              r.route_number, r.route_name, r.origin_name, r.destination_name
       FROM drivers d
       LEFT JOIN buses b ON b.id = d.assigned_bus_id
       LEFT JOIN bus_routes r ON r.id = COALESCE(d.assigned_route_id, b.route_id)
       ORDER BY d.created_at ASC
       LIMIT 1`
    );
  }

  return { dbUser, driver: driverRes.rows[0] || null };
}

router.get('/dashboard', async (req, res, next) => {
  try {
    const { driver } = await resolveDriverContext(req);
    if (!driver) {
      return res.json({ driver: null, stops: [], scans: [], reports: [] });
    }

    const stopsRes = driver.assigned_route_id
      ? await query(
          `SELECT id, stop_code, stop_name, stop_order, distance_from_start_km, is_major_hub,
                  ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lon
           FROM route_stops WHERE route_id = $1 ORDER BY stop_order ASC`,
          [driver.assigned_route_id]
        )
      : { rows: [] };

    const scansRes = await query(
      `SELECT h.*, u.display_name AS passenger_name, u.passenger_code
       FROM qr_scan_history h
       LEFT JOIN users u ON u.id = h.passenger_user_id
       ORDER BY h.scanned_at DESC
       LIMIT 25`
    );

    const reportsRes = await query(
      `SELECT * FROM service_reports WHERE driver_id = $1 ORDER BY created_at DESC LIMIT 15`,
      [driver.id]
    );

    res.json({
      driver: {
        ...driver,
        capacityInfo: classifyCapacity(driver.occupancy_count, driver.capacity),
      },
      stops: stopsRes.rows,
      scans: scansRes.rows,
      reports: reportsRes.rows,
    });
  } catch (err) {
    next(err);
  }
});

const statusSchema = z.object({
  serviceStatus: z.enum(['ON_DUTY', 'DELAYED', 'BREAKDOWN', 'OFF_DUTY']),
  occupancyCount: z.number().int().min(0).max(120).optional(),
});

router.post('/status', async (req, res, next) => {
  try {
    const parsed = statusSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid driver status payload', details: parsed.error.flatten() });
    }
    const { driver } = await resolveDriverContext(req);
    if (!driver) {
      return res.status(404).json({ error: 'No driver assignment found' });
    }

    const { serviceStatus, occupancyCount } = parsed.data;
    await query(`UPDATE drivers SET service_status = $1, updated_at = NOW() WHERE id = $2`, [serviceStatus, driver.id]);

    if (driver.assigned_bus_id) {
      const busStatus =
        serviceStatus === 'ON_DUTY' ? 'ON_TIME' : serviceStatus;
      await query(
        `UPDATE buses
         SET service_status = $1,
             occupancy_count = COALESCE($2, occupancy_count),
             updated_at = NOW()
         WHERE id = $3`,
        [busStatus, occupancyCount ?? null, driver.assigned_bus_id]
      );
    }

    res.json({ updated: true, serviceStatus, occupancyCount: occupancyCount ?? driver.occupancy_count });
  } catch (err) {
    next(err);
  }
});

const reportSchema = z.object({
  reportType: z.enum(['DELAY', 'BREAKDOWN', 'ROUTE_CHANGE', 'OTHER']),
  severity: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).default('MEDIUM'),
  delayMinutes: z.number().int().min(0).max(240).default(0),
  description: z.string().min(4).max(500),
});

router.post('/report', async (req, res, next) => {
  try {
    const parsed = reportSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid report payload', details: parsed.error.flatten() });
    }
    const { driver } = await resolveDriverContext(req);
    if (!driver) {
      return res.status(404).json({ error: 'No driver assignment found' });
    }

    const { reportType, severity, delayMinutes, description } = parsed.data;
    const reportRes = await query(
      `INSERT INTO service_reports (driver_id, bus_id, route_id, report_type, severity, delay_minutes, description)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [driver.id, driver.assigned_bus_id, driver.assigned_route_id, reportType, severity, delayMinutes, description]
    );

    // Update driver & bus status accordingly
    if (reportType === 'DELAY' || reportType === 'BREAKDOWN') {
      await query(`UPDATE drivers SET service_status = $1, updated_at = NOW() WHERE id = $2`, [reportType, driver.id]);
      if (driver.assigned_bus_id) {
        await query(`UPDATE buses SET service_status = $1, updated_at = NOW() WHERE id = $2`, [
          reportType,
          driver.assigned_bus_id,
        ]);
      }
    }

    // Broadcast passenger notification
    const notifType =
      reportType === 'DELAY'
        ? 'BUS_DELAY'
        : reportType === 'ROUTE_CHANGE'
          ? 'ROUTE_CHANGE'
          : 'SERVICE_DISRUPTION';
    const title =
      reportType === 'DELAY'
        ? `Bus Delay Alert: Route ${driver.route_number || ''}`
        : reportType === 'BREAKDOWN'
          ? `Breakdown Alert: ${driver.fleet_number || 'Bus'}`
          : `Service Advisory: Route ${driver.route_number || ''}`;

    await query(
      `INSERT INTO notifications (user_id, title, body, notification_type, route_id)
       VALUES (NULL, $1, $2, $3, $4)`,
      [title.trim(), description, notifType, driver.assigned_route_id]
    );

    res.status(201).json({ report: reportRes.rows[0] });
  } catch (err) {
    next(err);
  }
});

export default router;

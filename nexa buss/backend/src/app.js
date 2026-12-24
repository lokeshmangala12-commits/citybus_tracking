import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { config } from './config/env.js';
import { checkDatabaseHealth } from './config/db.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import authRoutes from './routes/auth.js';
import busRoutes from './routes/buses.js';
import routeRoutes from './routes/routes.js';
import nearbyRoutes from './routes/nearby.js';
import gpsRoutes from './routes/gps.js';
import favouriteRoutes from './routes/favourites.js';
import notificationRoutes from './routes/notifications.js';
import adminRoutes from './routes/admin.js';
import stopRoutes from './routes/stops.js';
import journeyRoutes from './routes/journey.js';
import passRoutes from './routes/passes.js';
import ticketRoutes from './routes/tickets.js';
import qrRoutes from './routes/qr.js';
import driverRoutes from './routes/driver.js';
import profileRoutes from './routes/profile.js';
import walletRoutes from './routes/wallet.js';
import metroRoutes from './routes/metro.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function createApp({ transitProvider = null } = {}) {
  const app = express();

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", 'https://unpkg.com', 'https://cdn.jsdelivr.net'],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://unpkg.com'],
          imgSrc: ["'self'", 'data:', 'blob:', 'https://*.tile.openstreetmap.org'],
          connectSrc: ["'self'", 'ws:', 'wss:', 'http:', 'https:', 'https://router.project-osrm.org'],
        },
      },
    })
  );
  app.use(
    cors({
      origin: config.corsOrigin.includes('*') ? true : config.corsOrigin,
      credentials: true,
    })
  );
  app.use(express.json({ limit: '256kb' }));

  const limiter = rateLimit({
    windowMs: config.security.rateLimitWindowMs,
    max: config.security.rateLimitMax,
    standardHeaders: true,
    legacyHeaders: false,
  });
  app.use('/api/', limiter);

  if (transitProvider) {
    app.set('transitProvider', transitProvider);
  }

  app.get('/health', async (_req, res) => {
    const db = await checkDatabaseHealth();
    res.json({
      service: 'nexabus-backend',
      status: 'ok',
      transitMode: transitProvider?.mode || config.transit.mode,
      database: db,
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/buses', busRoutes);
  app.use('/api/v1/routes', routeRoutes);
  app.use('/api/v1/nearby', nearbyRoutes);
  app.use('/api/v1/gps', gpsRoutes);
  app.use('/api/v1', gpsRoutes); // exposes /api/v1/live/buses
  app.use('/api/v1/favourites', favouriteRoutes);
  app.use('/api/v1/notifications', notificationRoutes);
  app.use('/api/v1/stops', stopRoutes);
  app.use('/api/v1/journey', journeyRoutes);
  app.use('/api/v1/passes', passRoutes);
  app.use('/api/v1/tickets', ticketRoutes);
  app.use('/api/v1/qr', qrRoutes);
  app.use('/api/v1/driver', driverRoutes);
  app.use('/api/v1/profile', profileRoutes);
  app.use('/api/v1/wallet', walletRoutes);
  app.use('/api/v1/metro', metroRoutes);
  app.use('/api/v1/admin', adminRoutes);

  // Serve NexaBus Web Portal & Admin Console when present
  const webDir = path.resolve(__dirname, '../../../web');
  const adminDir = path.resolve(__dirname, '../../../admin');
  if (fs.existsSync(adminDir)) {
    app.use('/admin', express.static(adminDir));
  }
  if (fs.existsSync(webDir)) {
    app.use('/', express.static(webDir));
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

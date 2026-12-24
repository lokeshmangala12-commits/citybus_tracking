import dotenv from 'dotenv';

dotenv.config();

export const config = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 8080),
  wsPath: process.env.WS_PATH || '/ws/live',
  corsOrigin: (process.env.CORS_ORIGIN || '*').split(',').map((s) => s.trim()),

  db: {
    connectionString: process.env.DATABASE_URL,
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 5432),
    database: process.env.DB_NAME || 'nexabus',
    user: process.env.DB_USER || 'nexabus_user',
    password: process.env.DB_PASSWORD || '',
    ssl: process.env.DB_SSL === 'true',
  },

  security: {
    jwtSecret: process.env.JWT_SECRET || '',
    adminApiKey: process.env.ADMIN_API_KEY || '',
    gpsHmacSecret: process.env.GPS_INGESTION_HMAC_SECRET || '',
    qrHmacSecret: process.env.QR_HMAC_SECRET || 'nexabus-dev-qr-hmac-secret-change-in-prod',
    rateLimitWindowMs: Number(process.env.RATE_LIMIT_WINDOW_MS || 60000),
    rateLimitMax: Number(process.env.RATE_LIMIT_MAX_REQUESTS || 120),
  },

  firebase: {
    projectId: process.env.FIREBASE_PROJECT_ID || '',
    clientEmail: process.env.FIREBASE_CLIENT_EMAIL || '',
    privateKey: (process.env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n'),
  },

  googleMaps: {
    apiKey: process.env.GOOGLE_MAPS_API_KEY || '',
    directionsApiKey: process.env.GOOGLE_MAPS_DIRECTIONS_API_KEY || '',
    placesApiKey: process.env.GOOGLE_MAPS_PLACES_API_KEY || '',
  },

  transit: {
    mode: process.env.TRANSIT_DATA_MODE || 'DEMO', // DEMO | GTFS_RT | BMTC_OFFICIAL
    bmtcApiBaseUrl: process.env.BMTC_API_BASE_URL || '',
    bmtcApiKey: process.env.BMTC_API_KEY || '',
    gtfsStaticUrl: process.env.GTFS_STATIC_URL || '',
    gtfsRtVehicleUrl: process.env.GTFS_RT_VEHICLE_POSITIONS_URL || '',
    gtfsRtTripUrl: process.env.GTFS_RT_TRIP_UPDATES_URL || '',
  },

  gps: {
    liveThresholdSeconds: Number(process.env.GPS_LIVE_THRESHOLD_SECONDS || 30),
    delayedThresholdSeconds: Number(process.env.GPS_DELAYED_THRESHOLD_SECONDS || 120),
    staleRejectSeconds: Number(process.env.GPS_STALE_REJECT_SECONDS || 300),
  },
};

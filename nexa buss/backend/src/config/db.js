import pg from 'pg';
import { config } from './env.js';

const { Pool } = pg;

const poolConfig = config.db.connectionString
  ? {
      connectionString: config.db.connectionString,
      ssl: config.db.ssl ? { rejectUnauthorized: false } : false,
    }
  : {
      host: config.db.host,
      port: config.db.port,
      database: config.db.database,
      user: config.db.user,
      password: config.db.password,
      ssl: config.db.ssl ? { rejectUnauthorized: false } : false,
    };

export const pool = new Pool({
  ...poolConfig,
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

export async function query(text, params = []) {
  return pool.query(text, params);
}

export async function checkDatabaseHealth() {
  try {
    const res = await pool.query('SELECT PostGIS_Version() AS postgis_version');
    return { ok: true, postgis: res.rows[0]?.postgis_version || 'unknown' };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

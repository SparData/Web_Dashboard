import pg from 'pg';
import dotenv from 'dotenv';

import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
if (!process.env.RENDER) {
  dotenv.config({ path: path.join(__dirname, '.env') });
}

const { Pool } = pg;

// Set pg type parser for DATE (OID 1082) to return raw string instead of local Date object
pg.types.setTypeParser(1082, (val) => val);

const isLocalHost = !process.env.DB_HOST || process.env.DB_HOST === 'localhost' || process.env.DB_HOST === '127.0.0.1';
const useSsl = process.env.DB_SSL === 'true' || (Boolean(process.env.DATABASE_URL) && process.env.DB_SSL !== 'false') || (!isLocalHost && process.env.DB_SSL !== 'false');

const poolConfig = process.env.DATABASE_URL
  ? {
      connectionString: process.env.DATABASE_URL,
    }
  : {
      user: process.env.DB_USER,
      host: process.env.DB_HOST,
      database: process.env.DB_DATABASE,
      password: String(process.env.DB_PASSWORD || ''),
      port: parseInt(process.env.DB_PORT || '5432', 10),
    };

const pool = new Pool({
  ...poolConfig,
  ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
  max: 3, // Keep pool small so cloud free-tier PostgreSQL (256MB RAM) never OOMs under concurrent scans
  idleTimeoutMillis: 30000, // Close idle clients after 30s
  connectionTimeoutMillis: 10000, // Return an error after 10s if connection cannot be established
});

export function formatDbError(err) {
  if (!err) return null;
  if (err.message) return err.message;
  if (Array.isArray(err.errors) && err.errors.length) {
    return err.errors.map(e => e.message || e.code || String(e)).join('; ');
  }
  return err.code || err.name || 'Unknown database connection error';
}

export const dbHealth = {
  connected: false,
  lastError: null,
  lastCheckedAt: null,
};

// Test connection on startup
pool.query('SELECT NOW()', (err, res) => {
  dbHealth.lastCheckedAt = new Date().toISOString();
  if (err) {
    dbHealth.connected = false;
    dbHealth.lastError = formatDbError(err);
    console.error('❌ Error connecting to the database:', err.stack);
  } else {
    dbHealth.connected = true;
    dbHealth.lastError = null;
    console.log(`✅ Successfully connected to database: ${process.env.DB_DATABASE || 'PostgreSQL (DATABASE_URL)'} at ${res.rows[0].now}`);
  }
});

export default pool;

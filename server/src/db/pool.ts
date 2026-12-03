import pg from 'pg';
import { logger } from '../lib/logger.js';

export function createPool(databaseUrl: string): pg.Pool {
  const local = /localhost|127\.0\.0\.1/.test(databaseUrl);
  const pool = new pg.Pool({
    connectionString: databaseUrl,
    // Neon et Supabase exigent TLS ; en local on s'en passe.
    ssl: local || /sslmode=disable/.test(databaseUrl) ? undefined : { rejectUnauthorized: false },
    max: 5,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });
  pool.on('error', (err) => logger.error({ err: err.message }, 'Erreur du pool PostgreSQL'));
  return pool;
}

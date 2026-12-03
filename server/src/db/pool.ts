import pg from 'pg';
import { logger } from '../lib/logger.js';

export function createPool(databaseUrl: string, max = 5): pg.Pool {
  const local = /localhost|127\.0\.0\.1/.test(databaseUrl);
  // Neon : certificat public, vérifié. Autres hébergeurs (Supabase…) : TLS sans vérification du certificat.
  const neon = /\.neon\.tech/.test(databaseUrl);
  const pool = new pg.Pool({
    connectionString: databaseUrl,
    ssl: local || /sslmode=disable/.test(databaseUrl) ? undefined : { rejectUnauthorized: neon },
    max,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });
  pool.on('error', (err) => logger.error({ err: err.message }, 'Erreur du pool PostgreSQL'));
  return pool;
}

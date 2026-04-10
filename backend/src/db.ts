import pg from 'pg';
import { runPgMigrations } from './pgMigrations.js';

const { Pool } = pg;

export type PgPool = pg.Pool;

export async function openDatabase(): Promise<PgPool> {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    throw new Error(
      'DATABASE_URL manquant. Exemple : postgresql://user:motdepasse@localhost:5432/stagestock'
    );
  }
  const pool = new Pool({ connectionString: url, max: 20, idleTimeoutMillis: 30_000 });
  const c = await pool.connect();
  try {
    await runPgMigrations(c);
  } finally {
    c.release();
  }
  return pool;
}

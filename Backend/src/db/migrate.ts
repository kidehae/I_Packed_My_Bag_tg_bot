import fs from 'fs';
import path from 'path';
import type { Pool } from 'pg';
import { loadEnv } from '../config/env';
import { logger } from '../config/logger';
import { createPool, withTransaction } from './pool';

export async function runMigrations(pool: Pool): Promise<string[]> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename VARCHAR(255) PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  const migrationsDir = path.join(__dirname, 'migrations');
  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const appliedRes = await pool.query<{ filename: string }>(
    'SELECT filename FROM schema_migrations ORDER BY filename ASC'
  );
  const applied = new Set(appliedRes.rows.map((r) => r.filename));
  const newlyApplied: string[] = [];

  for (const filename of files) {
    if (applied.has(filename)) continue;
    const sql = fs.readFileSync(path.join(migrationsDir, filename), 'utf8');
    await withTransaction(pool, async (client) => {
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [filename]);
    });
    newlyApplied.push(filename);
    logger.info('Applied database migration', { filename });
  }

  return newlyApplied;
}

if (require.main === module) {
  const env = loadEnv();
  const pool = createPool(env.DATABASE_URL);
  runMigrations(pool)
    .then((applied) => {
      logger.info('Migration run completed', { appliedCount: applied.length, applied });
    })
    .catch((err) => {
      logger.error('Migration run failed', { error: err });
      process.exitCode = 1;
    })
    .finally(async () => {
      await pool.end();
    });
}

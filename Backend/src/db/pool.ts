import { Pool, type PoolClient, type QueryResultRow } from 'pg';
import { logger } from '../config/logger';

export interface DbQueryable {
  query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    params?: unknown[]
  ): Promise<{ rows: T[]; rowCount: number | null }>;
}

function shouldUseSsl(connectionString: string): boolean {
  try {
    const parsed = new URL(connectionString);
    const sslMode = parsed.searchParams.get('sslmode')?.toLowerCase();
    if (sslMode === 'disable') return false;
    if (sslMode === 'require' || sslMode === 'verify-full' || sslMode === 'verify-ca') {
      return true;
    }
    const host = parsed.hostname.toLowerCase();
    return host !== 'localhost' && host !== '127.0.0.1' && host !== '::1';
  } catch {
    return true;
  }
}

function normalizeConnectionString(connectionString: string): string {
  // Strip channel_binding param if present, as node-postgres (pg) can fail on SCRAM channel binding
  try {
    const parsed = new URL(connectionString);
    parsed.searchParams.delete('channel_binding');
    return parsed.toString();
  } catch {
    return connectionString;
  }
}

export function createPool(databaseUrl: string): Pool {
  const useSsl = shouldUseSsl(databaseUrl);
  const connectionString = normalizeConnectionString(databaseUrl);

  const pool = new Pool({
    connectionString,
    ssl: useSsl ? { rejectUnauthorized: true } : undefined,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 15_000,
  });

  pool.on('error', (err) => {
    logger.error('Unexpected idle PostgreSQL client error', { error: err });
  });

  return pool;
}

export async function withTransaction<T>(
  pool: Pool,
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackErr) {
      logger.error('Failed to rollback PostgreSQL transaction', { error: rollbackErr });
    }
    throw err;
  } finally {
    client.release();
  }
}

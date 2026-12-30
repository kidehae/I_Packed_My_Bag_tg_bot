import type { DbQueryable } from '../pool';

/**
 * Attempts to claim a Telegram update_id for processing.
 * Returns true if newly claimed (should process), false if already processed (duplicate).
 */
export async function claimUpdateId(db: DbQueryable, updateId: number): Promise<boolean> {
  const result = await db.query(
    `INSERT INTO processed_updates (update_id)
     VALUES ($1)
     ON CONFLICT (update_id) DO NOTHING`,
    [updateId]
  );
  return (result.rowCount ?? 0) > 0;
}

export async function releaseUpdateId(db: DbQueryable, updateId: number): Promise<void> {
  await db.query('DELETE FROM processed_updates WHERE update_id = $1', [updateId]);
}

export async function pruneOldUpdates(db: DbQueryable, olderThanDays = 7): Promise<number> {
  const result = await db.query(
    `DELETE FROM processed_updates
     WHERE processed_at < NOW() - make_interval(days => $1)`,
    [olderThanDays]
  );
  return result.rowCount ?? 0;
}

import type { DbQueryable } from '../pool';
import type { UserRow } from '../types';

export interface UpsertUserInput {
  telegramId: string | number;
  username?: string | null;
  firstName: string;
}

export async function upsertUser(db: DbQueryable, input: UpsertUserInput): Promise<UserRow> {
  const result = await db.query<UserRow>(
    `INSERT INTO users (telegram_id, username, first_name, updated_at)
     VALUES ($1, $2, $3, NOW())
     ON CONFLICT (telegram_id) DO UPDATE
       SET username = EXCLUDED.username,
           first_name = EXCLUDED.first_name,
           updated_at = NOW()
     RETURNING *`,
    [String(input.telegramId), input.username ?? null, input.firstName]
  );
  const row = result.rows[0];
  if (!row) {
    throw new Error('Failed to upsert user');
  }
  return row;
}

export async function findUserById(db: DbQueryable, id: string): Promise<UserRow | null> {
  const result = await db.query<UserRow>('SELECT * FROM users WHERE id = $1', [id]);
  return result.rows[0] ?? null;
}

export async function findUserByTelegramId(
  db: DbQueryable,
  telegramId: string | number
): Promise<UserRow | null> {
  const result = await db.query<UserRow>('SELECT * FROM users WHERE telegram_id = $1', [
    String(telegramId),
  ]);
  return result.rows[0] ?? null;
}

import type { DbQueryable } from '../pool';
import type { GameRow } from '../types';

export interface CreateGameInput {
  chatId: string | number;
  chatTitle?: string | null;
  hostId: string;
  turnDurationSeconds: number;
  minPlayers: number;
  maxPlayers: number;
  inviteToken: string;
  inviteExpiresAt: Date;
}

export async function createGame(db: DbQueryable, input: CreateGameInput): Promise<GameRow> {
  const result = await db.query<GameRow>(
    `INSERT INTO games (
       chat_id, chat_title, host_id, status, word_sequence,
       turn_duration_seconds, min_players, max_players,
       invite_token, invite_expires_at
     )
     VALUES ($1, $2, $3, 'waiting', '[]'::jsonb, $4, $5, $6, $7, $8)
     RETURNING *`,
    [
      String(input.chatId),
      input.chatTitle ?? null,
      input.hostId,
      input.turnDurationSeconds,
      input.minPlayers,
      input.maxPlayers,
      input.inviteToken,
      input.inviteExpiresAt,
    ]
  );
  const row = result.rows[0];
  if (!row) {
    throw new Error('Failed to create game');
  }
  return row;
}

export async function findGameById(db: DbQueryable, gameId: string): Promise<GameRow | null> {
  const result = await db.query<GameRow>('SELECT * FROM games WHERE id = $1', [gameId]);
  return result.rows[0] ?? null;
}

export async function findGameByIdForUpdate(
  db: DbQueryable,
  gameId: string
): Promise<GameRow | null> {
  const result = await db.query<GameRow>('SELECT * FROM games WHERE id = $1 FOR UPDATE', [gameId]);
  return result.rows[0] ?? null;
}

export async function findActiveGameByChatId(
  db: DbQueryable,
  chatId: string | number
): Promise<GameRow | null> {
  const result = await db.query<GameRow>(
    `SELECT * FROM games
     WHERE chat_id = $1 AND status IN ('waiting', 'playing')
     LIMIT 1`,
    [String(chatId)]
  );
  return result.rows[0] ?? null;
}

export async function findActiveGameByChatIdForUpdate(
  db: DbQueryable,
  chatId: string | number
): Promise<GameRow | null> {
  const result = await db.query<GameRow>(
    `SELECT * FROM games
     WHERE chat_id = $1 AND status IN ('waiting', 'playing')
     LIMIT 1
     FOR UPDATE`,
    [String(chatId)]
  );
  return result.rows[0] ?? null;
}

export async function findGameByInviteToken(
  db: DbQueryable,
  token: string
): Promise<GameRow | null> {
  const result = await db.query<GameRow>('SELECT * FROM games WHERE invite_token = $1', [token]);
  return result.rows[0] ?? null;
}

export async function findGameByInviteTokenForUpdate(
  db: DbQueryable,
  token: string
): Promise<GameRow | null> {
  const result = await db.query<GameRow>('SELECT * FROM games WHERE invite_token = $1 FOR UPDATE', [
    token,
  ]);
  return result.rows[0] ?? null;
}

export async function findExpiredPlayingGames(
  db: DbQueryable,
  limit = 25
): Promise<GameRow[]> {
  const result = await db.query<GameRow>(
    `SELECT * FROM games
     WHERE status = 'playing'
       AND turn_deadline IS NOT NULL
       AND turn_deadline <= NOW()
     ORDER BY turn_deadline ASC
     LIMIT $1`,
    [limit]
  );
  return result.rows;
}

export async function findPlayingGamesCount(db: DbQueryable): Promise<number> {
  const result = await db.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM games WHERE status = 'playing'`
  );
  return Number(result.rows[0]?.count ?? 0);
}

export async function listRecentGames(
  db: DbQueryable,
  limit = 20
): Promise<GameRow[]> {
  const safeLimit = Math.max(1, Math.min(limit, 50));
  const result = await db.query<GameRow>(
    `SELECT * FROM games
     WHERE status IN ('waiting', 'playing', 'finished')
     ORDER BY
       CASE status
         WHEN 'playing' THEN 0
         WHEN 'waiting' THEN 1
         ELSE 2
       END ASC,
       created_at DESC
     LIMIT $1`,
    [safeLimit]
  );
  return result.rows;
}

export async function findGameByIdOrPrefix(
  db: DbQueryable,
  idOrPrefix: string
): Promise<GameRow | null> {
  const clean = idOrPrefix.trim().toLowerCase();
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(clean)) {
    return findGameById(db, clean);
  }
  if (/^[0-9a-f]{6,12}$/.test(clean)) {
    const result = await db.query<GameRow>(
      `SELECT * FROM games WHERE id::text LIKE $1 ORDER BY created_at DESC LIMIT 1`,
      [`${clean}%`]
    );
    return result.rows[0] ?? null;
  }
  return null;
}

export async function startGameState(
  db: DbQueryable,
  gameId: string,
  firstTurnOrder: number,
  turnDurationSeconds: number
): Promise<GameRow> {
  const result = await db.query<GameRow>(
    `UPDATE games
     SET status = 'playing',
         current_turn = $2,
         word_sequence = '[]'::jsonb,
         turn_deadline = NOW() + make_interval(secs => $3),
         turn_version = turn_version + 1,
         invite_revoked_at = COALESCE(invite_revoked_at, NOW()),
         started_at = NOW()
     WHERE id = $1
     RETURNING *`,
    [gameId, firstTurnOrder, turnDurationSeconds]
  );
  const row = result.rows[0];
  if (!row) {
    throw new Error('Failed to start game');
  }
  return row;
}

export async function advanceTurnState(
  db: DbQueryable,
  params: {
    gameId: string;
    nextTurnOrder: number;
    wordSequence: string[];
    turnDurationSeconds: number;
  }
): Promise<GameRow> {
  const result = await db.query<GameRow>(
    `UPDATE games
     SET current_turn = $2,
         word_sequence = $3::jsonb,
         turn_deadline = NOW() + make_interval(secs => $4),
         turn_version = turn_version + 1
     WHERE id = $1
     RETURNING *`,
    [
      params.gameId,
      params.nextTurnOrder,
      JSON.stringify(params.wordSequence),
      params.turnDurationSeconds,
    ]
  );
  const row = result.rows[0];
  if (!row) {
    throw new Error('Failed to advance turn');
  }
  return row;
}

export async function finishGameState(
  db: DbQueryable,
  gameId: string
): Promise<GameRow> {
  const result = await db.query<GameRow>(
    `UPDATE games
     SET status = 'finished',
         current_turn = NULL,
         turn_deadline = NULL,
         turn_version = turn_version + 1,
         invite_revoked_at = COALESCE(invite_revoked_at, NOW()),
         finished_at = NOW()
     WHERE id = $1
     RETURNING *`,
    [gameId]
  );
  const row = result.rows[0];
  if (!row) {
    throw new Error('Failed to finish game');
  }
  return row;
}

export async function cancelGameState(
  db: DbQueryable,
  gameId: string
): Promise<GameRow> {
  const result = await db.query<GameRow>(
    `UPDATE games
     SET status = 'cancelled',
         current_turn = NULL,
         turn_deadline = NULL,
         invite_revoked_at = COALESCE(invite_revoked_at, NOW()),
         finished_at = NOW()
     WHERE id = $1
     RETURNING *`,
    [gameId]
  );
  const row = result.rows[0];
  if (!row) {
    throw new Error('Failed to cancel game');
  }
  return row;
}

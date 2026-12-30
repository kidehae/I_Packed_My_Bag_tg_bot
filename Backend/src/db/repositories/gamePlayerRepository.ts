import type { DbQueryable } from '../pool';
import type { EliminationReason, GamePlayerRow, GamePlayerWithUserRow, JoinedVia } from '../types';

export async function addPlayerToGame(
  db: DbQueryable,
  params: { gameId: string; userId: string; joinedVia: JoinedVia }
): Promise<GamePlayerRow> {
  const result = await db.query<GamePlayerRow>(
    `INSERT INTO game_players (game_id, user_id, status, joined_via)
     VALUES ($1, $2, 'active', $3)
     RETURNING *`,
    [params.gameId, params.userId, params.joinedVia]
  );
  const row = result.rows[0];
  if (!row) {
    throw new Error('Failed to add player to game');
  }
  return row;
}

export async function findPlayerInGame(
  db: DbQueryable,
  gameId: string,
  userId: string
): Promise<GamePlayerRow | null> {
  const result = await db.query<GamePlayerRow>(
    `SELECT * FROM game_players WHERE game_id = $1 AND user_id = $2`,
    [gameId, userId]
  );
  return result.rows[0] ?? null;
}

export async function removePlayerFromGame(
  db: DbQueryable,
  gameId: string,
  userId: string
): Promise<boolean> {
  const result = await db.query(
    `DELETE FROM game_players WHERE game_id = $1 AND user_id = $2`,
    [gameId, userId]
  );
  return (result.rowCount ?? 0) > 0;
}

export async function listPlayersWithUsers(
  db: DbQueryable,
  gameId: string
): Promise<GamePlayerWithUserRow[]> {
  const result = await db.query<GamePlayerWithUserRow>(
    `SELECT gp.*, u.telegram_id, u.username, u.first_name
     FROM game_players gp
     INNER JOIN users u ON u.id = gp.user_id
     WHERE gp.game_id = $1
     ORDER BY COALESCE(gp.turn_order, 2147483647) ASC, gp.joined_at ASC`,
    [gameId]
  );
  return result.rows;
}

export async function countPlayersInGame(db: DbQueryable, gameId: string): Promise<number> {
  const result = await db.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM game_players WHERE game_id = $1`,
    [gameId]
  );
  return Number(result.rows[0]?.count ?? 0);
}

export async function assignTurnOrders(
  db: DbQueryable,
  orderedAssignments: Array<{ playerId: string; turnOrder: number }>
): Promise<void> {
  for (const assignment of orderedAssignments) {
    await db.query(`UPDATE game_players SET turn_order = $2 WHERE id = $1`, [
      assignment.playerId,
      assignment.turnOrder,
    ]);
  }
}

export async function markPlayerEliminated(
  db: DbQueryable,
  playerId: string,
  reason: EliminationReason
): Promise<void> {
  await db.query(
    `UPDATE game_players
     SET status = 'eliminated',
         eliminated_reason = $2,
         eliminated_at = NOW()
     WHERE id = $1`,
    [playerId, reason]
  );
}

export async function markPlayerWinner(db: DbQueryable, playerId: string): Promise<void> {
  await db.query(
    `UPDATE game_players
     SET status = 'winner'
     WHERE id = $1`,
    [playerId]
  );
}

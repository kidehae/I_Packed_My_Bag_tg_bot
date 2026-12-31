import type { DbQueryable } from '../pool';
import type { GameResultRow, LeaderboardEntryRow } from '../types';

export interface RecordGameResultInput {
  gameId: string;
  chatId: string | number;
  winnerId: string | null;
  totalPlayers: number;
  finalWordCount: number;
}

export async function recordGameResult(
  db: DbQueryable,
  input: RecordGameResultInput
): Promise<GameResultRow> {
  const result = await db.query<GameResultRow>(
    `INSERT INTO game_results (game_id, chat_id, winner_id, total_players, final_word_count)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (game_id) DO NOTHING
     RETURNING *`,
    [
      input.gameId,
      String(input.chatId),
      input.winnerId,
      input.totalPlayers,
      input.finalWordCount,
    ]
  );
  if (result.rows[0]) {
    return result.rows[0];
  }
  const existing = await db.query<GameResultRow>(
    'SELECT * FROM game_results WHERE game_id = $1',
    [input.gameId]
  );
  const row = existing.rows[0];
  if (!row) {
    throw new Error('Failed to record game result');
  }
  return row;
}

export async function getLeaderboard(
  db: DbQueryable,
  options: { chatId?: string | number | null; limit?: number }
): Promise<LeaderboardEntryRow[]> {
  const limit = Math.max(1, Math.min(options.limit ?? 10, 50));
  const isScoped = options.chatId !== undefined && options.chatId !== null;

  const query = isScoped
    ? `SELECT
         u.id AS user_id,
         u.telegram_id,
         u.username,
         u.first_name,
         COUNT(*) FILTER (WHERE gr.winner_id = u.id)::text AS wins,
         COUNT(DISTINCT gr.game_id)::text AS games_played,
         COALESCE(MAX(gr.final_word_count), 0)::text AS best_chain,
         COALESCE(AVG(gr.final_word_count), 0)::numeric(10,1)::text AS avg_words
       FROM game_players gp
       INNER JOIN game_results gr ON gr.game_id = gp.game_id
       INNER JOIN users u ON u.id = gp.user_id
       WHERE gr.chat_id = $1
       GROUP BY u.id, u.telegram_id, u.username, u.first_name
       ORDER BY COUNT(*) FILTER (WHERE gr.winner_id = u.id) DESC,
                COUNT(DISTINCT gr.game_id) DESC,
                u.first_name ASC
       LIMIT $2`
    : `SELECT
         u.id AS user_id,
         u.telegram_id,
         u.username,
         u.first_name,
         COUNT(*) FILTER (WHERE gr.winner_id = u.id)::text AS wins,
         COUNT(DISTINCT gr.game_id)::text AS games_played,
         COALESCE(MAX(gr.final_word_count), 0)::text AS best_chain,
         COALESCE(AVG(gr.final_word_count), 0)::numeric(10,1)::text AS avg_words
       FROM game_players gp
       INNER JOIN game_results gr ON gr.game_id = gp.game_id
       INNER JOIN users u ON u.id = gp.user_id
       GROUP BY u.id, u.telegram_id, u.username, u.first_name
       ORDER BY COUNT(*) FILTER (WHERE gr.winner_id = u.id) DESC,
                COUNT(DISTINCT gr.game_id) DESC,
                u.first_name ASC
       LIMIT $1`;

  const params = isScoped ? [String(options.chatId), limit] : [limit];
  const result = await db.query<LeaderboardEntryRow>(query, params);
  return result.rows;
}

export async function getPlayerStats(
  db: DbQueryable,
  userId: string,
  chatId?: string | number | null
): Promise<{ wins: number; gamesPlayed: number }> {
  const isScoped = chatId !== undefined && chatId !== null;
  const query = isScoped
    ? `SELECT
         COUNT(*) FILTER (WHERE gr.winner_id = $1)::text AS wins,
         COUNT(DISTINCT gr.game_id)::text AS games_played
       FROM game_players gp
       INNER JOIN game_results gr ON gr.game_id = gp.game_id
       WHERE gp.user_id = $1 AND gr.chat_id = $2`
    : `SELECT
         COUNT(*) FILTER (WHERE gr.winner_id = $1)::text AS wins,
         COUNT(DISTINCT gr.game_id)::text AS games_played
       FROM game_players gp
       INNER JOIN game_results gr ON gr.game_id = gp.game_id
       WHERE gp.user_id = $1`;

  const params = isScoped ? [userId, String(chatId)] : [userId];
  const result = await db.query<{ wins: string; games_played: string }>(query, params);
  const row = result.rows[0];
  return {
    wins: Number(row?.wins ?? 0),
    gamesPlayed: Number(row?.games_played ?? 0),
  };
}

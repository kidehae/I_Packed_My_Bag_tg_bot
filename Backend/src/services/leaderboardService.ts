import type { Pool } from 'pg';
import { getLeaderboard, getPlayerStats } from '../db/repositories/gameResultRepository';

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  telegramId: string;
  username: string | null;
  firstName: string;
  wins: number;
  gamesPlayed: number;
  bestChain: number;
  avgWords: number;
}

export class LeaderboardService {
  constructor(private readonly pool: Pool) {}

  async getRankings(options: {
    chatId?: string | number | null;
    limit?: number;
  }): Promise<LeaderboardEntry[]> {
    const rows = await getLeaderboard(this.pool, options);
    return rows.map((row, idx) => ({
      rank: idx + 1,
      userId: row.user_id,
      telegramId: row.telegram_id,
      username: row.username,
      firstName: row.first_name,
      wins: Number(row.wins),
      gamesPlayed: Number(row.games_played),
      bestChain: Number(row.best_chain),
      avgWords: Number(row.avg_words),
    }));
  }

  async getStatsForUser(
    userId: string,
    chatId?: string | number | null
  ): Promise<{ wins: number; gamesPlayed: number }> {
    return getPlayerStats(this.pool, userId, chatId);
  }
}

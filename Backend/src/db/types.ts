export type GameStatus = 'waiting' | 'playing' | 'finished' | 'cancelled';
export type PlayerStatus = 'active' | 'eliminated' | 'winner';
export type EliminationReason = 'wrong_answer' | 'timeout';
export type JoinedVia = 'group' | 'invite';

export interface UserRow {
  id: string;
  telegram_id: string; // BIGINT returned as string by pg
  username: string | null;
  first_name: string;
  created_at: Date;
  updated_at: Date;
}

export interface GameRow {
  id: string;
  chat_id: string; // BIGINT returned as string by pg
  chat_title: string | null;
  host_id: string;
  status: GameStatus;
  current_turn: number | null;
  word_sequence: string[];
  turn_deadline: Date | null;
  turn_duration_seconds: number;
  min_players: number;
  max_players: number;
  turn_version: number;
  invite_token: string | null;
  invite_expires_at: Date | null;
  invite_revoked_at: Date | null;
  created_at: Date;
  started_at: Date | null;
  finished_at: Date | null;
}

export interface GamePlayerRow {
  id: string;
  game_id: string;
  user_id: string;
  turn_order: number | null;
  status: PlayerStatus;
  eliminated_reason: EliminationReason | null;
  eliminated_at: Date | null;
  joined_via: JoinedVia;
  joined_at: Date;
}

export interface GamePlayerWithUserRow extends GamePlayerRow {
  telegram_id: string;
  username: string | null;
  first_name: string;
}

export interface GameResultRow {
  id: string;
  game_id: string;
  chat_id: string;
  winner_id: string | null;
  total_players: number;
  final_word_count: number;
  completed_at: Date;
}

export interface LeaderboardEntryRow {
  user_id: string;
  telegram_id: string;
  username: string | null;
  first_name: string;
  wins: string;
  games_played: string;
  best_chain: string;
  avg_words: string;
}

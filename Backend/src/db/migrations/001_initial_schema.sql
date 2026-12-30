-- Initial schema for I Packed My Bag Telegram Multiplayer Bot Game
-- Compatible with PostgreSQL 15+ (Neon)

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  telegram_id BIGINT NOT NULL UNIQUE,
  username VARCHAR(255),
  first_name VARCHAR(255) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS games (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chat_id BIGINT NOT NULL,
  chat_title VARCHAR(255),
  host_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  status VARCHAR(20) NOT NULL DEFAULT 'waiting'
    CHECK (status IN ('waiting', 'playing', 'finished', 'cancelled')),
  current_turn INTEGER,
  word_sequence JSONB NOT NULL DEFAULT '[]'::jsonb,
  turn_deadline TIMESTAMPTZ,
  turn_duration_seconds INTEGER NOT NULL DEFAULT 15
    CHECK (turn_duration_seconds BETWEEN 5 AND 120),
  min_players INTEGER NOT NULL DEFAULT 2
    CHECK (min_players >= 2),
  max_players INTEGER NOT NULL DEFAULT 10
    CHECK (max_players >= min_players),
  turn_version INTEGER NOT NULL DEFAULT 0,
  invite_token VARCHAR(64) UNIQUE,
  invite_expires_at TIMESTAMPTZ,
  invite_revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  started_at TIMESTAMPTZ,
  finished_at TIMESTAMPTZ
);

-- Enforce at most one waiting or playing game per Telegram group (FR-11)
CREATE UNIQUE INDEX IF NOT EXISTS idx_games_active_chat
  ON games (chat_id)
  WHERE status IN ('waiting', 'playing');

-- Fast lookup for timeout sweeper (FR-07, NFR-02)
CREATE INDEX IF NOT EXISTS idx_games_playing_deadline
  ON games (turn_deadline)
  WHERE status = 'playing' AND turn_deadline IS NOT NULL;

CREATE TABLE IF NOT EXISTS game_players (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id UUID NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  turn_order INTEGER,
  status VARCHAR(20) NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'eliminated', 'winner')),
  eliminated_reason VARCHAR(32)
    CHECK (eliminated_reason IS NULL OR eliminated_reason IN ('wrong_answer', 'timeout')),
  eliminated_at TIMESTAMPTZ,
  joined_via VARCHAR(16) NOT NULL DEFAULT 'group'
    CHECK (joined_via IN ('group', 'invite')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_game_players_game_user UNIQUE (game_id, user_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_game_players_turn_order
  ON game_players (game_id, turn_order)
  WHERE turn_order IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_game_players_game_status
  ON game_players (game_id, status);

CREATE TABLE IF NOT EXISTS game_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id UUID NOT NULL UNIQUE REFERENCES games(id) ON DELETE CASCADE,
  chat_id BIGINT NOT NULL,
  winner_id UUID REFERENCES users(id) ON DELETE SET NULL,
  total_players INTEGER NOT NULL CHECK (total_players >= 0),
  final_word_count INTEGER NOT NULL DEFAULT 0 CHECK (final_word_count >= 0),
  completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_game_results_chat_completed
  ON game_results (chat_id, completed_at DESC);

CREATE INDEX IF NOT EXISTS idx_game_results_winner
  ON game_results (winner_id)
  WHERE winner_id IS NOT NULL;

-- Idempotency table to prevent duplicate Telegram webhook updates (NFR-02)
CREATE TABLE IF NOT EXISTS processed_updates (
  update_id BIGINT PRIMARY KEY,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_processed_updates_processed_at
  ON processed_updates (processed_at);

export type ViewId = 'home' | 'lobby' | 'arena' | 'leaderboard' | 'rules';

export type GameStatus = 'waiting' | 'playing' | 'finished' | 'cancelled';
export type PlayerStatus = 'active' | 'eliminated' | 'winner';
export type EliminationReason = 'wrong_answer' | 'timeout';

export interface PlayerProfile {
  id: string;
  telegramId: string;
  firstName: string;
  username: string | null;
  isBot?: boolean;
  isTelegramUser?: boolean;
}

export interface GamePlayer {
  id: string;
  userId: string;
  telegramId?: string;
  firstName: string;
  username: string | null;
  turnOrder: number | null;
  status: PlayerStatus;
  eliminatedReason: EliminationReason | null;
  joinedVia: 'group' | 'invite' | 'web';
  isBot?: boolean;
  isHost?: boolean;
}

export interface GameSettings {
  turnDurationSeconds: number;
  minPlayers: number;
  maxPlayers: number;
  memoryMode: boolean;
  rejectDuplicateWords: boolean;
  randomizeTurnOrder: boolean;
}

export interface RoundEvent {
  id: string;
  timestamp: number;
  type: 'info' | 'valid' | 'eliminated' | 'winner' | 'no_winner';
  playerName?: string;
  message: string;
  detail?: string;
}

export interface GameSession {
  id: string;
  code: string;
  chatId?: string;
  source?: 'telegram' | 'web' | 'local';
  inviteToken: string;
  inviteLink: string;
  chatTitle: string;
  hostId: string;
  hostTelegramId?: string | null;
  status: GameStatus;
  players: GamePlayer[];
  currentTurnOrder: number | null;
  wordSequence: string[];
  turnDeadline: number | null; // epoch ms
  settings: GameSettings;
  winnerId: string | null;
  events: RoundEvent[];
  createdAt: number;
  finishedAt: number | null;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  telegramId?: string;
  firstName: string;
  username: string | null;
  wins: number;
  gamesPlayed: number;
  bestChain: number;
  avgWords: number;
  scope: 'group' | 'global';
  isYou?: boolean;
}

export type ValidationResult =
  | {
      valid: true;
      submittedWords: string[];
      newWord: string;
      updatedSequence: string[];
    }
  | {
      valid: false;
      reason:
        | 'EMPTY_ANSWER'
        | 'TOO_FEW_WORDS'
        | 'TOO_MANY_WORDS'
        | 'SEQUENCE_MISMATCH'
        | 'DUPLICATE_WORD';
      submittedWords: string[];
      expectedCount: number;
      message: string;
    };

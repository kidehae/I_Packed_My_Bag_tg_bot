import { getTelegramInitData } from '../telegram/webapp';
import type { GameSession, LeaderboardEntry, PlayerProfile } from '../types/game';

const API_BASE_URL =
  (import.meta.env.VITE_API_URL as string | undefined)?.trim().replace(/\/+$/, '') || '';
export const BOT_USERNAME =
  (import.meta.env.VITE_BOT_USERNAME as string | undefined)?.trim().replace(/^@/, '') ||
  'ipackedmybag_bot';

export function getApiBaseUrl(): string {
  return API_BASE_URL;
}

export function isRemoteApiConfigured(): boolean {
  return API_BASE_URL.length > 0;
}

export interface ApiStatusResponse {
  ok: boolean;
  dbConnected: boolean;
  botUsername: string;
  miniAppEnabled: boolean;
  turnDurationSeconds: number;
}

export interface ApiGamePayload {
  id: string;
  code: string;
  chatId: string;
  chatTitle: string;
  source: 'telegram' | 'web';
  hostId: string;
  hostTelegramId: string | null;
  status: 'waiting' | 'playing' | 'finished' | 'cancelled';
  currentTurnOrder: number | null;
  wordSequence: string[];
  turnDeadline: number | null;
  settings: GameSession['settings'];
  inviteToken: string | null;
  inviteLink: string | null;
  winnerId: string | null;
  players: Array<{
    id: string;
    userId: string;
    telegramId: string;
    firstName: string;
    username: string | null;
    turnOrder: number | null;
    status: 'active' | 'eliminated' | 'winner';
    eliminatedReason: 'wrong_answer' | 'timeout' | null;
    joinedVia: 'group' | 'invite' | 'web';
    isHost: boolean;
  }>;
  createdAt: number;
  finishedAt: number | null;
}

export interface ApiLeaderboardRow {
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

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code?: string
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export function toGameSession(api: ApiGamePayload, existingEvents: GameSession['events'] = []): GameSession {
  return {
    id: api.id,
    code: api.code,
    chatId: api.chatId,
    source: api.source,
    inviteToken: api.inviteToken ?? '',
    inviteLink: api.inviteLink ?? '',
    chatTitle: api.chatTitle,
    hostId: api.hostId,
    hostTelegramId: api.hostTelegramId,
    status: api.status,
    players: api.players.map((p) => ({
      ...p,
      isBot: false,
    })),
    currentTurnOrder: api.currentTurnOrder,
    wordSequence: api.wordSequence,
    turnDeadline: api.turnDeadline,
    settings: api.settings,
    winnerId: api.winnerId,
    events: existingEvents,
    createdAt: api.createdAt,
    finishedAt: api.finishedAt,
  };
}

async function apiRequest<T>(
  path: string,
  profile?: PlayerProfile,
  init?: RequestInit
): Promise<T> {
  if (!API_BASE_URL) {
    throw new Error('VITE_API_URL is not configured');
  }

  const headers = new Headers(init?.headers);
  headers.set('Content-Type', 'application/json');

  const initData = getTelegramInitData();
  if (initData) {
    headers.set('X-Telegram-Init-Data', initData);
  } else if (profile) {
    headers.set('X-Web-Player-Id', profile.id);
    headers.set('X-Web-Player-Name', profile.firstName);
    if (profile.username) {
      headers.set('X-Web-Player-Username', profile.username);
    }
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers,
  });

  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    let code: string | undefined;
    try {
      const payload = (await response.json()) as { error?: string; code?: string };
      if (payload.error) message = payload.error;
      code = payload.code;
    } catch {
      // Ignore JSON parse failure
    }
    throw new ApiError(response.status, message, code);
  }

  return (await response.json()) as T;
}

export const backendApi = {
  getStatus: () => apiRequest<ApiStatusResponse>('/api/status'),

  getLeaderboard: async (
    scope: 'group' | 'global',
    currentTelegramId: string,
    chatId?: string
  ): Promise<LeaderboardEntry[]> => {
    const query = new URLSearchParams({ scope });
    if (scope === 'group' && chatId) {
      query.set('chatId', chatId);
    }
    const res = await apiRequest<{
      scope: 'group' | 'global';
      entries: ApiLeaderboardRow[];
    }>(`/api/leaderboard?${query.toString()}`);

    return res.entries.map((entry) => ({
      ...entry,
      scope: res.scope,
      isYou: entry.telegramId === currentTelegramId,
    }));
  },

  listGames: async (limit = 15): Promise<ApiGamePayload[]> => {
    const res = await apiRequest<{ games: ApiGamePayload[] }>(`/api/games?limit=${limit}`);
    return res.games;
  },

  getGame: async (idOrCode: string): Promise<ApiGamePayload> => {
    const res = await apiRequest<{ game: ApiGamePayload }>(
      `/api/games/${encodeURIComponent(idOrCode)}`
    );
    return res.game;
  },

  createGame: async (
    profile: PlayerProfile,
    chatTitle?: string
  ): Promise<{ game: ApiGamePayload; viewerTelegramId: string }> => {
    return apiRequest<{ game: ApiGamePayload; viewerTelegramId: string }>(
      '/api/games',
      profile,
      {
        method: 'POST',
        body: JSON.stringify({ chatTitle }),
      }
    );
  },

  joinByInvite: async (
    profile: PlayerProfile,
    token: string
  ): Promise<{ game: ApiGamePayload; viewerTelegramId: string }> => {
    return apiRequest<{ game: ApiGamePayload; viewerTelegramId: string }>(
      `/api/games/invite/${encodeURIComponent(token)}/join`,
      profile,
      { method: 'POST' }
    );
  },

  joinGame: async (
    profile: PlayerProfile,
    gameId: string
  ): Promise<{ game: ApiGamePayload; viewerTelegramId: string }> => {
    return apiRequest<{ game: ApiGamePayload; viewerTelegramId: string }>(
      `/api/games/${encodeURIComponent(gameId)}/join`,
      profile,
      { method: 'POST' }
    );
  },

  leaveGame: async (profile: PlayerProfile, gameId: string): Promise<ApiGamePayload> => {
    const res = await apiRequest<{ game: ApiGamePayload }>(
      `/api/games/${encodeURIComponent(gameId)}/leave`,
      profile,
      { method: 'POST' }
    );
    return res.game;
  },

  startGame: async (profile: PlayerProfile, gameId: string): Promise<ApiGamePayload> => {
    const res = await apiRequest<{ game: ApiGamePayload }>(
      `/api/games/${encodeURIComponent(gameId)}/start`,
      profile,
      { method: 'POST' }
    );
    return res.game;
  },

  submitTurn: async (
    profile: PlayerProfile,
    gameId: string,
    answer: string
  ): Promise<{ outcome: string; game: ApiGamePayload }> => {
    return apiRequest<{ outcome: string; game: ApiGamePayload }>(
      `/api/games/${encodeURIComponent(gameId)}/turn`,
      profile,
      {
        method: 'POST',
        body: JSON.stringify({ answer }),
      }
    );
  },

  cancelGame: async (profile: PlayerProfile, gameId: string): Promise<ApiGamePayload> => {
    const res = await apiRequest<{ game: ApiGamePayload }>(
      `/api/games/${encodeURIComponent(gameId)}/cancel`,
      profile,
      { method: 'POST' }
    );
    return res.game;
  },
};

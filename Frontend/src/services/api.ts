import { getTelegramInitData } from '../telegram/webapp';
import type { GameSession, LeaderboardEntry } from '../types/game';

const API_BASE_URL = (import.meta.env.VITE_API_URL as string | undefined)?.trim().replace(/\/+$/, '') || '';
export const BOT_USERNAME =
  (import.meta.env.VITE_BOT_USERNAME as string | undefined)?.trim().replace(/^@/, '') ||
  'ipackedmybag_bot';

export function isRemoteApiConfigured(): boolean {
  return API_BASE_URL.length > 0;
}

async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  headers.set('Content-Type', 'application/json');
  const initData = getTelegramInitData();
  if (initData) {
    headers.set('X-Telegram-Init-Data', initData);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers,
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => 'Request failed');
    throw new Error(`API ${response.status}: ${errorText}`);
  }

  return (await response.json()) as T;
}

/**
 * Ready-to-wire REST contract for when Phase 1 backend REST endpoints are exposed.
 */
export const backendApi = {
  fetchLeaderboard: (scope: 'group' | 'global', chatId?: string) =>
    apiRequest<LeaderboardEntry[]>(
      `/api/leaderboard?scope=${scope}${chatId ? `&chatId=${encodeURIComponent(chatId)}` : ''}`
    ),
  fetchGame: (gameId: string) => apiRequest<GameSession>(`/api/games/${encodeURIComponent(gameId)}`),
  joinByInvite: (token: string) =>
    apiRequest<GameSession>(`/api/games/invite/${encodeURIComponent(token)}/join`, {
      method: 'POST',
    }),
  submitTurn: (gameId: string, answer: string) =>
    apiRequest<GameSession>(`/api/games/${encodeURIComponent(gameId)}/turn`, {
      method: 'POST',
      body: JSON.stringify({ answer }),
    }),
};

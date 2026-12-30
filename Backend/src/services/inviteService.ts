import type { Pool } from 'pg';
import { withTransaction } from '../db/pool';
import {
  addPlayerToGame,
  countPlayersInGame,
  findPlayerInGame,
  listPlayersWithUsers,
} from '../db/repositories/gamePlayerRepository';
import { findGameByInviteTokenForUpdate } from '../db/repositories/gameRepository';
import { upsertUser } from '../db/repositories/userRepository';
import { GameError } from './errors';
import type { LobbySnapshot, TelegramUserInput } from './gameService';

export const INVITE_PREFIX = 'join_';

export function buildInviteLink(botUsername: string, inviteToken: string): string {
  const cleanUsername = botUsername.trim().replace(/^@/, '');
  return `https://t.me/${cleanUsername}?start=${INVITE_PREFIX}${inviteToken}`;
}

export function extractInviteToken(startPayload: string | undefined): string | null {
  if (!startPayload) return null;
  const trimmed = startPayload.trim();
  if (!trimmed.startsWith(INVITE_PREFIX)) return null;
  const token = trimmed.slice(INVITE_PREFIX.length).trim();
  if (!token || token.length > 64 || !/^[A-Za-z0-9_-]+$/.test(token)) {
    return null;
  }
  return token;
}

export class InviteService {
  constructor(
    private readonly pool: Pool,
    private readonly botUsername: string
  ) {}

  async joinByInviteToken(params: {
    token: string;
    user: TelegramUserInput;
  }): Promise<{ lobby: LobbySnapshot; joinedUserName: string }> {
    return withTransaction(this.pool, async (client) => {
      const user = await upsertUser(client, params.user);
      const game = await findGameByInviteTokenForUpdate(client, params.token);

      if (!game) {
        throw new GameError('INVALID_INVITE', 'This invitation link is invalid or does not exist.');
      }

      if (game.invite_revoked_at) {
        throw new GameError('INVITE_REVOKED', 'This invitation link has been revoked.');
      }

      if (game.status === 'playing') {
        throw new GameError('GAME_ALREADY_STARTED', 'This game has already started.');
      }

      if (game.status !== 'waiting') {
        throw new GameError('GAME_FINISHED', 'This game has already ended or been cancelled.');
      }

      if (game.invite_expires_at && game.invite_expires_at.getTime() <= Date.now()) {
        throw new GameError('INVITE_EXPIRED', 'This invitation link has expired.');
      }

      const existingPlayer = await findPlayerInGame(client, game.id, user.id);
      if (existingPlayer) {
        throw new GameError('ALREADY_JOINED', 'You have already joined this game.');
      }

      const playerCount = await countPlayersInGame(client, game.id);
      if (playerCount >= game.max_players) {
        throw new GameError(
          'GAME_FULL',
          `This game is full (${game.max_players}/${game.max_players} players).`
        );
      }

      await addPlayerToGame(client, {
        gameId: game.id,
        userId: user.id,
        joinedVia: 'invite',
      });

      const players = await listPlayersWithUsers(client, game.id);
      const host = players.find((p) => p.user_id === game.host_id);
      if (!host) {
        throw new Error('Game host missing from player list');
      }

      return {
        lobby: {
          game,
          host,
          players,
          inviteLink: game.invite_token
            ? buildInviteLink(this.botUsername, game.invite_token)
            : null,
        },
        joinedUserName: user.first_name,
      };
    });
  }
}

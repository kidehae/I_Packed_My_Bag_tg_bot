import type { Pool } from 'pg';
import type { AppEnv } from '../config/env';
import { withTransaction } from '../db/pool';
import {
  addPlayerToGame,
  assignTurnOrders,
  countPlayersInGame,
  findPlayerInGame,
  listPlayersWithUsers,
  removePlayerFromGame,
} from '../db/repositories/gamePlayerRepository';
import {
  cancelGameState,
  createGame,
  findActiveGameByChatId,
  findActiveGameByChatIdForUpdate,
  findGameById,
  startGameState,
} from '../db/repositories/gameRepository';
import { upsertUser } from '../db/repositories/userRepository';
import type { GamePlayerWithUserRow, GameRow, JoinedVia, UserRow } from '../db/types';
import { generateInviteToken, shuffleItems } from '../game/rules';
import { GameError } from './errors';
import { buildInviteLink } from './inviteService';

export interface TelegramUserInput {
  telegramId: number | string;
  username?: string | null;
  firstName: string;
}

export interface LobbySnapshot {
  game: GameRow;
  host: GamePlayerWithUserRow | UserRow;
  players: GamePlayerWithUserRow[];
  inviteLink: string | null;
}

export interface StartedGameResult {
  game: GameRow;
  players: GamePlayerWithUserRow[];
  currentPlayer: GamePlayerWithUserRow;
}

export interface GameServiceConfig {
  botUsername: string;
  turnDurationSeconds: number;
  minPlayers: number;
  maxPlayers: number;
  inviteTtlMinutes: number;
  randomizeTurnOrder: boolean;
}

export function gameServiceConfigFromEnv(env: AppEnv): GameServiceConfig {
  return {
    botUsername: env.BOT_USERNAME,
    turnDurationSeconds: env.TURN_DURATION_SECONDS,
    minPlayers: env.MIN_PLAYERS,
    maxPlayers: env.MAX_PLAYERS,
    inviteTtlMinutes: env.INVITE_TTL_MINUTES,
    randomizeTurnOrder: env.RANDOMIZE_TURN_ORDER,
  };
}

function isPgUniqueViolation(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: string }).code === '23505'
  );
}

export class GameService {
  constructor(
    private readonly pool: Pool,
    private readonly config: GameServiceConfig
  ) {}

  async createGame(params: {
    chatId: number | string;
    chatTitle?: string | null;
    host: TelegramUserInput;
  }): Promise<LobbySnapshot> {
    try {
      return await withTransaction(this.pool, async (client) => {
        const hostUser = await upsertUser(client, params.host);
        const existing = await findActiveGameByChatIdForUpdate(client, params.chatId);
        if (existing) {
          throw new GameError(
            'ACTIVE_GAME_EXISTS',
            'A game is already active or waiting in this group.'
          );
        }

        const inviteToken = generateInviteToken();
        const inviteExpiresAt = new Date(Date.now() + this.config.inviteTtlMinutes * 60_000);

        const game = await createGame(client, {
          chatId: params.chatId,
          chatTitle: params.chatTitle ?? null,
          hostId: hostUser.id,
          turnDurationSeconds: this.config.turnDurationSeconds,
          minPlayers: this.config.minPlayers,
          maxPlayers: this.config.maxPlayers,
          inviteToken,
          inviteExpiresAt,
        });

        await addPlayerToGame(client, {
          gameId: game.id,
          userId: hostUser.id,
          joinedVia: 'group',
        });

        const players = await listPlayersWithUsers(client, game.id);
        return {
          game,
          host: players.find((p) => p.user_id === hostUser.id) ?? hostUser,
          players,
          inviteLink: buildInviteLink(this.config.botUsername, inviteToken),
        };
      });
    } catch (err) {
      if (isPgUniqueViolation(err)) {
        throw new GameError(
          'ACTIVE_GAME_EXISTS',
          'A game is already active or waiting in this group.'
        );
      }
      throw err;
    }
  }

  async joinGameInChat(params: {
    chatId: number | string;
    user: TelegramUserInput;
    joinedVia?: JoinedVia;
  }): Promise<LobbySnapshot> {
    return withTransaction(this.pool, async (client) => {
      const user = await upsertUser(client, params.user);
      const game = await findActiveGameByChatIdForUpdate(client, params.chatId);

      if (!game) {
        throw new GameError(
          'GAME_NOT_FOUND',
          'No waiting game found in this group. Use /newgame to create one.'
        );
      }
      if (game.status !== 'waiting') {
        throw new GameError(
          'GAME_ALREADY_STARTED',
          'This game has already started and is no longer accepting players.'
        );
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
        joinedVia: params.joinedVia ?? 'group',
      });

      const players = await listPlayersWithUsers(client, game.id);
      const host = players.find((p) => p.user_id === game.host_id);
      if (!host) {
        throw new Error('Game host missing from player list');
      }

      return {
        game,
        host,
        players,
        inviteLink: game.invite_token
          ? buildInviteLink(this.config.botUsername, game.invite_token)
          : null,
      };
    });
  }

  async leaveGameInChat(params: {
    chatId: number | string;
    user: TelegramUserInput;
  }): Promise<LobbySnapshot> {
    return withTransaction(this.pool, async (client) => {
      const user = await upsertUser(client, params.user);
      const game = await findActiveGameByChatIdForUpdate(client, params.chatId);

      if (!game) {
        throw new GameError('GAME_NOT_FOUND', 'No waiting game found in this group.');
      }
      if (game.status !== 'waiting') {
        throw new GameError('GAME_NOT_WAITING', 'You can only leave a game before it starts.');
      }

      const player = await findPlayerInGame(client, game.id, user.id);
      if (!player) {
        throw new GameError('NOT_JOINED', 'You are not in the current waiting game.');
      }
      if (game.host_id === user.id) {
        throw new GameError(
          'HOST_CANNOT_LEAVE',
          'As the host, you cannot leave the lobby. Use /cancel to cancel the game.'
        );
      }

      await removePlayerFromGame(client, game.id, user.id);
      const players = await listPlayersWithUsers(client, game.id);
      const host = players.find((p) => p.user_id === game.host_id);
      if (!host) {
        throw new Error('Game host missing from player list');
      }

      return {
        game,
        host,
        players,
        inviteLink: game.invite_token
          ? buildInviteLink(this.config.botUsername, game.invite_token)
          : null,
      };
    });
  }

  async startGameInChat(params: {
    chatId: number | string;
    actor: TelegramUserInput;
  }): Promise<StartedGameResult> {
    return withTransaction(this.pool, async (client) => {
      const actor = await upsertUser(client, params.actor);
      const game = await findActiveGameByChatIdForUpdate(client, params.chatId);

      if (!game) {
        throw new GameError('GAME_NOT_FOUND', 'No waiting game found in this group.');
      }
      if (game.status !== 'waiting') {
        throw new GameError('GAME_ALREADY_STARTED', 'This game has already started.');
      }
      if (game.host_id !== actor.id) {
        throw new GameError('HOST_ONLY', 'Only the game host can start the game.');
      }

      const lobbyPlayers = await listPlayersWithUsers(client, game.id);
      if (lobbyPlayers.length < game.min_players) {
        throw new GameError(
          'NOT_ENOUGH_PLAYERS',
          `At least ${game.min_players} players are required to start (currently ${lobbyPlayers.length}).`
        );
      }

      const orderedPlayers = this.config.randomizeTurnOrder
        ? shuffleItems(lobbyPlayers)
        : lobbyPlayers;

      await assignTurnOrders(
        client,
        orderedPlayers.map((player, index) => ({
          playerId: player.id,
          turnOrder: index,
        }))
      );

      const startedGame = await startGameState(client, game.id, 0, game.turn_duration_seconds);
      const players = await listPlayersWithUsers(client, game.id);
      const currentPlayer = players.find((p) => p.turn_order === 0);
      if (!currentPlayer) {
        throw new Error('Failed to resolve first turn player');
      }

      return {
        game: startedGame,
        players,
        currentPlayer,
      };
    });
  }

  async cancelGameInChat(params: {
    chatId: number | string;
    actor: TelegramUserInput;
  }): Promise<{ game: GameRow; cancelledBy: UserRow }> {
    return withTransaction(this.pool, async (client) => {
      const actor = await upsertUser(client, params.actor);
      const game = await findActiveGameByChatIdForUpdate(client, params.chatId);

      if (!game) {
        throw new GameError('GAME_NOT_FOUND', 'No waiting game found in this group.');
      }
      if (game.status !== 'waiting') {
        throw new GameError('GAME_NOT_WAITING', 'Only a waiting game can be cancelled.');
      }
      if (game.host_id !== actor.id) {
        throw new GameError('HOST_ONLY', 'Only the game host can cancel the game.');
      }

      const cancelledGame = await cancelGameState(client, game.id);
      return { game: cancelledGame, cancelledBy: actor };
    });
  }

  async getActiveGameByChat(chatId: number | string): Promise<GameRow | null> {
    return findActiveGameByChatId(this.pool, chatId);
  }

  async getLobbySnapshot(gameId: string): Promise<LobbySnapshot | null> {
    const game = await findGameById(this.pool, gameId);
    if (!game) return null;
    const players = await listPlayersWithUsers(this.pool, game.id);
    const host = players.find((p) => p.user_id === game.host_id);
    if (!host) return null;
    return {
      game,
      host,
      players,
      inviteLink:
        game.status === 'waiting' && game.invite_token
          ? buildInviteLink(this.config.botUsername, game.invite_token)
          : null,
    };
  }
}

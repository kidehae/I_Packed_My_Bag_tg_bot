import crypto from 'crypto';
import express, { type Request, type Response } from 'express';
import type { Pool } from 'pg';
import { logger } from '../config/logger';
import {
  findGameByIdOrPrefix,
  findGameByInviteToken,
  listRecentGames,
} from '../db/repositories/gameRepository';
import { listPlayersWithUsers } from '../db/repositories/gamePlayerRepository';
import type { GamePlayerWithUserRow, GameRow } from '../db/types';
import { GameError } from '../services/errors';
import type { GameService, LobbySnapshot, StartedGameResult } from '../services/gameService';
import { buildInviteLink, extractInviteToken, type InviteService } from '../services/inviteService';
import type { LeaderboardService } from '../services/leaderboardService';
import type { SubmitAnswerOutcome, TurnService } from '../services/turnService';
import { resolveRequestIdentity } from './telegramAuth';

// Web-created lobbies use synthetic chat IDs outside Telegram's real group ID range
const WEB_CHAT_ID_BASE = -9_000_000_000_000_000n;

export function isTelegramGroupChatId(chatId: string | number | bigint): boolean {
  const value = BigInt(chatId);
  return value < 0n && value > WEB_CHAT_ID_BASE;
}

function generateWebChatId(): string {
  const offset = BigInt(crypto.randomInt(1, 1_000_000_000));
  return String(WEB_CHAT_ID_BASE - offset);
}

export interface TelegramGameNotifier {
  onLobbyUpdated: (lobby: LobbySnapshot) => Promise<void>;
  onGameStarted: (started: StartedGameResult) => Promise<void>;
  onGameCancelled: (chatId: string, cancelledByName: string) => Promise<void>;
  onTurnOutcome: (chatId: string, outcome: SubmitAnswerOutcome) => Promise<void>;
}

export interface ApiRouterDependencies {
  pool: Pool;
  botToken: string;
  botUsername: string;
  turnDurationSeconds: number;
  miniAppUrl?: string;
  gameService: GameService;
  inviteService: InviteService;
  turnService: TurnService;
  leaderboardService: LeaderboardService;
  notifier?: TelegramGameNotifier;
}

export interface SerializedGamePlayer {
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
}

export interface SerializedGameSession {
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
  settings: {
    turnDurationSeconds: number;
    minPlayers: number;
    maxPlayers: number;
    memoryMode: boolean;
    rejectDuplicateWords: boolean;
    randomizeTurnOrder: boolean;
  };
  inviteToken: string | null;
  inviteLink: string | null;
  winnerId: string | null;
  players: SerializedGamePlayer[];
  createdAt: number;
  finishedAt: number | null;
}

function serializePlayer(
  player: GamePlayerWithUserRow,
  hostId: string
): SerializedGamePlayer {
  return {
    id: player.id,
    userId: player.user_id,
    telegramId: player.telegram_id,
    firstName: player.first_name,
    username: player.username,
    turnOrder: player.turn_order,
    status: player.status,
    eliminatedReason: player.eliminated_reason,
    joinedVia: player.joined_via,
    isHost: player.user_id === hostId,
  };
}

function serializeGame(
  game: GameRow,
  players: GamePlayerWithUserRow[],
  botUsername: string
): SerializedGameSession {
  const isTelegram = isTelegramGroupChatId(game.chat_id);
  const hostPlayer = players.find((p) => p.user_id === game.host_id);
  const winnerPlayer = players.find((p) => p.status === 'winner');

  return {
    id: game.id,
    code: game.id.slice(0, 8).toUpperCase(),
    chatId: game.chat_id,
    chatTitle: game.chat_title || (isTelegram ? 'Telegram Group' : 'Web Lobby'),
    source: isTelegram ? 'telegram' : 'web',
    hostId: game.host_id,
    hostTelegramId: hostPlayer?.telegram_id ?? null,
    status: game.status,
    currentTurnOrder: game.current_turn,
    wordSequence: Array.isArray(game.word_sequence) ? game.word_sequence : [],
    turnDeadline: game.turn_deadline ? game.turn_deadline.getTime() : null,
    settings: {
      turnDurationSeconds: game.turn_duration_seconds,
      minPlayers: game.min_players,
      maxPlayers: game.max_players,
      memoryMode: false,
      rejectDuplicateWords: true,
      randomizeTurnOrder: true,
    },
    inviteToken: game.status === 'waiting' ? game.invite_token : null,
    inviteLink:
      game.status === 'waiting' && game.invite_token
        ? buildInviteLink(botUsername, game.invite_token)
        : null,
    winnerId: winnerPlayer?.user_id ?? null,
    players: players.map((p) => serializePlayer(p, game.host_id)),
    createdAt: game.created_at.getTime(),
    finishedAt: game.finished_at ? game.finished_at.getTime() : null,
  };
}

function sendError(res: Response, err: unknown): void {
  if (err instanceof GameError) {
    const statusMap: Record<string, number> = {
      GAME_NOT_FOUND: 404,
      INVALID_INVITE: 404,
      HOST_ONLY: 403,
      NOT_YOUR_TURN: 403,
      ACTIVE_GAME_EXISTS: 409,
      GAME_ALREADY_STARTED: 409,
      ALREADY_JOINED: 409,
      GAME_FULL: 409,
      INVITE_EXPIRED: 410,
      INVITE_REVOKED: 410,
      GAME_FINISHED: 410,
    };
    res.status(statusMap[err.code] ?? 400).json({ error: err.message, code: err.code });
    return;
  }
  logger.error('API route error', { error: err });
  res.status(500).json({ error: 'Internal server error' });
}

export function createApiRouter(deps: ApiRouterDependencies): express.Router {
  const router = express.Router();

  const requireIdentity = (req: Request, res: Response) => {
    const { identity, invalidTelegramAuth } = resolveRequestIdentity(req, deps.botToken);
    if (invalidTelegramAuth) {
      res.status(401).json({ error: 'Invalid Telegram Mini App initData signature' });
      return null;
    }
    if (!identity) {
      res.status(401).json({
        error: 'Missing player identity. Open inside Telegram or provide browser player headers.',
      });
      return null;
    }
    return identity;
  };

  // GET /api/status
  router.get('/status', async (_req: Request, res: Response) => {
    try {
      await deps.pool.query('SELECT 1');
      res.json({
        ok: true,
        dbConnected: true,
        botUsername: deps.botUsername,
        miniAppEnabled: Boolean(deps.miniAppUrl),
        turnDurationSeconds: deps.turnDurationSeconds,
      });
    } catch (err) {
      sendError(res, err);
    }
  });

  // GET /api/leaderboard?scope=group|global&chatId=...&limit=20
  router.get('/leaderboard', async (req: Request, res: Response) => {
    try {
      const scope = req.query.scope === 'group' ? 'group' : 'global';
      const rawChatId = typeof req.query.chatId === 'string' ? req.query.chatId.trim() : null;
      const limit = Number(req.query.limit ?? 25);

      const entries = await deps.leaderboardService.getRankings({
        chatId: scope === 'group' && rawChatId ? rawChatId : null,
        limit: Number.isFinite(limit) ? limit : 25,
      });

      res.json({
        scope: scope === 'group' && rawChatId ? 'group' : 'global',
        entries,
      });
    } catch (err) {
      sendError(res, err);
    }
  });

  // GET /api/games — active & recent games from Neon (Telegram + Web)
  router.get('/games', async (req: Request, res: Response) => {
    try {
      const limit = Number(req.query.limit ?? 15);
      const games = await listRecentGames(deps.pool, Number.isFinite(limit) ? limit : 15);
      const serialized = await Promise.all(
        games.map(async (game) => {
          const players = await listPlayersWithUsers(deps.pool, game.id);
          return serializeGame(game, players, deps.botUsername);
        })
      );
      res.json({ games: serialized });
    } catch (err) {
      sendError(res, err);
    }
  });

  // GET /api/games/invite/:token — resolve invite token before joining
  router.get('/games/invite/:token', async (req: Request, res: Response) => {
    try {
      const rawToken = req.params.token ?? '';
      const token = extractInviteToken(rawToken) ?? rawToken.trim();
      const game = await findGameByInviteToken(deps.pool, token);
      if (!game) {
        res.status(404).json({ error: 'Invitation link not found.', code: 'INVALID_INVITE' });
        return;
      }
      const players = await listPlayersWithUsers(deps.pool, game.id);
      res.json({ game: serializeGame(game, players, deps.botUsername) });
    } catch (err) {
      sendError(res, err);
    }
  });

  // GET /api/games/:id — supports full UUID or 8-char Session ID prefix
  router.get('/games/:id', async (req: Request, res: Response) => {
    try {
      const game = await findGameByIdOrPrefix(deps.pool, req.params.id ?? '');
      if (!game) {
        res.status(404).json({ error: 'Game session not found.', code: 'GAME_NOT_FOUND' });
        return;
      }
      const players = await listPlayersWithUsers(deps.pool, game.id);
      res.json({ game: serializeGame(game, players, deps.botUsername) });
    } catch (err) {
      sendError(res, err);
    }
  });

  // POST /api/games — create a real game session in Neon
  router.post('/games', async (req: Request, res: Response) => {
    try {
      const identity = requireIdentity(req, res);
      if (!identity) return;

      const body = (req.body ?? {}) as { chatTitle?: string };
      const chatTitle =
        typeof body.chatTitle === 'string' && body.chatTitle.trim().length > 0
          ? body.chatTitle.trim().slice(0, 64)
          : `${identity.user.firstName}'s Lobby`;

      const lobby = await deps.gameService.createGame({
        chatId: generateWebChatId(),
        chatTitle,
        host: identity.user,
      });

      const players = await listPlayersWithUsers(deps.pool, lobby.game.id);
      res.status(201).json({
        game: serializeGame(lobby.game, players, deps.botUsername),
        viewerTelegramId: String(identity.user.telegramId),
      });
    } catch (err) {
      sendError(res, err);
    }
  });

  // POST /api/games/invite/:token/join — join real Telegram or Web game by invite token
  router.post('/games/invite/:token/join', async (req: Request, res: Response) => {
    try {
      const identity = requireIdentity(req, res);
      if (!identity) return;

      const rawToken = req.params.token ?? '';
      const token = extractInviteToken(rawToken) ?? rawToken.trim();
      const { lobby } = await deps.inviteService.joinByInviteToken({
        token,
        user: identity.user,
      });

      if (deps.notifier && isTelegramGroupChatId(lobby.game.chat_id)) {
        await deps.notifier.onLobbyUpdated(lobby).catch((err) => {
          logger.warn('Failed to notify Telegram group on web invite join', { error: err });
        });
      }

      const players = await listPlayersWithUsers(deps.pool, lobby.game.id);
      res.json({
        game: serializeGame(lobby.game, players, deps.botUsername),
        viewerTelegramId: String(identity.user.telegramId),
      });
    } catch (err) {
      sendError(res, err);
    }
  });

  // POST /api/games/:id/join
  router.post('/games/:id/join', async (req: Request, res: Response) => {
    try {
      const identity = requireIdentity(req, res);
      if (!identity) return;

      const existing = await findGameByIdOrPrefix(deps.pool, req.params.id ?? '');
      if (!existing) {
        res.status(404).json({ error: 'Game session not found.', code: 'GAME_NOT_FOUND' });
        return;
      }

      const lobby = await deps.gameService.joinGameInChat({
        chatId: existing.chat_id,
        user: identity.user,
        joinedVia: 'invite',
      });

      if (deps.notifier && isTelegramGroupChatId(lobby.game.chat_id)) {
        await deps.notifier.onLobbyUpdated(lobby).catch((err) => {
          logger.warn('Failed to notify Telegram group on web join', { error: err });
        });
      }

      const players = await listPlayersWithUsers(deps.pool, lobby.game.id);
      res.json({
        game: serializeGame(lobby.game, players, deps.botUsername),
        viewerTelegramId: String(identity.user.telegramId),
      });
    } catch (err) {
      sendError(res, err);
    }
  });

  // POST /api/games/:id/leave
  router.post('/games/:id/leave', async (req: Request, res: Response) => {
    try {
      const identity = requireIdentity(req, res);
      if (!identity) return;

      const existing = await findGameByIdOrPrefix(deps.pool, req.params.id ?? '');
      if (!existing) {
        res.status(404).json({ error: 'Game session not found.', code: 'GAME_NOT_FOUND' });
        return;
      }

      const lobby = await deps.gameService.leaveGameInChat({
        chatId: existing.chat_id,
        user: identity.user,
      });

      if (deps.notifier && isTelegramGroupChatId(lobby.game.chat_id)) {
        await deps.notifier.onLobbyUpdated(lobby).catch((err) => {
          logger.warn('Failed to notify Telegram group on web leave', { error: err });
        });
      }

      const players = await listPlayersWithUsers(deps.pool, lobby.game.id);
      res.json({ game: serializeGame(lobby.game, players, deps.botUsername) });
    } catch (err) {
      sendError(res, err);
    }
  });

  // POST /api/games/:id/start
  router.post('/games/:id/start', async (req: Request, res: Response) => {
    try {
      const identity = requireIdentity(req, res);
      if (!identity) return;

      const existing = await findGameByIdOrPrefix(deps.pool, req.params.id ?? '');
      if (!existing) {
        res.status(404).json({ error: 'Game session not found.', code: 'GAME_NOT_FOUND' });
        return;
      }

      const started = await deps.gameService.startGameInChat({
        chatId: existing.chat_id,
        actor: identity.user,
      });

      if (deps.notifier && isTelegramGroupChatId(started.game.chat_id)) {
        await deps.notifier.onGameStarted(started).catch((err) => {
          logger.warn('Failed to notify Telegram group on web game start', { error: err });
        });
      }

      res.json({ game: serializeGame(started.game, started.players, deps.botUsername) });
    } catch (err) {
      sendError(res, err);
    }
  });

  // POST /api/games/:id/turn
  router.post('/games/:id/turn', async (req: Request, res: Response) => {
    try {
      const identity = requireIdentity(req, res);
      if (!identity) return;

      const existing = await findGameByIdOrPrefix(deps.pool, req.params.id ?? '');
      if (!existing) {
        res.status(404).json({ error: 'Game session not found.', code: 'GAME_NOT_FOUND' });
        return;
      }

      const body = (req.body ?? {}) as { answer?: unknown };
      const rawAnswer = typeof body.answer === 'string' ? body.answer : '';

      const outcome = await deps.turnService.submitAnswer({
        chatId: existing.chat_id,
        user: identity.user,
        rawAnswer,
      });

      if (deps.notifier && outcome.type !== 'ignored' && isTelegramGroupChatId(existing.chat_id)) {
        await deps.notifier.onTurnOutcome(existing.chat_id, outcome).catch((err) => {
          logger.warn('Failed to notify Telegram group on web turn', { error: err });
        });
      }

      const refreshedGame = (await findGameByIdOrPrefix(deps.pool, existing.id)) ?? existing;
      const players = await listPlayersWithUsers(deps.pool, refreshedGame.id);

      res.json({
        outcome: outcome.type,
        game: serializeGame(refreshedGame, players, deps.botUsername),
      });
    } catch (err) {
      sendError(res, err);
    }
  });

  // POST /api/games/:id/cancel
  router.post('/games/:id/cancel', async (req: Request, res: Response) => {
    try {
      const identity = requireIdentity(req, res);
      if (!identity) return;

      const existing = await findGameByIdOrPrefix(deps.pool, req.params.id ?? '');
      if (!existing) {
        res.status(404).json({ error: 'Game session not found.', code: 'GAME_NOT_FOUND' });
        return;
      }

      const { game, cancelledBy } = await deps.gameService.cancelGameInChat({
        chatId: existing.chat_id,
        actor: identity.user,
      });

      if (deps.notifier && isTelegramGroupChatId(game.chat_id)) {
        await deps.notifier.onGameCancelled(game.chat_id, cancelledBy.first_name).catch((err) => {
          logger.warn('Failed to notify Telegram group on web cancel', { error: err });
        });
      }

      const players = await listPlayersWithUsers(deps.pool, game.id);
      res.json({ game: serializeGame(game, players, deps.botUsername) });
    } catch (err) {
      sendError(res, err);
    }
  });

  return router;
}

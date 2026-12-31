import { Telegraf } from 'telegraf';
import { logger } from '../config/logger';
import type { GameService } from '../services/gameService';
import type { InviteService } from '../services/inviteService';
import type { LeaderboardService } from '../services/leaderboardService';
import type { TimeoutOutcome } from '../services/timeoutService';
import type { TurnService } from '../services/turnService';
import { registerCommands } from './commands';
import { registerCallbackHandlers } from './handlers/callbackHandler';
import { registerTextHandler } from './handlers/textHandler';
import {
  escapeHtml,
  formatEliminationContinueMessage,
  formatLobbyMessage,
  formatNoWinnerMessage,
  formatStartedGameMessage,
  formatValidTurnMessage,
  formatWinnerMessage,
} from './formatters/messages';
import { buildLobbyKeyboard } from './formatters/keyboards';
import { isTelegramGroupChatId, type TelegramGameNotifier } from '../http/apiRouter';

export interface BotDependencies {
  botToken: string;
  turnDurationSeconds: number;
  miniAppUrl?: string;
  gameService: GameService;
  inviteService: InviteService;
  turnService: TurnService;
  leaderboardService: LeaderboardService;
}

export function createBot(deps: BotDependencies): Telegraf {
  const bot = new Telegraf(deps.botToken);

  bot.catch((err, ctx) => {
    logger.error('Unhandled Telegraf error', {
      error: err,
      updateId: ctx.update.update_id,
      chatId: ctx.chat?.id,
    });
  });

  registerCommands(bot, {
    gameService: deps.gameService,
    inviteService: deps.inviteService,
    leaderboardService: deps.leaderboardService,
    turnDurationSeconds: deps.turnDurationSeconds,
    miniAppUrl: deps.miniAppUrl,
  });

  registerCallbackHandlers(bot, deps.gameService);
  registerTextHandler(bot, deps.turnService);

  return bot;
}

export function createTelegramNotifier(bot: Telegraf, miniAppUrl?: string): TelegramGameNotifier {
  return {
    onLobbyUpdated: async (lobby) => {
      if (!isTelegramGroupChatId(lobby.game.chat_id)) return;
      await bot.telegram.sendMessage(lobby.game.chat_id, formatLobbyMessage(lobby), {
        parse_mode: 'HTML',
        ...buildLobbyKeyboard(lobby, miniAppUrl),
      });
    },
    onGameStarted: async (started) => {
      if (!isTelegramGroupChatId(started.game.chat_id)) return;
      await bot.telegram.sendMessage(started.game.chat_id, formatStartedGameMessage(started), {
        parse_mode: 'HTML',
      });
    },
    onGameCancelled: async (chatId, cancelledByName) => {
      if (!isTelegramGroupChatId(chatId)) return;
      await bot.telegram.sendMessage(
        chatId,
        `🛑 The waiting game was cancelled by ${escapeHtml(cancelledByName)}. Invite link has been revoked.`,
        { parse_mode: 'HTML' }
      );
    },
    onTurnOutcome: async (chatId, outcome) => {
      if (!isTelegramGroupChatId(chatId)) return;
      switch (outcome.type) {
        case 'valid':
          await bot.telegram.sendMessage(
            chatId,
            formatValidTurnMessage({
              player: outcome.player,
              newWord: outcome.newWord,
              wordSequence: outcome.wordSequence,
              nextPlayer: outcome.nextPlayer,
              turnDurationSeconds: outcome.game.turn_duration_seconds,
            }),
            { parse_mode: 'HTML' }
          );
          return;
        case 'eliminated_continue':
          await bot.telegram.sendMessage(
            chatId,
            formatEliminationContinueMessage({
              eliminatedPlayer: outcome.eliminatedPlayer,
              reason: outcome.reason,
              validationFailure: outcome.validationFailure,
              wordSequence: outcome.wordSequence,
              nextPlayer: outcome.nextPlayer,
              turnDurationSeconds: outcome.game.turn_duration_seconds,
            }),
            { parse_mode: 'HTML' }
          );
          return;
        case 'eliminated_winner':
          await bot.telegram.sendMessage(
            chatId,
            formatWinnerMessage({
              eliminatedPlayer: outcome.eliminatedPlayer,
              reason: outcome.reason,
              validationFailure: outcome.validationFailure,
              winner: outcome.winner,
              wordSequence: outcome.wordSequence,
              totalPlayers: outcome.totalPlayers,
            }),
            { parse_mode: 'HTML' }
          );
          return;
        case 'eliminated_no_winner':
          await bot.telegram.sendMessage(
            chatId,
            formatNoWinnerMessage({
              eliminatedPlayer: outcome.eliminatedPlayer,
              reason: outcome.reason,
              validationFailure: outcome.validationFailure,
              wordSequence: outcome.wordSequence,
              totalPlayers: outcome.totalPlayers,
            }),
            { parse_mode: 'HTML' }
          );
          return;
      }
    },
  };
}

export async function sendTimeoutNotification(
  bot: Telegraf,
  outcome: TimeoutOutcome
): Promise<void> {
  const chatId = outcome.game.chat_id;
  if (!isTelegramGroupChatId(chatId)) {
    return;
  }

  switch (outcome.type) {
    case 'timeout_continue':
      await bot.telegram.sendMessage(
        chatId,
        formatEliminationContinueMessage({
          eliminatedPlayer: outcome.eliminatedPlayer,
          reason: 'timeout',
          wordSequence: outcome.wordSequence,
          nextPlayer: outcome.nextPlayer,
          turnDurationSeconds: outcome.game.turn_duration_seconds,
        }),
        { parse_mode: 'HTML' }
      );
      return;
    case 'timeout_winner':
      await bot.telegram.sendMessage(
        chatId,
        formatWinnerMessage({
          eliminatedPlayer: outcome.eliminatedPlayer,
          reason: 'timeout',
          winner: outcome.winner,
          wordSequence: outcome.wordSequence,
          totalPlayers: outcome.totalPlayers,
        }),
        { parse_mode: 'HTML' }
      );
      return;
    case 'timeout_no_winner':
      await bot.telegram.sendMessage(
        chatId,
        formatNoWinnerMessage({
          eliminatedPlayer: outcome.eliminatedPlayer,
          reason: 'timeout',
          wordSequence: outcome.wordSequence,
          totalPlayers: outcome.totalPlayers,
        }),
        { parse_mode: 'HTML' }
      );
      return;
  }
}

export async function registerBotCommandsMenu(bot: Telegraf): Promise<void> {
  await bot.telegram.setMyCommands([
    { command: 'start', description: 'Welcome message & instructions' },
    { command: 'rules', description: 'Display game rules' },
    { command: 'newgame', description: 'Create a new game in a group' },
    { command: 'join', description: 'Join an available game' },
    { command: 'startgame', description: 'Start the created game (host only)' },
    { command: 'leave', description: 'Leave a waiting game' },
    { command: 'leaderboard', description: 'Display player rankings' },
    { command: 'cancel', description: 'Cancel a waiting game (host only)' },
  ]);
}

import type { Telegraf, Context } from 'telegraf';
import { logger } from '../../config/logger';
import { GameError } from '../../services/errors';
import type { GameService, TelegramUserInput } from '../../services/gameService';
import { extractInviteToken, type InviteService } from '../../services/inviteService';
import type { LeaderboardService } from '../../services/leaderboardService';
import { buildLobbyKeyboard, buildWelcomeKeyboard } from '../formatters/keyboards';
import {
  escapeHtml,
  formatLeaderboardMessage,
  formatLobbyMessage,
  formatRulesMessage,
  formatStartedGameMessage,
  formatWelcomeMessage,
} from '../formatters/messages';

export interface CommandDependencies {
  gameService: GameService;
  inviteService: InviteService;
  leaderboardService: LeaderboardService;
  turnDurationSeconds: number;
  miniAppUrl?: string;
}

function isGroupChat(ctx: Context): boolean {
  const type = ctx.chat?.type;
  return type === 'group' || type === 'supergroup';
}

function extractTelegramUser(ctx: Context): TelegramUserInput | null {
  if (!ctx.from) return null;
  return {
    telegramId: ctx.from.id,
    username: ctx.from.username ?? null,
    firstName: ctx.from.first_name,
  };
}

async function handleError(ctx: Context, err: unknown): Promise<void> {
  if (err instanceof GameError) {
    await ctx.reply(`⚠️ ${escapeHtml(err.message)}`, { parse_mode: 'HTML' });
    return;
  }
  logger.error('Unexpected bot command error', {
    error: err,
    chatId: ctx.chat?.id,
    userId: ctx.from?.id,
  });
  await ctx.reply('⚠️ Something went wrong while processing your request. Please try again.');
}

export function registerCommands(bot: Telegraf, deps: CommandDependencies): void {
  bot.start(async (ctx) => {
    try {
      const payload = ctx.payload;
      const inviteToken = extractInviteToken(payload);

      if (inviteToken) {
        const user = extractTelegramUser(ctx);
        if (!user) return;

        const { lobby } = await deps.inviteService.joinByInviteToken({
          token: inviteToken,
          user,
        });

        const groupLabel = lobby.game.chat_title
          ? `<b>${escapeHtml(lobby.game.chat_title)}</b>`
          : 'the group';

        await ctx.reply(
          `✅ You joined the game lobby in ${groupLabel}!\n\nPlayers: <b>${lobby.players.length}/${lobby.game.max_players}</b>\nHead back to the group chat to play when the host starts the game.`,
          { parse_mode: 'HTML' }
        );

        try {
          await ctx.telegram.sendMessage(lobby.game.chat_id, formatLobbyMessage(lobby), {
            parse_mode: 'HTML',
            ...buildLobbyKeyboard(lobby, deps.miniAppUrl),
          });
        } catch (notifyErr) {
          logger.warn('Could not notify group chat after invite join', {
            chatId: lobby.game.chat_id,
            error: notifyErr,
          });
        }
        return;
      }

      if (payload && payload.trim().length > 0) {
        await ctx.reply('⚠️ This invitation link is invalid or malformed.');
        return;
      }

      const isPrivate = ctx.chat?.type === 'private';
      const welcomeKb = buildWelcomeKeyboard(deps.miniAppUrl, isPrivate);
      await ctx.reply(formatWelcomeMessage(), {
        parse_mode: 'HTML',
        ...(welcomeKb ?? {}),
      });
    } catch (err) {
      await handleError(ctx, err);
    }
  });

  bot.command('rules', async (ctx) => {
    try {
      await ctx.reply(formatRulesMessage(deps.turnDurationSeconds), { parse_mode: 'HTML' });
    } catch (err) {
      await handleError(ctx, err);
    }
  });

  bot.command('newgame', async (ctx) => {
    try {
      if (!isGroupChat(ctx) || !ctx.chat) {
        await ctx.reply('⚠️ /newgame can only be used inside a Telegram group chat.');
        return;
      }
      const user = extractTelegramUser(ctx);
      if (!user) return;

      const chatTitle = 'title' in ctx.chat ? ctx.chat.title : null;
      const lobby = await deps.gameService.createGame({
        chatId: ctx.chat.id,
        chatTitle,
        host: user,
      });

      await ctx.reply(formatLobbyMessage(lobby), {
        parse_mode: 'HTML',
        ...buildLobbyKeyboard(lobby, deps.miniAppUrl),
      });
    } catch (err) {
      await handleError(ctx, err);
    }
  });

  bot.command('join', async (ctx) => {
    try {
      if (!isGroupChat(ctx) || !ctx.chat) {
        await ctx.reply('⚠️ /join must be used in a group chat, or open a game invite link.');
        return;
      }
      const user = extractTelegramUser(ctx);
      if (!user) return;

      const lobby = await deps.gameService.joinGameInChat({
        chatId: ctx.chat.id,
        user,
        joinedVia: 'group',
      });

      await ctx.reply(formatLobbyMessage(lobby), {
        parse_mode: 'HTML',
        ...buildLobbyKeyboard(lobby, deps.miniAppUrl),
      });
    } catch (err) {
      await handleError(ctx, err);
    }
  });

  bot.command('leave', async (ctx) => {
    try {
      if (!isGroupChat(ctx) || !ctx.chat) {
        await ctx.reply('⚠️ /leave can only be used inside a Telegram group chat.');
        return;
      }
      const user = extractTelegramUser(ctx);
      if (!user) return;

      const lobby = await deps.gameService.leaveGameInChat({
        chatId: ctx.chat.id,
        user,
      });

      await ctx.reply(
        `👋 ${escapeHtml(user.firstName)} left the lobby.\n\n${formatLobbyMessage(lobby)}`,
        {
          parse_mode: 'HTML',
          ...buildLobbyKeyboard(lobby, deps.miniAppUrl),
        }
      );
    } catch (err) {
      await handleError(ctx, err);
    }
  });

  bot.command('startgame', async (ctx) => {
    try {
      if (!isGroupChat(ctx) || !ctx.chat) {
        await ctx.reply('⚠️ /startgame can only be used inside a Telegram group chat.');
        return;
      }
      const user = extractTelegramUser(ctx);
      if (!user) return;

      const started = await deps.gameService.startGameInChat({
        chatId: ctx.chat.id,
        actor: user,
      });

      await ctx.reply(formatStartedGameMessage(started), { parse_mode: 'HTML' });
    } catch (err) {
      await handleError(ctx, err);
    }
  });

  bot.command('cancel', async (ctx) => {
    try {
      if (!isGroupChat(ctx) || !ctx.chat) {
        await ctx.reply('⚠️ /cancel can only be used inside a Telegram group chat.');
        return;
      }
      const user = extractTelegramUser(ctx);
      if (!user) return;

      const { cancelledBy } = await deps.gameService.cancelGameInChat({
        chatId: ctx.chat.id,
        actor: user,
      });

      await ctx.reply(
        `🛑 The waiting game was cancelled by ${escapeHtml(cancelledBy.first_name)}. Invite link has been revoked.`,
        { parse_mode: 'HTML' }
      );
    } catch (err) {
      await handleError(ctx, err);
    }
  });

  bot.command('leaderboard', async (ctx) => {
    try {
      const text = 'text' in ctx.message ? ctx.message.text : '';
      const arg = text.split(/\s+/)[1]?.toLowerCase();
      const useGlobal = arg === 'global' || !isGroupChat(ctx) || !ctx.chat;

      const entries = await deps.leaderboardService.getRankings({
        chatId: useGlobal ? null : ctx.chat.id,
        limit: 10,
      });

      await ctx.reply(formatLeaderboardMessage(entries, useGlobal ? 'global' : 'group'), {
        parse_mode: 'HTML',
      });
    } catch (err) {
      await handleError(ctx, err);
    }
  });
}

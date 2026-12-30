import type { Telegraf } from 'telegraf';
import { logger } from '../../config/logger';
import { GameError } from '../../services/errors';
import type { GameService } from '../../services/gameService';
import { CALLBACK_ACTIONS, buildLobbyKeyboard } from '../formatters/keyboards';
import {
  escapeHtml,
  formatLobbyMessage,
  formatStartedGameMessage,
} from '../formatters/messages';

export function registerCallbackHandlers(bot: Telegraf, gameService: GameService): void {
  bot.action(CALLBACK_ACTIONS.JOIN, async (ctx) => {
    try {
      const chat = ctx.chat;
      if (!chat || (chat.type !== 'group' && chat.type !== 'supergroup')) {
        await ctx.answerCbQuery('Group chats only.', { show_alert: true });
        return;
      }
      const lobby = await gameService.joinGameInChat({
        chatId: chat.id,
        user: {
          telegramId: ctx.from.id,
          username: ctx.from.username ?? null,
          firstName: ctx.from.first_name,
        },
        joinedVia: 'group',
      });

      await ctx.answerCbQuery('You joined the game!');
      await ctx.editMessageText(formatLobbyMessage(lobby), {
        parse_mode: 'HTML',
        ...buildLobbyKeyboard(lobby),
      });
    } catch (err) {
      if (err instanceof GameError) {
        await ctx.answerCbQuery(err.message, { show_alert: true });
        return;
      }
      logger.error('Error handling join callback', { error: err });
      await ctx.answerCbQuery('Failed to join game.', { show_alert: true });
    }
  });

  bot.action(CALLBACK_ACTIONS.START, async (ctx) => {
    try {
      const chat = ctx.chat;
      if (!chat || (chat.type !== 'group' && chat.type !== 'supergroup')) {
        await ctx.answerCbQuery('Group chats only.', { show_alert: true });
        return;
      }
      const started = await gameService.startGameInChat({
        chatId: chat.id,
        actor: {
          telegramId: ctx.from.id,
          username: ctx.from.username ?? null,
          firstName: ctx.from.first_name,
        },
      });

      await ctx.answerCbQuery('Game started!');
      await ctx.editMessageReplyMarkup(undefined).catch(() => undefined);
      await ctx.reply(formatStartedGameMessage(started), { parse_mode: 'HTML' });
    } catch (err) {
      if (err instanceof GameError) {
        await ctx.answerCbQuery(err.message, { show_alert: true });
        return;
      }
      logger.error('Error handling start callback', { error: err });
      await ctx.answerCbQuery('Failed to start game.', { show_alert: true });
    }
  });

  bot.action(CALLBACK_ACTIONS.CANCEL, async (ctx) => {
    try {
      const chat = ctx.chat;
      if (!chat || (chat.type !== 'group' && chat.type !== 'supergroup')) {
        await ctx.answerCbQuery('Group chats only.', { show_alert: true });
        return;
      }
      const { cancelledBy } = await gameService.cancelGameInChat({
        chatId: chat.id,
        actor: {
          telegramId: ctx.from.id,
          username: ctx.from.username ?? null,
          firstName: ctx.from.first_name,
        },
      });

      await ctx.answerCbQuery('Game cancelled.');
      await ctx.editMessageText(
        `🛑 The waiting game was cancelled by ${escapeHtml(cancelledBy.first_name)}. Invite link has been revoked.`,
        { parse_mode: 'HTML' }
      );
    } catch (err) {
      if (err instanceof GameError) {
        await ctx.answerCbQuery(err.message, { show_alert: true });
        return;
      }
      logger.error('Error handling cancel callback', { error: err });
      await ctx.answerCbQuery('Failed to cancel game.', { show_alert: true });
    }
  });
}

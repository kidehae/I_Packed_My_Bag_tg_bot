import type { Telegraf } from 'telegraf';
import { logger } from '../../config/logger';
import type { TurnService } from '../../services/turnService';
import {
  formatEliminationContinueMessage,
  formatNoWinnerMessage,
  formatValidTurnMessage,
  formatWinnerMessage,
} from '../formatters/messages';

export function registerTextHandler(bot: Telegraf, turnService: TurnService): void {
  bot.on('text', async (ctx) => {
    const chat = ctx.chat;
    if (chat.type !== 'group' && chat.type !== 'supergroup') {
      return;
    }

    const text = ctx.message.text.trim();
    if (!text || text.startsWith('/')) {
      return;
    }

    try {
      const outcome = await turnService.submitAnswer({
        chatId: chat.id,
        user: {
          telegramId: ctx.from.id,
          username: ctx.from.username ?? null,
          firstName: ctx.from.first_name,
        },
        rawAnswer: text,
      });

      switch (outcome.type) {
        case 'ignored':
          logger.debug('Ignored group text message', {
            chatId: chat.id,
            userId: ctx.from.id,
            reason: outcome.reason,
          });
          return;
        case 'valid':
          await ctx.reply(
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
          await ctx.reply(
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
          await ctx.reply(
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
          await ctx.reply(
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
    } catch (err) {
      logger.error('Failed to process player answer', {
        chatId: chat.id,
        userId: ctx.from.id,
        error: err,
      });
    }
  });
}

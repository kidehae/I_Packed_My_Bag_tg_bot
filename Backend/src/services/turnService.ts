import type { Pool } from 'pg';
import { withTransaction } from '../db/pool';
import {
  listPlayersWithUsers,
  markPlayerEliminated,
  markPlayerWinner,
} from '../db/repositories/gamePlayerRepository';
import {
  advanceTurnState,
  findActiveGameByChatIdForUpdate,
  finishGameState,
} from '../db/repositories/gameRepository';
import { recordGameResult } from '../db/repositories/gameResultRepository';
import { upsertUser } from '../db/repositories/userRepository';
import type { GamePlayerWithUserRow, GameRow } from '../db/types';
import { resolveNextTurn, validateAnswer } from '../game/rules';
import type { AnswerValidationFailure } from '../game/types';
import type { TelegramUserInput } from './gameService';

export type SubmitAnswerOutcome =
  | { type: 'ignored'; reason: 'no_playing_game' | 'not_participant' | 'eliminated' | 'not_your_turn' }
  | {
      type: 'valid';
      game: GameRow;
      player: GamePlayerWithUserRow;
      newWord: string;
      wordSequence: string[];
      nextPlayer: GamePlayerWithUserRow;
    }
  | {
      type: 'eliminated_continue';
      game: GameRow;
      eliminatedPlayer: GamePlayerWithUserRow;
      reason: 'wrong_answer' | 'timeout';
      validationFailure?: AnswerValidationFailure;
      wordSequence: string[];
      nextPlayer: GamePlayerWithUserRow;
    }
  | {
      type: 'eliminated_winner';
      game: GameRow;
      eliminatedPlayer: GamePlayerWithUserRow;
      reason: 'wrong_answer' | 'timeout';
      validationFailure?: AnswerValidationFailure;
      wordSequence: string[];
      winner: GamePlayerWithUserRow;
      totalPlayers: number;
    }
  | {
      type: 'eliminated_no_winner';
      game: GameRow;
      eliminatedPlayer: GamePlayerWithUserRow;
      reason: 'wrong_answer' | 'timeout';
      validationFailure?: AnswerValidationFailure;
      wordSequence: string[];
      totalPlayers: number;
    };

export interface TurnServiceConfig {
  rejectDuplicateWords: boolean;
}

export class TurnService {
  constructor(
    private readonly pool: Pool,
    private readonly config: TurnServiceConfig
  ) {}

  async submitAnswer(params: {
    chatId: number | string;
    user: TelegramUserInput;
    rawAnswer: string;
  }): Promise<SubmitAnswerOutcome> {
    return withTransaction(this.pool, async (client) => {
      const game = await findActiveGameByChatIdForUpdate(client, params.chatId);
      if (!game || game.status !== 'playing' || game.current_turn === null) {
        return { type: 'ignored', reason: 'no_playing_game' };
      }

      const user = await upsertUser(client, params.user);
      const players = await listPlayersWithUsers(client, game.id);
      const player = players.find((p) => p.user_id === user.id);

      if (!player) {
        return { type: 'ignored', reason: 'not_participant' };
      }
      if (player.status !== 'active') {
        return { type: 'ignored', reason: 'eliminated' };
      }
      if (player.turn_order !== game.current_turn) {
        return { type: 'ignored', reason: 'not_your_turn' };
      }

      const currentSequence = Array.isArray(game.word_sequence) ? game.word_sequence : [];

      // Check strict deadline against DB clock / turn_deadline (FR-07)
      const nowRes = await client.query<{ now: Date }>('SELECT NOW() AS now');
      const now = nowRes.rows[0]?.now ?? new Date();
      const isExpired = game.turn_deadline !== null && now.getTime() > game.turn_deadline.getTime();

      if (isExpired) {
        return this.eliminateAndResolve(client, {
          game,
          players,
          eliminatedPlayer: player,
          reason: 'timeout',
          wordSequence: currentSequence,
        });
      }

      const validation = validateAnswer(currentSequence, params.rawAnswer, {
        rejectDuplicateWords: this.config.rejectDuplicateWords,
      });

      if (!validation.valid) {
        return this.eliminateAndResolve(client, {
          game,
          players,
          eliminatedPlayer: player,
          reason: 'wrong_answer',
          validationFailure: validation,
          wordSequence: currentSequence,
        });
      }

      const resolution = resolveNextTurn(
        players
          .filter((p) => p.turn_order !== null)
          .map((p) => ({
            id: p.id,
            turnOrder: p.turn_order!,
            status: p.status,
          })),
        game.current_turn
      );

      if (resolution.type !== 'continue') {
        const finishedGame = await finishGameState(client, game.id);
        const winnerPlayer =
          resolution.type === 'winner'
            ? players.find((p) => p.id === resolution.winner.id) ?? player
            : null;
        if (winnerPlayer) {
          await markPlayerWinner(client, winnerPlayer.id);
        }
        await recordGameResult(client, {
          gameId: game.id,
          chatId: game.chat_id,
          winnerId: winnerPlayer?.user_id ?? null,
          totalPlayers: players.length,
          finalWordCount: validation.updatedSequence.length,
        });

        if (winnerPlayer) {
          return {
            type: 'eliminated_winner',
            game: finishedGame,
            eliminatedPlayer: player,
            reason: 'wrong_answer',
            wordSequence: validation.updatedSequence,
            winner: winnerPlayer,
            totalPlayers: players.length,
          };
        }
        return {
          type: 'eliminated_no_winner',
          game: finishedGame,
          eliminatedPlayer: player,
          reason: 'wrong_answer',
          wordSequence: validation.updatedSequence,
          totalPlayers: players.length,
        };
      }

      const nextPlayer = players.find((p) => p.id === resolution.nextPlayer.id);
      if (!nextPlayer || nextPlayer.turn_order === null) {
        throw new Error('Failed to find next active player');
      }

      const updatedGame = await advanceTurnState(client, {
        gameId: game.id,
        nextTurnOrder: nextPlayer.turn_order,
        wordSequence: validation.updatedSequence,
        turnDurationSeconds: game.turn_duration_seconds,
      });

      return {
        type: 'valid',
        game: updatedGame,
        player,
        newWord: validation.newWord,
        wordSequence: validation.updatedSequence,
        nextPlayer,
      };
    });
  }

  private async eliminateAndResolve(
    client: Parameters<Parameters<typeof withTransaction>[1]>[0],
    params: {
      game: GameRow;
      players: GamePlayerWithUserRow[];
      eliminatedPlayer: GamePlayerWithUserRow;
      reason: 'wrong_answer' | 'timeout';
      validationFailure?: AnswerValidationFailure;
      wordSequence: string[];
    }
  ): Promise<SubmitAnswerOutcome> {
    await markPlayerEliminated(client, params.eliminatedPlayer.id, params.reason);

    const updatedPlayers = params.players.map((p) =>
      p.id === params.eliminatedPlayer.id ? { ...p, status: 'eliminated' as const } : p
    );

    const resolution = resolveNextTurn(
      updatedPlayers
        .filter((p) => p.turn_order !== null)
        .map((p) => ({
          id: p.id,
          turnOrder: p.turn_order!,
          status: p.status,
        })),
      params.game.current_turn ?? 0
    );

    if (resolution.type === 'continue') {
      const nextPlayer = updatedPlayers.find((p) => p.id === resolution.nextPlayer.id);
      if (!nextPlayer || nextPlayer.turn_order === null) {
        throw new Error('Failed to resolve next player after elimination');
      }
      const updatedGame = await advanceTurnState(client, {
        gameId: params.game.id,
        nextTurnOrder: nextPlayer.turn_order,
        wordSequence: params.wordSequence,
        turnDurationSeconds: params.game.turn_duration_seconds,
      });

      return {
        type: 'eliminated_continue',
        game: updatedGame,
        eliminatedPlayer: params.eliminatedPlayer,
        reason: params.reason,
        validationFailure: params.validationFailure,
        wordSequence: params.wordSequence,
        nextPlayer,
      };
    }

    const finishedGame = await finishGameState(client, params.game.id);

    if (resolution.type === 'winner') {
      const winner = updatedPlayers.find((p) => p.id === resolution.winner.id);
      if (!winner) {
        throw new Error('Failed to resolve winning player');
      }
      await markPlayerWinner(client, winner.id);
      await recordGameResult(client, {
        gameId: params.game.id,
        chatId: params.game.chat_id,
        winnerId: winner.user_id,
        totalPlayers: params.players.length,
        finalWordCount: params.wordSequence.length,
      });

      return {
        type: 'eliminated_winner',
        game: finishedGame,
        eliminatedPlayer: params.eliminatedPlayer,
        reason: params.reason,
        validationFailure: params.validationFailure,
        wordSequence: params.wordSequence,
        winner,
        totalPlayers: params.players.length,
      };
    }

    await recordGameResult(client, {
      gameId: params.game.id,
      chatId: params.game.chat_id,
      winnerId: null,
      totalPlayers: params.players.length,
      finalWordCount: params.wordSequence.length,
    });

    return {
      type: 'eliminated_no_winner',
      game: finishedGame,
      eliminatedPlayer: params.eliminatedPlayer,
      reason: params.reason,
      validationFailure: params.validationFailure,
      wordSequence: params.wordSequence,
      totalPlayers: params.players.length,
    };
  }
}

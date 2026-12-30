import type { Pool } from 'pg';
import { logger } from '../config/logger';
import { withTransaction } from '../db/pool';
import {
  listPlayersWithUsers,
  markPlayerEliminated,
  markPlayerWinner,
} from '../db/repositories/gamePlayerRepository';
import {
  advanceTurnState,
  findExpiredPlayingGames,
  findGameByIdForUpdate,
  findPlayingGamesCount,
  finishGameState,
} from '../db/repositories/gameRepository';
import { recordGameResult } from '../db/repositories/gameResultRepository';
import type { GamePlayerWithUserRow, GameRow } from '../db/types';
import { resolveNextTurn } from '../game/rules';

export type TimeoutOutcome =
  | {
      type: 'timeout_continue';
      game: GameRow;
      eliminatedPlayer: GamePlayerWithUserRow;
      wordSequence: string[];
      nextPlayer: GamePlayerWithUserRow;
    }
  | {
      type: 'timeout_winner';
      game: GameRow;
      eliminatedPlayer: GamePlayerWithUserRow;
      wordSequence: string[];
      winner: GamePlayerWithUserRow;
      totalPlayers: number;
    }
  | {
      type: 'timeout_no_winner';
      game: GameRow;
      eliminatedPlayer: GamePlayerWithUserRow | null;
      wordSequence: string[];
      totalPlayers: number;
    };

export class TimeoutService {
  constructor(private readonly pool: Pool) {}

  async getActivePlayingCount(): Promise<number> {
    return findPlayingGamesCount(this.pool);
  }

  async processExpiredGames(): Promise<TimeoutOutcome[]> {
    const expired = await findExpiredPlayingGames(this.pool, 25);
    const outcomes: TimeoutOutcome[] = [];

    for (const candidate of expired) {
      try {
        const outcome = await this.processSingleGameTimeout(candidate.id, candidate.turn_version);
        if (outcome) {
          outcomes.push(outcome);
        }
      } catch (err) {
        logger.error('Failed to process timeout for game', {
          gameId: candidate.id,
          error: err,
        });
      }
    }

    return outcomes;
  }

  private async processSingleGameTimeout(
    gameId: string,
    expectedTurnVersion: number
  ): Promise<TimeoutOutcome | null> {
    return withTransaction(this.pool, async (client) => {
      const game = await findGameByIdForUpdate(client, gameId);
      if (!game || game.status !== 'playing' || game.turn_version !== expectedTurnVersion) {
        // Turn already advanced or game ended concurrently
        return null;
      }

      if (game.turn_deadline === null) {
        return null;
      }

      const nowRes = await client.query<{ now: Date }>('SELECT NOW() AS now');
      const now = nowRes.rows[0]?.now ?? new Date();
      if (now.getTime() < game.turn_deadline.getTime()) {
        return null;
      }

      const players = await listPlayersWithUsers(client, game.id);
      const wordSequence = Array.isArray(game.word_sequence) ? game.word_sequence : [];
      const currentPlayer =
        game.current_turn !== null
          ? players.find((p) => p.turn_order === game.current_turn && p.status === 'active') ?? null
          : null;

      if (!currentPlayer) {
        const finishedGame = await finishGameState(client, game.id);
        await recordGameResult(client, {
          gameId: game.id,
          chatId: game.chat_id,
          winnerId: null,
          totalPlayers: players.length,
          finalWordCount: wordSequence.length,
        });
        return {
          type: 'timeout_no_winner',
          game: finishedGame,
          eliminatedPlayer: null,
          wordSequence,
          totalPlayers: players.length,
        };
      }

      await markPlayerEliminated(client, currentPlayer.id, 'timeout');
      const updatedPlayers = players.map((p) =>
        p.id === currentPlayer.id ? { ...p, status: 'eliminated' as const } : p
      );

      const resolution = resolveNextTurn(
        updatedPlayers
          .filter((p) => p.turn_order !== null)
          .map((p) => ({
            id: p.id,
            turnOrder: p.turn_order!,
            status: p.status,
          })),
        game.current_turn ?? 0
      );

      if (resolution.type === 'continue') {
        const nextPlayer = updatedPlayers.find((p) => p.id === resolution.nextPlayer.id);
        if (!nextPlayer || nextPlayer.turn_order === null) {
          throw new Error('Failed to resolve next player on timeout');
        }
        const updatedGame = await advanceTurnState(client, {
          gameId: game.id,
          nextTurnOrder: nextPlayer.turn_order,
          wordSequence,
          turnDurationSeconds: game.turn_duration_seconds,
        });
        return {
          type: 'timeout_continue',
          game: updatedGame,
          eliminatedPlayer: currentPlayer,
          wordSequence,
          nextPlayer,
        };
      }

      const finishedGame = await finishGameState(client, game.id);

      if (resolution.type === 'winner') {
        const winner = updatedPlayers.find((p) => p.id === resolution.winner.id);
        if (!winner) {
          throw new Error('Failed to resolve winner on timeout');
        }
        await markPlayerWinner(client, winner.id);
        await recordGameResult(client, {
          gameId: game.id,
          chatId: game.chat_id,
          winnerId: winner.user_id,
          totalPlayers: players.length,
          finalWordCount: wordSequence.length,
        });
        return {
          type: 'timeout_winner',
          game: finishedGame,
          eliminatedPlayer: currentPlayer,
          wordSequence,
          winner,
          totalPlayers: players.length,
        };
      }

      await recordGameResult(client, {
        gameId: game.id,
        chatId: game.chat_id,
        winnerId: null,
        totalPlayers: players.length,
        finalWordCount: wordSequence.length,
      });
      return {
        type: 'timeout_no_winner',
        game: finishedGame,
        eliminatedPlayer: currentPlayer,
        wordSequence,
        totalPlayers: players.length,
      };
    });
  }
}

import { afterAll, describe, expect, it } from 'vitest';
import { loadEnv } from '../../src/config/env';
import { createPool } from '../../src/db/pool';
import { claimUpdateId, releaseUpdateId } from '../../src/db/repositories/processedUpdateRepository';
import { GameError } from '../../src/services/errors';
import { GameService } from '../../src/services/gameService';
import { InviteService } from '../../src/services/inviteService';
import { LeaderboardService } from '../../src/services/leaderboardService';
import { TimeoutService } from '../../src/services/timeoutService';
import { TurnService } from '../../src/services/turnService';

const runDbTests = process.env.RUN_DB_TESTS === 'true';

describe.skipIf(!runDbTests)('Neon PostgreSQL integration flow', () => {
  const env = loadEnv();
  const pool = createPool(env.DATABASE_URL);
  const chatId = -900000000000 - Math.floor(Math.random() * 1_000_000);
  const host = { telegramId: 800000001, username: 'test_host', firstName: 'Host' };
  const player2 = { telegramId: 800000002, username: 'test_p2', firstName: 'Player2' };
  const player3 = { telegramId: 800000003, username: 'test_p3', firstName: 'Player3' };
  const testUpdateId = 999_000_000 + Math.floor(Math.random() * 1_000_000);

  const gameService = new GameService(pool, {
    botUsername: env.BOT_USERNAME,
    turnDurationSeconds: 15,
    minPlayers: 2,
    maxPlayers: 3,
    inviteTtlMinutes: 60,
    randomizeTurnOrder: false,
  });
  const inviteService = new InviteService(pool, env.BOT_USERNAME);
  const turnService = new TurnService(pool, { rejectDuplicateWords: true });
  const timeoutService = new TimeoutService(pool);
  const leaderboardService = new LeaderboardService(pool);

  afterAll(async () => {
    await pool.query('DELETE FROM games WHERE chat_id = $1', [String(chatId)]);
    await pool.query('DELETE FROM users WHERE telegram_id = ANY($1::bigint[])', [
      [String(host.telegramId), String(player2.telegramId), String(player3.telegramId)],
    ]);
    await releaseUpdateId(pool, testUpdateId);
    await pool.end();
  });

  it('executes full create -> invite -> start -> turn -> elimination -> winner -> leaderboard flow', async () => {
    // 1. Create game
    const lobby = await gameService.createGame({ chatId, chatTitle: 'Test Group', host });
    expect(lobby.players).toHaveLength(1);
    expect(lobby.game.invite_token).toBeTruthy();

    // 2. Prevent duplicate game in same group
    await expect(
      gameService.createGame({ chatId, chatTitle: 'Test Group', host })
    ).rejects.toMatchObject({ code: 'ACTIVE_GAME_EXISTS' });

    // 3. Join player 2 via invite link
    const invited = await inviteService.joinByInviteToken({
      token: lobby.game.invite_token!,
      user: player2,
    });
    expect(invited.lobby.players).toHaveLength(2);

    // 4. Reject duplicate join
    await expect(
      inviteService.joinByInviteToken({ token: lobby.game.invite_token!, user: player2 })
    ).rejects.toMatchObject({ code: 'ALREADY_JOINED' });

    // 5. Join player 3 in group, then reject 4th due to max_players=3
    await gameService.joinGameInChat({ chatId, user: player3 });
    await expect(
      gameService.joinGameInChat({
        chatId,
        user: { telegramId: 800000004, firstName: 'Extra' },
      })
    ).rejects.toMatchObject({ code: 'GAME_FULL' });

    // 6. Reject non-host start
    await expect(gameService.startGameInChat({ chatId, actor: player2 })).rejects.toBeInstanceOf(
      GameError
    );

    // 7. Start game (deterministic order: host -> player2 -> player3)
    const started = await gameService.startGameInChat({ chatId, actor: host });
    expect(started.currentPlayer.telegram_id).toBe(String(host.telegramId));

    // 8. Invite link must now be revoked
    await expect(
      inviteService.joinByInviteToken({
        token: lobby.game.invite_token!,
        user: { telegramId: 800000005, firstName: 'Late' },
      })
    ).rejects.toMatchObject({ code: 'INVITE_REVOKED' });

    // 9. Out-of-turn answer ignored
    const outOfTurn = await turnService.submitAnswer({
      chatId,
      user: player2,
      rawAnswer: 'Apple',
    });
    expect(outOfTurn).toEqual({ type: 'ignored', reason: 'not_your_turn' });

    // 10. Valid turn 1 (host: Apple)
    const t1 = await turnService.submitAnswer({ chatId, user: host, rawAnswer: 'Apple' });
    expect(t1.type).toBe('valid');

    // 11. Valid turn 2 (player2: Apple, Banana)
    const t2 = await turnService.submitAnswer({
      chatId,
      user: player2,
      rawAnswer: 'apple, Banana',
    });
    expect(t2.type).toBe('valid');

    // 12. Player3 submits wrong order -> eliminated, chain preserved, host next
    const t3 = await turnService.submitAnswer({
      chatId,
      user: player3,
      rawAnswer: 'Apple, Mango, Orange',
    });
    expect(t3.type).toBe('eliminated_continue');
    if (t3.type === 'eliminated_continue') {
      expect(t3.wordSequence).toEqual(['Apple', 'Banana']);
      expect(t3.nextPlayer.telegram_id).toBe(String(host.telegramId));
    }

    // 13. Force timeout on host -> player2 wins!
    await pool.query(
      `UPDATE games SET turn_deadline = NOW() - interval '2 seconds' WHERE id = $1`,
      [lobby.game.id]
    );
    const timeoutOutcomes = await timeoutService.processExpiredGames();
    const match = timeoutOutcomes.find((o) => o.game.id === lobby.game.id);
    expect(match?.type).toBe('timeout_winner');
    if (match?.type === 'timeout_winner') {
      expect(match.winner.telegram_id).toBe(String(player2.telegramId));
    }

    // 14. Leaderboard reflects player2 win
    const rankings = await leaderboardService.getRankings({ chatId, limit: 10 });
    expect(rankings[0]?.telegramId).toBe(String(player2.telegramId));
    expect(rankings[0]?.wins).toBe(1);

    // 15. Idempotent processed_updates claim
    expect(await claimUpdateId(pool, testUpdateId)).toBe(true);
    expect(await claimUpdateId(pool, testUpdateId)).toBe(false);
  }, 30_000);
});

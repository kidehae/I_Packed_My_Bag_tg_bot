import http from 'http';
import { loadEnv } from './config/env';
import { logger } from './config/logger';
import { runMigrations } from './db/migrate';
import { createPool } from './db/pool';
import {
  claimUpdateId,
  pruneOldUpdates,
  releaseUpdateId,
} from './db/repositories/processedUpdateRepository';
import {
  createBot,
  createTelegramNotifier,
  registerBotCommandsMenu,
  sendTimeoutNotification,
} from './bot/createBot';
import { createApiRouter } from './http/apiRouter';
import { createApp, WEBHOOK_PATH } from './http/createApp';
import { TimeoutScheduler } from './scheduler/timeoutScheduler';
import { GameService, gameServiceConfigFromEnv } from './services/gameService';
import { InviteService } from './services/inviteService';
import { LeaderboardService } from './services/leaderboardService';
import { TimeoutService } from './services/timeoutService';
import { TurnService } from './services/turnService';

async function main(): Promise<void> {
  const env = loadEnv();
  const pool = createPool(env.DATABASE_URL);

  // Verify database connectivity & ensure schema is up to date
  await pool.query('SELECT 1');
  logger.info('Connected to PostgreSQL database');
  const appliedMigrations = await runMigrations(pool);
  if (appliedMigrations.length > 0) {
    logger.info('Applied pending migrations on startup', { appliedMigrations });
  }

  // Clean up old processed update IDs opportunistically
  await pruneOldUpdates(pool, 7).catch((err) => {
    logger.warn('Could not prune old processed updates', { error: err });
  });

  const gameService = new GameService(pool, gameServiceConfigFromEnv(env));
  const inviteService = new InviteService(pool, env.BOT_USERNAME);
  const turnService = new TurnService(pool, {
    rejectDuplicateWords: env.REJECT_DUPLICATE_WORDS,
  });
  const timeoutService = new TimeoutService(pool);
  const leaderboardService = new LeaderboardService(pool);

  const bot = createBot({
    botToken: env.BOT_TOKEN,
    turnDurationSeconds: env.TURN_DURATION_SECONDS,
    miniAppUrl: env.MINI_APP_URL,
    gameService,
    inviteService,
    turnService,
    leaderboardService,
  });

  const apiRouter = createApiRouter({
    pool,
    botToken: env.BOT_TOKEN,
    botUsername: env.BOT_USERNAME,
    turnDurationSeconds: env.TURN_DURATION_SECONDS,
    miniAppUrl: env.MINI_APP_URL,
    gameService,
    inviteService,
    turnService,
    leaderboardService,
    notifier: createTelegramNotifier(bot, env.MINI_APP_URL),
  });

  await registerBotCommandsMenu(bot).catch((err) => {
    logger.warn('Could not register Telegram bot commands menu', { error: err });
  });

  const scheduler = new TimeoutScheduler(
    timeoutService,
    env.TIMEOUT_SWEEP_INTERVAL_MS,
    async (outcome) => {
      await sendTimeoutNotification(bot, outcome);
    }
  );

  // Recover any games whose turn deadlines expired while the server was down (FR-11, NFR-02)
  await scheduler.recoverOnStartup();
  scheduler.start();

  const app = createApp({
    webhookSecret: env.WEBHOOK_SECRET,
    corsOrigin: env.CORS_ORIGIN,
    apiRouter,
    handleUpdate: async (update) => {
      await bot.handleUpdate(update);
    },
    claimUpdateId: (updateId) => claimUpdateId(pool, updateId),
    releaseUpdateId: (updateId) => releaseUpdateId(pool, updateId),
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(env.PORT, () => resolve());
  });

  logger.info('HTTP server listening', {
    port: env.PORT,
    botMode: env.BOT_MODE,
    webhookPath: WEBHOOK_PATH,
    webhookProtected: Boolean(env.WEBHOOK_SECRET),
  });

  if (env.BOT_MODE === 'polling') {
    await bot.telegram.deleteWebhook({ drop_pending_updates: false });
    bot.launch().catch((err) => {
      logger.error('Telegram polling launch failed', { error: err });
      process.exitCode = 1;
    });
    logger.info('Bot started in long-polling mode (local development)');
  } else if (env.WEBHOOK_URL && env.WEBHOOK_SECRET) {
    const fullWebhookUrl = `${env.WEBHOOK_URL}${WEBHOOK_PATH}`;
    try {
      await bot.telegram.setWebhook(fullWebhookUrl, {
        secret_token: env.WEBHOOK_SECRET,
        drop_pending_updates: false,
      });
      logger.info('Telegram webhook registered', { url: fullWebhookUrl });
    } catch (err) {
      logger.warn('Could not auto-register Telegram webhook on startup', { error: err });
    }
  } else {
    logger.info('Webhook mode active; waiting for WEBHOOK_URL and WEBHOOK_SECRET to register');
  }

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info('Shutting down gracefully', { signal });

    scheduler.stop();
    if (env.BOT_MODE === 'polling') {
      bot.stop(signal);
    }

    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
    await pool.end();
    logger.info('Shutdown complete');
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((err) => {
  logger.error('Fatal startup error', { error: err });
  process.exit(1);
});

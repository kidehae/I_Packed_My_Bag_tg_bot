import { Telegraf } from 'telegraf';
import { loadEnv } from '../src/config/env';
import { WEBHOOK_PATH } from '../src/http/createApp';

async function main(): Promise<void> {
  const env = loadEnv();
  if (!env.WEBHOOK_URL) {
    throw new Error('WEBHOOK_URL must be set in .env before registering the webhook.');
  }
  if (!env.WEBHOOK_SECRET) {
    throw new Error('WEBHOOK_SECRET must be set in .env before registering the webhook.');
  }

  const bot = new Telegraf(env.BOT_TOKEN);
  const fullUrl = `${env.WEBHOOK_URL}${WEBHOOK_PATH}`;

  await bot.telegram.setWebhook(fullUrl, {
    secret_token: env.WEBHOOK_SECRET,
    drop_pending_updates: false,
  });

  const info = await bot.telegram.getWebhookInfo();
  console.log('Webhook registered successfully:', {
    url: info.url,
    pending_update_count: info.pending_update_count,
    last_error_message: info.last_error_message ?? null,
  });
}

main().catch((err) => {
  console.error('Failed to register webhook:', err instanceof Error ? err.message : err);
  process.exit(1);
});

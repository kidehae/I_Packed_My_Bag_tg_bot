# Backend Deployment Guide (Neon + Render + Telegram)

## 1. Telegram Bot Setup (`@BotFather`)
1. Create a bot or select your existing bot in `@BotFather`.
2. **Disable Group Privacy Mode** so the bot receives ordinary group text messages (player answers):
   - Send `/setprivacy` → pick your bot → choose **Disable**.
   - *(Alternatively, promote the bot to Admin in each game group.)*
3. Copy your `BOT_TOKEN` and `BOT_USERNAME` (without `@`).

## 2. Database Setup (Neon PostgreSQL)
1. Use your Neon pooled/direct PostgreSQL connection string as `DATABASE_URL` (`postgresql://...?sslmode=require`).
2. Migrations run automatically on server startup, or manually via:
   ```bash
   npm run migrate
   ```

## 3. Render Web Service Setup
1. Connect your GitHub repository to Render and create a **Web Service**.
2. Set **Root Directory** to `Backend`.
3. Configure commands:
   - **Build Command:** `npm install && npm run build`
   - **Start Command:** `npm start`
4. Set **Health Check Path** to `/health`.
5. Configure environment variables:
   - `NODE_ENV=production`
   - `BOT_MODE=webhook`
   - `BOT_TOKEN=<your_bot_token>`
   - `BOT_USERNAME=<your_bot_username>`
   - `DATABASE_URL=<your_neon_postgresql_url>`
   - `WEBHOOK_SECRET=<long_random_secret_string>`
   - `WEBHOOK_URL=https://<your-render-service>.onrender.com`
   - *(Optional)* `TURN_DURATION_SECONDS=15`, `MIN_PLAYERS=2`, `MAX_PLAYERS=10`, `INVITE_TTL_MINUTES=60`
6. Deploy. On startup, the service connects to Neon, runs migrations, recovers any active games, starts the timeout sweeper, and registers `POST /webhook/telegram` with Telegram.
7. To re-register or inspect the webhook manually:
   ```bash
   npm run webhook:set
   ```

> **Note on Render Free Tier:** Free services spin down after inactivity, which pauses the in-process timeout sweeper while sleeping. Active game states and deadlines are still preserved in Neon and recovered immediately on wake/restart. For reliable real-time 15-second turn timers, use an always-on instance.

## 4. Local Development (Long Polling)
If you want to test the bot locally without setting up a public HTTPS tunnel:
```bash
BOT_MODE=polling npm run dev
```
*(In PowerShell: `$env:BOT_MODE="polling"; npm run dev`)*

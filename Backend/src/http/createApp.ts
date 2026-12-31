import crypto from 'crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import type { Update } from 'telegraf/types';
import { logger } from '../config/logger';

export const TELEGRAM_SECRET_HEADER = 'x-telegram-bot-api-secret-token';
export const WEBHOOK_PATH = '/webhook/telegram';

export interface AppDependencies {
  webhookSecret?: string;
  corsOrigin?: string;
  apiRouter?: express.Router;
  handleUpdate: (update: Update) => Promise<void>;
  /**
   * Claims an update_id for idempotent processing (NFR-02).
   * Returns true if newly claimed, false if already seen (duplicate).
   */
  claimUpdateId: (updateId: number) => Promise<boolean>;
  /**
   * Releases an update_id if processing failed unexpectedly so Telegram retries can succeed.
   */
  releaseUpdateId: (updateId: number) => Promise<void>;
}

function timingSafeEqualsString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function isValidTelegramUpdate(body: unknown): body is Update {
  return (
    typeof body === 'object' &&
    body !== null &&
    !Array.isArray(body) &&
    'update_id' in body &&
    typeof (body as { update_id: unknown }).update_id === 'number' &&
    Number.isInteger((body as { update_id: number }).update_id)
  );
}

export function createApp(deps: AppDependencies): express.Express {
  const app = express();
  app.disable('x-powered-by');

  // CORS support for Web / Telegram Mini App frontend
  const allowedOrigin = deps.corsOrigin || '*';
  app.use((req: Request, res: Response, next: NextFunction) => {
    const requestOrigin = req.get('origin');
    if (allowedOrigin === '*') {
      res.setHeader('Access-Control-Allow-Origin', requestOrigin || '*');
    } else {
      const allowedList = allowedOrigin.split(',').map((o) => o.trim());
      if (requestOrigin && allowedList.includes(requestOrigin)) {
        res.setHeader('Access-Control-Allow-Origin', requestOrigin);
      }
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, X-Telegram-Init-Data, X-Web-Player-Id, X-Web-Player-Name, X-Web-Player-Username'
    );
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(express.json({ limit: '1mb' }));

  // Handle malformed JSON bodies cleanly with 400 Bad Request
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (
      err instanceof SyntaxError &&
      typeof (err as { status?: number }).status === 'number' &&
      (err as { status?: number }).status === 400
    ) {
      res.status(400).json({ error: 'Invalid JSON payload' });
      return;
    }
    next(err);
  });

  // SRS 5.1 Health Check
  app.get('/health', (_req: Request, res: Response) => {
    res.status(200).json({
      status: 'ok',
      service: 'packed-my-bag-bot',
    });
  });

  // Web & Telegram Mini App REST API
  if (deps.apiRouter) {
    app.use('/api', deps.apiRouter);
  }

  // SRS 5.2 Telegram Webhook
  app.post(WEBHOOK_PATH, async (req: Request, res: Response) => {
    if (deps.webhookSecret) {
      const incoming = req.get(TELEGRAM_SECRET_HEADER);
      if (!incoming || !timingSafeEqualsString(incoming, deps.webhookSecret)) {
        logger.warn('Rejected webhook request with invalid secret token');
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
    }

    if (!isValidTelegramUpdate(req.body)) {
      res.status(400).json({ error: 'Invalid Telegram update payload' });
      return;
    }

    const update = req.body;
    let claimed = false;

    try {
      claimed = await deps.claimUpdateId(update.update_id);
      if (!claimed) {
        logger.debug('Ignored duplicate Telegram update', { updateId: update.update_id });
        res.status(200).json({ ok: true, duplicate: true });
        return;
      }

      await deps.handleUpdate(update);
      res.status(200).json({ ok: true });
    } catch (err) {
      if (claimed) {
        await deps.releaseUpdateId(update.update_id).catch((releaseErr) => {
          logger.error('Failed to release update_id after error', {
            updateId: update.update_id,
            error: releaseErr,
          });
        });
      }
      logger.error('Failed to process Telegram webhook update', {
        updateId: update.update_id,
        error: err,
      });
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  app.use((_req: Request, res: Response) => {
    res.status(404).json({ error: 'Not found' });
  });

  return app;
}

import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp, TELEGRAM_SECRET_HEADER, WEBHOOK_PATH } from '../../src/http/createApp';

describe('HTTP server & Telegram webhook', () => {
  function setupApp(webhookSecret = 'super-secret-token') {
    const seen = new Set<number>();
    const handleUpdate = vi.fn(async () => undefined);
    const claimUpdateId = vi.fn(async (id: number) => {
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    });
    const releaseUpdateId = vi.fn(async (id: number) => {
      seen.delete(id);
    });

    const app = createApp({
      webhookSecret,
      handleUpdate,
      claimUpdateId,
      releaseUpdateId,
    });

    return { app, handleUpdate, claimUpdateId, releaseUpdateId };
  }

  it('responds 200 OK on GET /health', async () => {
    const { app } = setupApp();
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      status: 'ok',
      service: 'packed-my-bag-bot',
    });
  });

  it('rejects missing or invalid webhook secret with 401', async () => {
    const { app, handleUpdate } = setupApp('expected-secret');
    const missing = await request(app).post(WEBHOOK_PATH).send({ update_id: 1 });
    expect(missing.status).toBe(401);

    const wrong = await request(app)
      .post(WEBHOOK_PATH)
      .set(TELEGRAM_SECRET_HEADER, 'wrong-secret')
      .send({ update_id: 1 });
    expect(wrong.status).toBe(401);
    expect(handleUpdate).not.toHaveBeenCalled();
  });

  it('rejects invalid update payload with 400', async () => {
    const { app, handleUpdate } = setupApp('expected-secret');
    const res = await request(app)
      .post(WEBHOOK_PATH)
      .set(TELEGRAM_SECRET_HEADER, 'expected-secret')
      .send({ message: 'missing update_id' });
    expect(res.status).toBe(400);
    expect(handleUpdate).not.toHaveBeenCalled();
  });

  it('processes valid update once and deduplicates repeated update_id', async () => {
    const { app, handleUpdate } = setupApp('expected-secret');
    const payload = { update_id: 123456789, message: { text: '/newgame' } };

    const first = await request(app)
      .post(WEBHOOK_PATH)
      .set(TELEGRAM_SECRET_HEADER, 'expected-secret')
      .send(payload);
    expect(first.status).toBe(200);
    expect(first.body).toEqual({ ok: true });

    const duplicate = await request(app)
      .post(WEBHOOK_PATH)
      .set(TELEGRAM_SECRET_HEADER, 'expected-secret')
      .send(payload);
    expect(duplicate.status).toBe(200);
    expect(duplicate.body).toEqual({ ok: true, duplicate: true });

    expect(handleUpdate).toHaveBeenCalledTimes(1);
  });

  it('releases update_id if processing throws so Telegram retries can succeed', async () => {
    const { app, handleUpdate, releaseUpdateId } = setupApp('expected-secret');
    handleUpdate.mockRejectedValueOnce(new Error('transient DB error'));

    const payload = { update_id: 999 };
    const first = await request(app)
      .post(WEBHOOK_PATH)
      .set(TELEGRAM_SECRET_HEADER, 'expected-secret')
      .send(payload);
    expect(first.status).toBe(500);
    expect(releaseUpdateId).toHaveBeenCalledWith(999);

    const retry = await request(app)
      .post(WEBHOOK_PATH)
      .set(TELEGRAM_SECRET_HEADER, 'expected-secret')
      .send(payload);
    expect(retry.status).toBe(200);
    expect(handleUpdate).toHaveBeenCalledTimes(2);
  });
});

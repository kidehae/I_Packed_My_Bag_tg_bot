import { describe, expect, it } from 'vitest';
import { loadEnv } from '../../src/config/env';
import { buildInviteLink, extractInviteToken } from '../../src/services/inviteService';

describe('loadEnv', () => {
  const baseEnv = {
    BOT_TOKEN: '123456:ABCDEF',
    BOT_USERNAME: '@my_bag_bot',
    DATABASE_URL: 'postgresql://user:pass@ep-cool.neon.tech/neondb?sslmode=require',
  };

  it('normalizes bot username and applies defaults', () => {
    const env = loadEnv(baseEnv);
    expect(env.BOT_USERNAME).toBe('my_bag_bot');
    expect(env.TURN_DURATION_SECONDS).toBe(15);
    expect(env.MIN_PLAYERS).toBe(2);
    expect(env.MAX_PLAYERS).toBe(10);
    expect(env.PORT).toBe(3000);
  });

  it('requires WEBHOOK_SECRET in production webhook mode', () => {
    expect(() =>
      loadEnv({
        ...baseEnv,
        NODE_ENV: 'production',
        BOT_MODE: 'webhook',
      })
    ).toThrow(/WEBHOOK_SECRET/);
  });

  it('rejects MIN_PLAYERS greater than MAX_PLAYERS', () => {
    expect(() =>
      loadEnv({
        ...baseEnv,
        MIN_PLAYERS: '8',
        MAX_PLAYERS: '4',
      })
    ).toThrow(/MIN_PLAYERS/);
  });
});

describe('invite link helpers', () => {
  it('builds and extracts Telegram deep link invite tokens', () => {
    const link = buildInviteLink('@TestBagBot', 'abc_123-XYZ');
    expect(link).toBe('https://t.me/TestBagBot?start=join_abc_123-XYZ');
    expect(extractInviteToken('join_abc_123-XYZ')).toBe('abc_123-XYZ');
  });

  it('rejects malformed invite payloads', () => {
    expect(extractInviteToken(undefined)).toBeNull();
    expect(extractInviteToken('something_else')).toBeNull();
    expect(extractInviteToken('join_bad token!')).toBeNull();
    expect(extractInviteToken('join_')).toBeNull();
  });
});

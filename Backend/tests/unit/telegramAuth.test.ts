import crypto from 'crypto';
import { describe, expect, it } from 'vitest';
import { verifyTelegramInitData, webPlayerIdToBigInt } from '../../src/http/telegramAuth';
import { isTelegramGroupChatId } from '../../src/http/apiRouter';

function signInitData(botToken: string, user: { id: number; first_name: string; username?: string }) {
  const authDate = String(Math.floor(Date.now() / 1000));
  const params = new URLSearchParams({
    auth_date: authDate,
    query_id: 'AAHdF6IQAAAAAN0XohDhrOrc',
    user: JSON.stringify(user),
  });
  const pairs: string[] = [];
  for (const [k, v] of params.entries()) {
    pairs.push(`${k}=${v}`);
  }
  pairs.sort();
  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const hash = crypto.createHmac('sha256', secretKey).update(pairs.join('\n')).digest('hex');
  params.set('hash', hash);
  return params.toString();
}

describe('telegramAuth & web identity helpers', () => {
  const botToken = '123456:TEST_TOKEN_SECRET';

  it('verifies validly signed Telegram Mini App initData', () => {
    const initData = signInitData(botToken, {
      id: 42001,
      first_name: 'Alice',
      username: 'alice_tg',
    });
    const verified = verifyTelegramInitData(initData, botToken);
    expect(verified).toEqual({
      source: 'telegram',
      user: {
        telegramId: '42001',
        firstName: 'Alice',
        username: 'alice_tg',
      },
    });
  });

  it('rejects tampered Telegram initData', () => {
    const initData = signInitData(botToken, { id: 42001, first_name: 'Alice' });
    const tampered = initData.replace('Alice', 'Mallory');
    expect(verifyTelegramInitData(tampered, botToken)).toBeNull();
  });

  it('maps web guest IDs to deterministic negative BIGINTs outside Telegram range', () => {
    const a = webPlayerIdToBigInt('guest_abc');
    const b = webPlayerIdToBigInt('guest_abc');
    const c = webPlayerIdToBigInt('guest_xyz');
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(BigInt(a) < 0n).toBe(true);
  });

  it('distinguishes real Telegram group chat IDs from synthetic web chat IDs', () => {
    expect(isTelegramGroupChatId('-1001234567890')).toBe(true);
    expect(isTelegramGroupChatId('-987654321')).toBe(true);
    expect(isTelegramGroupChatId('-9000000000000123')).toBe(false);
  });
});

import crypto from 'crypto';
import type { Request } from 'express';
import type { TelegramUserInput } from '../services/gameService';

export const TELEGRAM_INIT_DATA_HEADER = 'x-telegram-init-data';
export const WEB_PLAYER_ID_HEADER = 'x-web-player-id';
export const WEB_PLAYER_NAME_HEADER = 'x-web-player-name';
export const WEB_PLAYER_USERNAME_HEADER = 'x-web-player-username';

export interface VerifiedWebIdentity {
  source: 'telegram' | 'web';
  user: TelegramUserInput;
}

interface ParsedTelegramUser {
  id: number;
  first_name: string;
  username?: string;
}

/**
 * Verifies Telegram Mini App initData using the official HMAC-SHA256 algorithm:
 * secret_key = HMAC_SHA256("WebAppData", botToken)
 * hash = HMAC_SHA256(secret_key, data_check_string)
 */
export function verifyTelegramInitData(
  initData: string,
  botToken: string,
  maxAgeSeconds = 86_400
): VerifiedWebIdentity | null {
  try {
    const params = new URLSearchParams(initData);
    const hash = params.get('hash');
    if (!hash) return null;

    const pairs: string[] = [];
    for (const [key, value] of params.entries()) {
      if (key === 'hash') continue;
      pairs.push(`${key}=${value}`);
    }
    pairs.sort();
    const dataCheckString = pairs.join('\n');

    const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
    const computedHash = crypto
      .createHmac('sha256', secretKey)
      .update(dataCheckString)
      .digest('hex');

    const hashBuf = Buffer.from(hash, 'hex');
    const computedBuf = Buffer.from(computedHash, 'hex');
    if (hashBuf.length !== computedBuf.length || !crypto.timingSafeEqual(hashBuf, computedBuf)) {
      return null;
    }

    const authDateStr = params.get('auth_date');
    if (authDateStr) {
      const authDate = Number(authDateStr);
      const nowSec = Math.floor(Date.now() / 1000);
      if (!Number.isFinite(authDate) || nowSec - authDate > maxAgeSeconds) {
        return null;
      }
    }

    const userJson = params.get('user');
    if (!userJson) return null;
    const rawUser = JSON.parse(userJson) as ParsedTelegramUser;
    if (!rawUser || typeof rawUser.id !== 'number' || !rawUser.first_name) {
      return null;
    }

    return {
      source: 'telegram',
      user: {
        telegramId: String(rawUser.id),
        firstName: rawUser.first_name.slice(0, 64),
        username: rawUser.username?.slice(0, 64) ?? null,
      },
    };
  } catch {
    return null;
  }
}

/**
 * Maps a browser guest ID into a deterministic negative BIGINT range
 * so it never collides with real positive Telegram user IDs.
 */
export function webPlayerIdToBigInt(rawId: string): string {
  const hash = crypto.createHash('sha256').update(`web_player:${rawId}`).digest();
  // Use 48 bits to stay well inside JS safe integer and PostgreSQL BIGINT ranges
  const num = hash.readUIntBE(0, 6) + 1;
  return String(-num);
}

/**
 * Resolves the caller identity from either Telegram Mini App initData (strictly verified)
 * or regular browser guest headers (for standalone web play).
 */
export function resolveRequestIdentity(
  req: Request,
  botToken: string
): { identity: VerifiedWebIdentity | null; invalidTelegramAuth: boolean } {
  const initData = req.get(TELEGRAM_INIT_DATA_HEADER)?.trim();
  if (initData) {
    const verified = verifyTelegramInitData(initData, botToken);
    if (!verified) {
      return { identity: null, invalidTelegramAuth: true };
    }
    return { identity: verified, invalidTelegramAuth: false };
  }

  const rawWebId = req.get(WEB_PLAYER_ID_HEADER)?.trim();
  const rawName = req.get(WEB_PLAYER_NAME_HEADER)?.trim();
  const rawUsername = req.get(WEB_PLAYER_USERNAME_HEADER)?.trim();

  if (rawWebId && rawName) {
    const safeName = rawName.slice(0, 48).trim();
    if (safeName.length > 0) {
      return {
        identity: {
          source: 'web',
          user: {
            telegramId: webPlayerIdToBigInt(rawWebId),
            firstName: safeName,
            username: rawUsername ? rawUsername.replace(/^@/, '').slice(0, 32) : null,
          },
        },
        invalidTelegramAuth: false,
      };
    }
  }

  return { identity: null, invalidTelegramAuth: false };
}

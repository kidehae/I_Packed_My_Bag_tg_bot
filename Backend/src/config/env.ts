import 'dotenv/config';
import { z } from 'zod';

const booleanString = (defaultValue: boolean) =>
  z
    .string()
    .optional()
    .transform((val) => {
      if (val === undefined || val.trim() === '') return defaultValue;
      const normalized = val.trim().toLowerCase();
      if (['true', '1', 'yes', 'on'].includes(normalized)) return true;
      if (['false', '0', 'no', 'off'].includes(normalized)) return false;
      throw new Error(`Invalid boolean value: ${val}`);
    });

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    BOT_TOKEN: z.string().min(1, 'BOT_TOKEN is required'),
    BOT_USERNAME: z
      .string()
      .min(1, 'BOT_USERNAME is required')
      .transform((val) => val.trim().replace(/^@/, '')),
    DATABASE_URL: z
      .string()
      .min(1, 'DATABASE_URL is required')
      .refine(
        (val) => val.startsWith('postgres://') || val.startsWith('postgresql://'),
        'DATABASE_URL must start with postgres:// or postgresql://'
      ),
    BOT_MODE: z.enum(['webhook', 'polling']).default('webhook'),
    WEBHOOK_SECRET: z.string().optional().transform((val) => val?.trim() || undefined),
    WEBHOOK_URL: z
      .string()
      .optional()
      .transform((val) => val?.trim().replace(/\/+$/, '') || undefined)
      .refine((val) => !val || /^https?:\/\/.+/.test(val), 'WEBHOOK_URL must be a valid HTTP(S) URL'),
    TURN_DURATION_SECONDS: z.coerce.number().int().min(5).max(120).default(15),
    MIN_PLAYERS: z.coerce.number().int().min(2).max(50).default(2),
    MAX_PLAYERS: z.coerce.number().int().min(2).max(50).default(10),
    INVITE_TTL_MINUTES: z.coerce.number().int().min(1).max(1440).default(60),
    TIMEOUT_SWEEP_INTERVAL_MS: z.coerce.number().int().min(250).max(10000).default(1000),
    RANDOMIZE_TURN_ORDER: booleanString(true),
    REJECT_DUPLICATE_WORDS: booleanString(true),
    CORS_ORIGIN: z.string().optional().transform((val) => val?.trim() || '*'),
    MINI_APP_URL: z
      .string()
      .optional()
      .transform((val) => val?.trim().replace(/\/+$/, '') || undefined)
      .refine((val) => !val || /^https:\/\/.+/.test(val), 'MINI_APP_URL must be an HTTPS URL'),
  })
  .superRefine((data, ctx) => {
    if (data.MIN_PLAYERS > data.MAX_PLAYERS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['MIN_PLAYERS'],
        message: 'MIN_PLAYERS must be less than or equal to MAX_PLAYERS',
      });
    }
    if (data.NODE_ENV === 'production' && data.BOT_MODE === 'webhook' && !data.WEBHOOK_SECRET) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['WEBHOOK_SECRET'],
        message: 'WEBHOOK_SECRET is required in production webhook mode',
      });
    }
  });

export type AppEnv = z.infer<typeof envSchema>;

export function loadEnv(raw: NodeJS.ProcessEnv = process.env): AppEnv {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }
  return result.data;
}

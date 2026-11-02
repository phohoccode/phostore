import { z } from 'zod';
import { config as loadDotenv } from 'dotenv';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const optionalString = z.preprocess(
  (value) => (value === '' ? undefined : value),
  z.string().optional(),
);
const optionalUrl = z.preprocess(
  (value) => (value === '' ? undefined : value),
  z.string().url().optional(),
);
const boolFromEnv = (fallback: boolean) =>
  z.preprocess((value) => {
    if (value === undefined || value === '') return fallback;
    if (typeof value === 'boolean') return value;
    if (value === 'true') return true;
    if (value === 'false') return false;
    return value;
  }, z.boolean());
const intFromEnv = (fallback: number) =>
  z.preprocess((value) => {
    if (value === undefined || value === '') return fallback;
    return Number(value);
  }, z.number().int().nonnegative());

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    APP_ENV: z.string().default('development'),
    INTEGRATION_MODE: z.enum(['live', 'offline']).default('live'),
    API_HOST: z.string().default('127.0.0.1'),
    DATABASE_URL: optionalUrl,
    SUPABASE_URL: optionalUrl,
    NEXT_PUBLIC_SUPABASE_URL: optionalUrl,
    SUPABASE_SERVICE_ROLE_KEY: optionalString,
    TELEGRAM_BOT_TOKEN: optionalString,
    TELEGRAM_WEBHOOK_SECRET: optionalString,
    TELEGRAM_UPDATE_MODE: z.enum(['polling', 'webhook']).default('polling'),
    TELEGRAM_WEBHOOK_URL: optionalUrl,
    SUMISTORE_BASE_URL: z.string().url().default('https://sumistore.me'),
    SUMISTORE_PARTNER_API_KEY: optionalString,
    SUMISTORE_REQUEST_TIMEOUT_MS: intFromEnv(10000),
    SUMISTORE_MAX_RETRIES: intFromEnv(0),
    SUMISTORE_MIN_INTERVAL_MS: intFromEnv(600),
    CATALOG_SYNC_INTERVAL_SECONDS: intFromEnv(0),
    CATALOG_SYNC_BATCH_SIZE: intFromEnv(100),
    CATALOG_SYNC_MAX_PAGES: intFromEnv(100),
    CATALOG_SYNC_TIMEOUT_MS: intFromEnv(120000),
    CATALOG_MAX_MISSING_BPS: intFromEnv(2000),
    SUPPLIER_DATA_MAX_AGE_SECONDS: intFromEnv(60),
    SUPPLIER_LOW_BALANCE_THRESHOLD_VND: intFromEnv(100000),
    MIN_GROSS_MARGIN_BPS: intFromEnv(1000),
    COST_INCREASE_HALT_BPS: intFromEnv(1000),
    PAYOS_BASE_URL: z.string().url().default('https://api-merchant.payos.vn'),
    PAYOS_CLIENT_ID: optionalString,
    PAYOS_API_KEY: optionalString,
    PAYOS_CHECKSUM_KEY: optionalString,
    PAYOS_WEBHOOK_URL: optionalUrl,
    PAYOS_REQUEST_TIMEOUT_MS: intFromEnv(10000),
    PAYOS_MAX_RETRIES: intFromEnv(0),
    FULFILLMENT_ENCRYPTION_KEY_BASE64: optionalString,
    FULFILLMENT_ENCRYPTION_KEY_VERSION: z.string().default('v1'),
    ADMIN_AUTH_SUBJECT_ALLOWLIST: z.string().default(''),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    SALES_MAINTENANCE: boolFromEnv(true),
    LIVE_READ_ONLY_CONSENT: boolFromEnv(false),
    LIVE_PURCHASE_ENABLED: boolFromEnv(false),
    SALES_ENABLED: boolFromEnv(false),
    BOT_POLLING_ENABLED: boolFromEnv(false),
    PAYMENT_LINK_TTL_SECONDS: intFromEnv(900),
    WORKER_LEASE_SECONDS: intFromEnv(60),
    WORKER_HEARTBEAT_SECONDS: intFromEnv(15),
    CUSTOMER_LINK_TTL_SECONDS: intFromEnv(300),
    API_PORT: intFromEnv(3001),
    READY_TIMEOUT_MS: intFromEnv(1500),
  })
  .superRefine((env, ctx) => {
    const bounds: [string, number, number, number][] = [
      ['SUMISTORE_MAX_RETRIES', env.SUMISTORE_MAX_RETRIES, 0, 5],
      ['SUMISTORE_MIN_INTERVAL_MS', env.SUMISTORE_MIN_INTERVAL_MS, 100, 60000],
      ['CATALOG_SYNC_BATCH_SIZE', env.CATALOG_SYNC_BATCH_SIZE, 1, 100],
      ['CATALOG_SYNC_MAX_PAGES', env.CATALOG_SYNC_MAX_PAGES, 1, 1000],
      ['CATALOG_SYNC_TIMEOUT_MS', env.CATALOG_SYNC_TIMEOUT_MS, 1000, 3600000],
      ['CATALOG_MAX_MISSING_BPS', env.CATALOG_MAX_MISSING_BPS, 0, 10000],
      ['MIN_GROSS_MARGIN_BPS', env.MIN_GROSS_MARGIN_BPS, 0, 10000],
    ];
    for (const [name, value, min, max] of bounds)
      if (value < min || value > max)
        ctx.addIssue({ code: 'custom', path: [name], message: `must be ${min}..${max}` });
    if (env.CATALOG_SYNC_INTERVAL_SECONDS !== 0 && env.CATALOG_SYNC_INTERVAL_SECONDS < 300)
      ctx.addIssue({
        code: 'custom',
        path: ['CATALOG_SYNC_INTERVAL_SECONDS'],
        message: 'must be 0 or >=300 seconds',
      });
    if (env.SALES_ENABLED || env.LIVE_PURCHASE_ENABLED)
      ctx.addIssue({
        code: 'custom',
        path: ['SALES_ENABLED'],
        message: 'P01 keeps live sales and purchase disabled',
      });
  });

export type AppEnv = z.infer<typeof envSchema>;
export function loadEnvFile(path?: string): void {
  let root = process.cwd();
  while (!existsSync(join(root, 'pnpm-workspace.yaml')) && dirname(root) !== root)
    root = dirname(root);
  const candidate = path ?? process.env.ENV_FILE ?? join(root, '.env');
  loadDotenv({ path: resolve(candidate), override: false });
}
export function parseEnv(input: NodeJS.ProcessEnv = process.env): AppEnv {
  const result = envSchema.safeParse(input);
  if (!result.success)
    throw new Error(
      `Invalid configuration: ${result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
    );
  return result.data;
}
export function presenceReport(
  input: NodeJS.ProcessEnv = process.env,
): Record<string, 'present' | 'missing'> {
  const names = [
    'DATABASE_URL',
    'SUPABASE_SERVICE_ROLE_KEY',
    'TELEGRAM_BOT_TOKEN',
    'SUMISTORE_PARTNER_API_KEY',
    'PAYOS_CLIENT_ID',
    'PAYOS_API_KEY',
    'PAYOS_CHECKSUM_KEY',
    'FULFILLMENT_ENCRYPTION_KEY_BASE64',
  ];
  return Object.fromEntries(names.map((name) => [name, input[name] ? 'present' : 'missing']));
}
export function requireReadOnlyConsent(env: AppEnv): void {
  if (!env.LIVE_READ_ONLY_CONSENT)
    throw new Error('Live read-only calls require LIVE_READ_ONLY_CONSENT=true');
}

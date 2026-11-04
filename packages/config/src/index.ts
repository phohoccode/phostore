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
    APP_ENV: z.enum(['development', 'test', 'production']).default('development'),
    INTEGRATION_MODE: z.enum(['live', 'offline']).default('live'),
    API_HOST: z.string().default('127.0.0.1'),
    DATABASE_URL: optionalUrl,
    ADMIN_API_ORIGIN: optionalUrl,
    INTERNAL_API_BASE_URL: optionalUrl,
    LOCAL_DATABASE_ALLOW_NONLOOPBACK: boolFromEnv(false),
    SUPABASE_URL: optionalUrl,
    NEXT_PUBLIC_SUPABASE_URL: optionalUrl,
    SUPABASE_SECRET_KEY: optionalString,
    SUPABASE_SERVICE_ROLE_KEY: optionalString,
    ADMIN_BOOTSTRAP_ENABLED: boolFromEnv(false),
    ADMIN_BOOTSTRAP_EMAIL: optionalString,
    ADMIN_BOOTSTRAP_PASSWORD: optionalString,
    ADMIN_BOOTSTRAP_INSTANCE_ID: optionalString,
    ADMIN_BOOTSTRAP_TIMEOUT_MS: intFromEnv(5000),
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
    PAYOS_LIVE_ENABLED: boolFromEnv(false),
    BOT_QR_CHECKOUT_ENABLED: boolFromEnv(false),
    PAYMENT_TEST_MODE: boolFromEnv(false),
    FULFILLMENT_ENCRYPTION_KEY_BASE64: optionalString,
    FULFILLMENT_ENCRYPTION_KEY_VERSION: z.string().default('v1'),
    ADMIN_AUTH_SUBJECT_ALLOWLIST: z.string().default(''),
    ADMIN_SESSION_ENCRYPTION_KEY_BASE64: optionalString,
    ADMIN_SESSION_TTL_SECONDS: intFromEnv(3600),
    ADMIN_SESSION_COOKIE_NAME: z
      .string()
      .regex(/^[A-Za-z0-9_]{1,64}$/)
      .default('sumistore_admin_sid'),
    ADMIN_SESSION_SECURE_COOKIE: boolFromEnv(true),
    ADMIN_ALLOWED_ORIGINS: z.string().default(''),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    SALES_MAINTENANCE: boolFromEnv(true),
    LIVE_READ_ONLY_CONSENT: boolFromEnv(false),
    LIVE_PURCHASE_ENABLED: boolFromEnv(false),
    SALES_ENABLED: boolFromEnv(false),
    BOT_POLLING_ENABLED: boolFromEnv(false),
    BOT_TEST_MODE: boolFromEnv(false),
    BOT_TEST_USER_IDS: z.string().default(''),
    BOT_CALLBACK_SECRET: optionalString,
    BOT_RATE_LIMIT_PER_MINUTE: intFromEnv(12),
    BOT_CATALOG_PAGE_SIZE: intFromEnv(6),
    BOT_LOW_STOCK_THRESHOLD: intFromEnv(5),
    STORE_DISPLAY_NAME: z.string().trim().min(1).max(80).default('Cửa hàng'),
    STORE_SUPPORT_TEXT: z.string().max(300).default('Thông tin hỗ trợ đang được cập nhật.'),
    STORE_TERMS_TEXT: optionalString,
    PAYMENT_LINK_TTL_SECONDS: intFromEnv(900),
    WORKER_LEASE_SECONDS: intFromEnv(60),
    WORKER_HEARTBEAT_SECONDS: intFromEnv(15),
    CUSTOMER_LINK_TTL_SECONDS: intFromEnv(300),
    API_PORT: intFromEnv(3001),
    READY_TIMEOUT_MS: intFromEnv(1500),
  })
  .superRefine((env, ctx) => {
    const bounds: [string, number, number, number][] = [
      ['BOT_RATE_LIMIT_PER_MINUTE', env.BOT_RATE_LIMIT_PER_MINUTE, 1, 60],
      ['BOT_CATALOG_PAGE_SIZE', env.BOT_CATALOG_PAGE_SIZE, 1, 20],
      ['BOT_LOW_STOCK_THRESHOLD', env.BOT_LOW_STOCK_THRESHOLD, 0, 10000],
      ['SUPPLIER_DATA_MAX_AGE_SECONDS', env.SUPPLIER_DATA_MAX_AGE_SECONDS, 1, 86400],
      ['SUMISTORE_MAX_RETRIES', env.SUMISTORE_MAX_RETRIES, 0, 5],
      ['SUMISTORE_MIN_INTERVAL_MS', env.SUMISTORE_MIN_INTERVAL_MS, 100, 60000],
      ['CATALOG_SYNC_BATCH_SIZE', env.CATALOG_SYNC_BATCH_SIZE, 1, 100],
      ['CATALOG_SYNC_MAX_PAGES', env.CATALOG_SYNC_MAX_PAGES, 1, 1000],
      ['CATALOG_SYNC_TIMEOUT_MS', env.CATALOG_SYNC_TIMEOUT_MS, 1000, 3600000],
      ['CATALOG_MAX_MISSING_BPS', env.CATALOG_MAX_MISSING_BPS, 0, 10000],
      ['MIN_GROSS_MARGIN_BPS', env.MIN_GROSS_MARGIN_BPS, 0, 10000],
      ['ADMIN_SESSION_TTL_SECONDS', env.ADMIN_SESSION_TTL_SECONDS, 60, 86400],
      ['ADMIN_BOOTSTRAP_TIMEOUT_MS', env.ADMIN_BOOTSTRAP_TIMEOUT_MS, 1000, 30000],
    ];
    for (const [name, value, min, max] of bounds)
      if (value < min || value > max)
        ctx.addIssue({ code: 'custom', path: [name], message: `must be ${min}..${max}` });
    if (env.BOT_TEST_USER_IDS && !/^[0-9]{1,16}(,[0-9]{1,16})*$/.test(env.BOT_TEST_USER_IDS))
      ctx.addIssue({
        code: 'custom',
        path: ['BOT_TEST_USER_IDS'],
        message: 'must be comma-separated Telegram user IDs',
      });
    if (
      env.BOT_POLLING_ENABLED &&
      (!env.BOT_TEST_MODE ||
        !env.BOT_TEST_USER_IDS ||
        !env.BOT_CALLBACK_SECRET ||
        env.BOT_CALLBACK_SECRET.length < 32)
    )
      ctx.addIssue({
        code: 'custom',
        path: ['BOT_POLLING_ENABLED'],
        message:
          'P03 requires test mode, allowlist and a callback secret of at least 32 characters',
      });
    if (env.CATALOG_SYNC_INTERVAL_SECONDS !== 0 && env.CATALOG_SYNC_INTERVAL_SECONDS < 300)
      ctx.addIssue({
        code: 'custom',
        path: ['CATALOG_SYNC_INTERVAL_SECONDS'],
        message: 'must be 0 or >=300 seconds',
      });
    if (env.NODE_ENV === 'production' && env.BOT_QR_CHECKOUT_ENABLED)
      ctx.addIssue({
        code: 'custom',
        path: ['BOT_QR_CHECKOUT_ENABLED'],
        message: 'P04_SYNTHETIC_QR_NOT_ALLOWED_IN_PRODUCTION',
      });
    if (env.PAYOS_LIVE_ENABLED)
      ctx.addIssue({
        code: 'custom',
        path: ['PAYOS_LIVE_ENABLED'],
        message: 'PLATFORM_COMPLIANCE_BLOCKED: P04 live payOS operations are disabled',
      });
    if (
      env.BOT_QR_CHECKOUT_ENABLED &&
      (!env.PAYMENT_TEST_MODE || !env.BOT_TEST_MODE || !env.BOT_TEST_USER_IDS)
    )
      ctx.addIssue({
        code: 'custom',
        path: ['BOT_QR_CHECKOUT_ENABLED'],
        message: 'P04 QR requires synthetic payment test mode and private user allowlist',
      });
    if (env.SALES_ENABLED || env.LIVE_PURCHASE_ENABLED)
      ctx.addIssue({
        code: 'custom',
        path: ['SALES_ENABLED'],
        message: 'P01 keeps live sales and purchase disabled',
      });
    if (env.ADMIN_BOOTSTRAP_ENABLED) {
      if (!env.DATABASE_URL) {
        ctx.addIssue({
          code: 'custom',
          path: ['ADMIN_BOOTSTRAP_ENABLED'],
          message: 'DATABASE_URL is required',
        });
      }
      if (!env.SUPABASE_URL || env.SUPABASE_URL === 'https://example.supabase.co') {
        ctx.addIssue({
          code: 'custom',
          path: ['SUPABASE_URL'],
          message: 'a real Supabase Auth URL is required',
        });
      }
      if (!env.SUPABASE_SECRET_KEY && !env.SUPABASE_SERVICE_ROLE_KEY) {
        ctx.addIssue({
          code: 'custom',
          path: ['SUPABASE_SECRET_KEY'],
          message: 'an Auth Admin secret is required',
        });
      }
      if (
        !env.ADMIN_BOOTSTRAP_EMAIL ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(env.ADMIN_BOOTSTRAP_EMAIL)
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['ADMIN_BOOTSTRAP_EMAIL'],
          message: 'a valid email is required',
        });
      }
      if (!env.ADMIN_BOOTSTRAP_PASSWORD || env.ADMIN_BOOTSTRAP_PASSWORD.length < 16) {
        ctx.addIssue({
          code: 'custom',
          path: ['ADMIN_BOOTSTRAP_PASSWORD'],
          message: 'must be at least 16 characters',
        });
      }
      if (
        !env.ADMIN_BOOTSTRAP_INSTANCE_ID ||
        !/^[A-Za-z0-9][A-Za-z0-9._-]{2,127}$/.test(env.ADMIN_BOOTSTRAP_INSTANCE_ID)
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['ADMIN_BOOTSTRAP_INSTANCE_ID'],
          message: 'a stable deployment identifier is required',
        });
      }
    }
    for (const name of ['SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_URL'] as const) {
      const value = env[name];
      if (!value) continue;
      try {
        const parsed = new URL(value);
        const local = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
        if (
          (!local && (parsed.protocol !== 'https:' || !parsed.hostname.endsWith('.supabase.co'))) ||
          parsed.username ||
          parsed.password ||
          (parsed.pathname !== '' && parsed.pathname !== '/') ||
          parsed.search ||
          parsed.hash
        ) {
          ctx.addIssue({
            code: 'custom',
            path: [name],
            message: 'must be the Supabase Auth project origin without a REST path or credentials',
          });
        }
      } catch {
        // URL syntax is already checked by zod; retain a field-specific issue
        // if this refinement is ever called with a non-string input.
        ctx.addIssue({ code: 'custom', path: [name], message: 'invalid Supabase Auth URL' });
      }
    }
    if (
      env.SUPABASE_URL &&
      env.NEXT_PUBLIC_SUPABASE_URL &&
      new URL(env.SUPABASE_URL).origin !== new URL(env.NEXT_PUBLIC_SUPABASE_URL).origin
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['NEXT_PUBLIC_SUPABASE_URL'],
        message: 'must use the same Supabase Auth project origin as SUPABASE_URL',
      });
    }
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
    'SUPABASE_SECRET_KEY',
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

import { z } from 'zod';
import { databaseTarget } from '@sumistore/database/pool';

export const API_V2_CONFIG = Symbol('API_V2_CONFIG');
const schema = z.object({
  APP_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_V2_HOST: z
    .string()
    .regex(/^(?:127\.0\.0\.1|0\.0\.0\.0|::1|localhost)$/)
    .default('127.0.0.1'),
  API_V2_PORT: z.coerce.number().int().min(1).max(65535).default(3002),
  API_V2_LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
  API_V2_DB_POOL_MAX: z.coerce.number().int().min(1).max(10).default(3),
  API_V2_DB_TIMEOUT_MS: z.coerce.number().int().min(100).max(5000).default(1500),
  API_V2_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(600).default(120),
  API_V2_STOCK_MAX_AGE_SECONDS: z.coerce.number().int().min(1).max(86400).default(60),
  API_V2_LOW_BALANCE_THRESHOLD_VND: z.coerce.number().int().min(0).safe().default(100000),
  API_V2_CATALOG_MIN_MARGIN_BPS: z.coerce.number().int().min(0).max(10000).default(1000),
  API_V2_CATALOG_COST_INCREASE_HALT_BPS: z.coerce.number().int().min(0).max(100000).default(1000),
  API_V2_ADMIN_WRITES_ENABLED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  API_V2_CUSTOMER_REFUNDS_ENABLED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  API_V2_ADMIN_WRITE_DATABASE_URL: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z.string().min(1).optional(),
  ),
  API_V2_CHECKOUT_ENABLED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  API_V2_CHECKOUT_DATABASE_URL: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z.string().min(1).optional(),
  ),
  API_V2_CHECKOUT_QUOTE_SECRET: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z.string().min(32).max(1024).optional(),
  ),
  API_V2_PAYMENT_ENABLED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  API_V2_PAYMENT_LIVE_ENABLED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  API_V2_PAYMENT_DATABASE_URL: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z.string().min(1).optional(),
  ),
  API_V2_PAYMENT_WEBHOOK_SECRET: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z.string().min(32).max(1024).optional(),
  ),
  API_V2_PAYOS_CLIENT_ID: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z
      .string()
      .min(1)
      .max(256)
      .regex(/^[A-Za-z0-9_-]+$/)
      .optional(),
  ),
  API_V2_FULFILLMENT_ENABLED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  API_V2_FULFILLMENT_LIVE_ENABLED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  API_V2_FULFILLMENT_SANDBOX_ENABLED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  API_V2_FUNDING_GATE_ENABLED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  API_V2_FUNDING_BUFFER_VND: z.coerce.number().int().min(0).safe().default(0),
  API_V2_FULFILLMENT_DATABASE_URL: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z.string().min(1).optional(),
  ),
  API_V2_FULFILLMENT_EVIDENCE_SECRET: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z.string().min(32).max(1024).optional(),
  ),
  API_V2_FULFILLMENT_ENCRYPTION_KEY: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z
      .string()
      .refine(
        (v) =>
          Buffer.from(v, 'base64').length === 32 &&
          Buffer.from(v, 'base64').toString('base64') === v,
      )
      .optional(),
  ),
  API_V2_FULFILLMENT_KEY_VERSION: z
    .string()
    .regex(/^[a-zA-Z0-9_-]{1,32}$/)
    .default('v2-f1'),
  API_V2_WORKER_ENABLED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  API_V2_WORKER_OWNER: z.enum(['V1', 'V2']).default('V1'),
  API_V2_WORKER_ID: z
    .string()
    .regex(/^[a-zA-Z0-9._-]{1,64}$/)
    .default('api-v2-worker'),
  API_V2_WORKER_LEASE_SECONDS: z.coerce.number().int().min(5).max(300).default(30),
  API_V2_WORKER_POLL_INTERVAL_MS: z.coerce.number().int().min(250).max(60000).default(5000),
  API_V2_WORKER_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(100).default(5),
  API_V2_WORKER_DATABASE_URL: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z.string().min(1).optional(),
  ),
  API_V2_LEGACY_LOGIC_ENABLED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  API_V2_LEGACY_DATABASE_URL: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z.string().min(1).optional(),
  ),
  API_V2_ADMIN_SUBJECT_ALLOWLIST: z
    .string()
    .max(10000)
    .default('')
    .transform((value) =>
      value
        .split(',')
        .map((id) => id.trim())
        .filter(Boolean),
    )
    .pipe(z.array(z.string().uuid())),
  API_V2_SUPABASE_URL: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z.string().url().optional(),
  ),
  // Public/publishable project API key is sufficient for GET /auth/v1/user.
  API_V2_SUPABASE_ANON_KEY: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z
      .string()
      .min(20)
      .max(8192)
      .regex(/^[A-Za-z0-9._~-]+$/)
      .optional(),
  ),
  DATABASE_URL: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z.string().min(1).optional(),
  ),
});
export type ApiV2Config = Readonly<z.infer<typeof schema>>;

/** Only allowlisted configuration is retained; diagnostics never interpolate env values. */
export function parseApiV2Config(input: NodeJS.ProcessEnv): ApiV2Config {
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw new Error('API_V2_CONFIG_INVALID');
  for (const connection of [
    parsed.data.DATABASE_URL,
    parsed.data.API_V2_ADMIN_WRITE_DATABASE_URL,
    parsed.data.API_V2_CHECKOUT_DATABASE_URL,
    parsed.data.API_V2_PAYMENT_DATABASE_URL,
    parsed.data.API_V2_FULFILLMENT_DATABASE_URL,
  ]) {
    if (!connection) continue;
    try {
      databaseTarget(connection, parsed.data.APP_ENV);
    } catch {
      throw new Error('API_V2_CONFIG_INVALID');
    }
  }
  if (parsed.data.API_V2_CHECKOUT_ENABLED) {
    if (
      !parsed.data.DATABASE_URL ||
      !parsed.data.API_V2_CHECKOUT_DATABASE_URL ||
      !parsed.data.API_V2_CHECKOUT_QUOTE_SECRET ||
      !parsed.data.API_V2_SUPABASE_URL ||
      !parsed.data.API_V2_SUPABASE_ANON_KEY
    )
      throw new Error('API_V2_CONFIG_INVALID');
    const read = new URL(parsed.data.DATABASE_URL);
    const write = new URL(parsed.data.API_V2_CHECKOUT_DATABASE_URL);
    if (
      read.username === write.username ||
      read.hostname !== write.hostname ||
      read.port !== write.port ||
      read.pathname !== write.pathname ||
      read.searchParams.get('options') !== write.searchParams.get('options') ||
      (parsed.data.API_V2_ADMIN_WRITE_DATABASE_URL &&
        new URL(parsed.data.API_V2_ADMIN_WRITE_DATABASE_URL).username === write.username)
    )
      throw new Error('API_V2_CONFIG_INVALID');
  }
  if (parsed.data.API_V2_PAYMENT_ENABLED) {
    if (
      !parsed.data.DATABASE_URL ||
      !parsed.data.API_V2_PAYMENT_DATABASE_URL ||
      !parsed.data.API_V2_PAYMENT_WEBHOOK_SECRET ||
      !parsed.data.API_V2_PAYOS_CLIENT_ID ||
      !parsed.data.API_V2_SUPABASE_URL ||
      !parsed.data.API_V2_SUPABASE_ANON_KEY
    )
      throw new Error('API_V2_CONFIG_INVALID');
    const read = new URL(parsed.data.DATABASE_URL);
    const payment = new URL(parsed.data.API_V2_PAYMENT_DATABASE_URL);
    const admin = parsed.data.API_V2_ADMIN_WRITE_DATABASE_URL
      ? new URL(parsed.data.API_V2_ADMIN_WRITE_DATABASE_URL)
      : undefined;
    const checkout = parsed.data.API_V2_CHECKOUT_DATABASE_URL
      ? new URL(parsed.data.API_V2_CHECKOUT_DATABASE_URL)
      : undefined;
    if (
      read.username === payment.username ||
      read.hostname !== payment.hostname ||
      read.port !== payment.port ||
      read.pathname !== payment.pathname ||
      read.searchParams.get('options') !== payment.searchParams.get('options') ||
      payment.username === admin?.username ||
      payment.username === checkout?.username
    )
      throw new Error('API_V2_CONFIG_INVALID');
  }
  // Live issuance needs a separately approved merchant/product/stock ownership cutover.
  // Phase 6 cannot turn money collection on via an environment toggle alone.
  if (parsed.data.API_V2_PAYMENT_LIVE_ENABLED) throw new Error('API_V2_CONFIG_INVALID');
  if (parsed.data.API_V2_FULFILLMENT_LIVE_ENABLED) throw new Error('API_V2_CONFIG_INVALID');
  if (
    parsed.data.API_V2_FULFILLMENT_SANDBOX_ENABLED &&
    !['development', 'test'].includes(parsed.data.APP_ENV)
  )
    throw new Error('API_V2_CONFIG_INVALID');
  if (parsed.data.API_V2_FUNDING_GATE_ENABLED && !parsed.data.API_V2_FULFILLMENT_ENABLED)
    throw new Error('API_V2_CONFIG_INVALID');
  if (parsed.data.API_V2_FULFILLMENT_ENABLED) {
    if (
      !parsed.data.DATABASE_URL ||
      !parsed.data.API_V2_FULFILLMENT_DATABASE_URL ||
      !parsed.data.API_V2_FULFILLMENT_EVIDENCE_SECRET ||
      !parsed.data.API_V2_FULFILLMENT_ENCRYPTION_KEY ||
      !parsed.data.API_V2_SUPABASE_URL ||
      !parsed.data.API_V2_SUPABASE_ANON_KEY
    )
      throw new Error('API_V2_CONFIG_INVALID');
    if (
      parsed.data.API_V2_FULFILLMENT_EVIDENCE_SECRET ===
        parsed.data.API_V2_PAYMENT_WEBHOOK_SECRET ||
      parsed.data.API_V2_FULFILLMENT_EVIDENCE_SECRET === parsed.data.API_V2_CHECKOUT_QUOTE_SECRET
    )
      throw new Error('API_V2_CONFIG_INVALID');
    const read = new URL(parsed.data.DATABASE_URL),
      fulfillment = new URL(parsed.data.API_V2_FULFILLMENT_DATABASE_URL);
    const used = [
      parsed.data.API_V2_ADMIN_WRITE_DATABASE_URL,
      parsed.data.API_V2_CHECKOUT_DATABASE_URL,
      parsed.data.API_V2_PAYMENT_DATABASE_URL,
    ]
      .filter(Boolean)
      .map((v) => new URL(v!));
    if (
      read.username === fulfillment.username ||
      read.hostname !== fulfillment.hostname ||
      read.port !== fulfillment.port ||
      read.pathname !== fulfillment.pathname ||
      read.searchParams.get('options') !== fulfillment.searchParams.get('options') ||
      used.some((u) => u.username === fulfillment.username)
    )
      throw new Error('API_V2_CONFIG_INVALID');
  }
  if (parsed.data.API_V2_FULFILLMENT_SANDBOX_ENABLED && !parsed.data.API_V2_FULFILLMENT_ENABLED)
    throw new Error('API_V2_CONFIG_INVALID');
  if (parsed.data.API_V2_WORKER_ENABLED) {
    if (
      parsed.data.API_V2_WORKER_OWNER !== 'V2' ||
      !parsed.data.DATABASE_URL ||
      !parsed.data.API_V2_WORKER_DATABASE_URL
    )
      throw new Error('API_V2_CONFIG_INVALID');
    const read = new URL(parsed.data.DATABASE_URL);
    const worker = new URL(parsed.data.API_V2_WORKER_DATABASE_URL);
    if (
      read.username === worker.username ||
      read.hostname !== worker.hostname ||
      read.port !== worker.port ||
      read.pathname !== worker.pathname ||
      read.searchParams.get('options') !== worker.searchParams.get('options')
    )
      throw new Error('API_V2_CONFIG_INVALID');
    if (
      parsed.data.API_V2_WORKER_POLL_INTERVAL_MS >=
      parsed.data.API_V2_WORKER_LEASE_SECONDS * 1000
    )
      throw new Error('API_V2_CONFIG_INVALID');
  }
  if (parsed.data.API_V2_LEGACY_LOGIC_ENABLED) {
    if (!parsed.data.API_V2_LEGACY_DATABASE_URL) throw new Error('API_V2_CONFIG_INVALID');
    const read = parsed.data.DATABASE_URL ? new URL(parsed.data.DATABASE_URL) : undefined;
    const legacy = new URL(parsed.data.API_V2_LEGACY_DATABASE_URL);
    if (
      read &&
      read.username === legacy.username &&
      read.hostname === legacy.hostname &&
      read.port === legacy.port &&
      read.pathname === legacy.pathname
    )
      throw new Error('API_V2_CONFIG_INVALID');
  }
  if (parsed.data.API_V2_ADMIN_WRITES_ENABLED) {
    if (!parsed.data.DATABASE_URL || !parsed.data.API_V2_ADMIN_WRITE_DATABASE_URL)
      throw new Error('API_V2_CONFIG_INVALID');
    const read = new URL(parsed.data.DATABASE_URL);
    const write = new URL(parsed.data.API_V2_ADMIN_WRITE_DATABASE_URL);
    if (
      read.username === write.username ||
      read.hostname !== write.hostname ||
      read.port !== write.port ||
      read.pathname !== write.pathname ||
      read.searchParams.get('options') !== write.searchParams.get('options')
    )
      throw new Error('API_V2_CONFIG_INVALID');
  }
  if (parsed.data.API_V2_CUSTOMER_REFUNDS_ENABLED) {
    if (
      !parsed.data.API_V2_ADMIN_WRITES_ENABLED ||
      !parsed.data.DATABASE_URL ||
      !parsed.data.API_V2_ADMIN_WRITE_DATABASE_URL
    )
      throw new Error('API_V2_CONFIG_INVALID');
    const read = new URL(parsed.data.DATABASE_URL);
    const writer = new URL(parsed.data.API_V2_ADMIN_WRITE_DATABASE_URL);
    if (
      read.username === writer.username ||
      read.hostname !== writer.hostname ||
      read.port !== writer.port ||
      read.pathname !== writer.pathname ||
      read.searchParams.get('options') !== writer.searchParams.get('options')
    )
      throw new Error('API_V2_CONFIG_INVALID');
  }
  if (parsed.data.API_V2_SUPABASE_URL) {
    const url = new URL(parsed.data.API_V2_SUPABASE_URL);
    if (
      url.protocol !== 'https:' ||
      !/^[a-z0-9-]+\.supabase\.co$/.test(url.hostname) ||
      url.username ||
      url.password ||
      url.port ||
      url.pathname !== '/' ||
      url.search ||
      url.hash
    )
      throw new Error('API_V2_CONFIG_INVALID');
  }
  return Object.freeze(parsed.data);
}

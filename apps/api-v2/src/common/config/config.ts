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
  if (parsed.data.DATABASE_URL) {
    try {
      databaseTarget(parsed.data.DATABASE_URL, parsed.data.APP_ENV);
    } catch {
      throw new Error('API_V2_CONFIG_INVALID');
    }
  }
  return Object.freeze(parsed.data);
}

import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';
import { performance } from 'node:perf_hooks';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { catalogRateSourceHeader, verifyCatalogRateSource } from '@sumistore/config';
import { z } from 'zod';
import type { CacheService } from './cache-service.js';

const defaultLimits = {
  'catalog-search': 60,
  'checkout-quote': 20,
  'checkout-create': 10,
  'wallet-topup-create': 5,
  'admin-read': 120,
  'admin-write': 30,
} as const;
export type RateLimitPolicyName = keyof typeof defaultLimits;
type Policy = { limit: number; windowSeconds: number };
type Config = {
  enabled: boolean;
  enforce: ReadonlySet<RateLimitPolicyName>;
  secret: string;
  environment: string;
  namespace: string;
  policies: Record<RateLimitPolicyName, Policy>;
};
const policyNames = z.enum(Object.keys(defaultLimits) as RateLimitPolicyName[]);
const policyOverrides = z.partialRecord(
  policyNames,
  z
    .object({
      limit: z.number().int().min(1).max(10_000),
      windowSeconds: z.number().int().min(1).max(3600),
    })
    .strict(),
);

export function parseRateLimitConfig(input: {
  enabled: boolean;
  mode: 'observe' | 'enforce';
  environment: string;
  namespace: string;
  secret?: string | undefined;
  enforceGroups: string;
  policiesJson?: string | undefined;
}): Config {
  const names = policyNames.options;
  const groups = new Set<RateLimitPolicyName>();
  let overrides: z.infer<typeof policyOverrides> = {};
  if (input.enabled) {
    if (!input.secret || input.secret.length < 32) throw new Error('RATE_LIMIT_KEY_SECRET_INVALID');
    try {
      overrides = policyOverrides.parse(JSON.parse(input.policiesJson ?? '{}') as unknown);
      for (const group of input.enforceGroups
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean)) {
        const name = policyNames.parse(group);
        if (input.mode === 'enforce') groups.add(name);
      }
    } catch {
      throw new Error('RATE_LIMIT_CONFIG_INVALID');
    }
  }
  const policies = Object.fromEntries(
    names.map((name) => [
      name,
      overrides[name] ?? { limit: defaultLimits[name], windowSeconds: 60 },
    ]),
  ) as Config['policies'];
  return { ...input, secret: input.secret ?? '', enforce: groups, policies };
}

function canonicalIp(address: string | undefined): string | undefined {
  if (!address || address.includes('%')) return undefined;
  if (isIP(address) === 4) return address;
  if (isIP(address) !== 6) return undefined;
  const ip = new URL(`http://[${address}]/`).hostname.slice(1, -1);
  const mapped = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(ip);
  if (!mapped) return ip;
  const a = parseInt(mapped[1]!, 16);
  const b = parseInt(mapped[2]!, 16);
  return [a >> 8, a & 255, b >> 8, b & 255].join('.');
}

function ipBucket(ip: string) {
  if (isIP(ip) === 4) return ip;
  const [head, tail] = ip.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  return (
    [...left, ...Array<string>(8 - left.length - right.length).fill('0'), ...right]
      .slice(0, 4)
      .join(':') + '::/64'
  );
}

const emptyMetrics = () => ({
  rate_limit_allowed_total: 0,
  rate_limit_blocked_total: 0,
  rate_limit_would_block_total: 0,
  rate_limit_redis_error_total: 0,
  rate_limit_unattributed_total: 0,
  rate_limit_local_fallback_total: 0,
  redis_elapsed_ms_total: 0,
  redis_elapsed_ms_max: 0,
  redis_attempt_total: 0,
  redis_le_1ms: 0,
  redis_le_5ms: 0,
  redis_le_10ms: 0,
  redis_le_25ms: 0,
  redis_le_40ms: 0,
});
type Metrics = ReturnType<typeof emptyMetrics>;
type Limited = { policy: Policy; retryAfter: number };

export class RateLimitRejection extends Error {
  constructor(readonly limit: Limited) {
    super('RATE_LIMIT_EXCEEDED');
  }
}

export class RateLimitService {
  private readonly counters = new Map<RateLimitPolicyName, Metrics>();
  private readonly fallback = new Map<string, { count: number; until: number }>();
  private readonly timer: ReturnType<typeof setInterval> | undefined;

  constructor(
    private readonly cache: Pick<CacheService, 'consumeRateLimit'>,
    private readonly config: Config,
    logger?: { info(fields: Record<string, string | number>, message: string): void },
  ) {
    if (config.enabled && logger) {
      this.timer = setInterval(() => {
        for (const [policy, fields] of this.counters) {
          const mode = config.enforce.has(policy) ? 'enforce' : 'observe';
          logger.info({ event: 'rate_limit.metrics', policy, mode, ...fields }, 'rate limit metrics');
        }
        this.counters.clear();
      }, 60_000);
      this.timer.unref();
    }
  }

  close() {
    clearInterval(this.timer);
  }

  catalogSource(request: FastifyRequest) {
    return (
      canonicalIp(
        verifyCatalogRateSource(request.headers[catalogRateSourceHeader], this.config.secret),
      ) ?? (this.config.environment === 'production' ? undefined : canonicalIp(request.ip))
    );
  }

  admission(name: 'checkout-create' | 'wallet-topup-create', customerId: string) {
    return async () => {
      const limited = await this.check(name, customerId);
      if (limited) throw new RateLimitRejection(limited);
    };
  }

  async check(
    name: RateLimitPolicyName,
    principal: string | undefined,
  ): Promise<Limited | undefined> {
    if (!this.config.enabled) return undefined;
    const metrics = this.counters.get(name) ?? emptyMetrics();
    this.counters.set(name, metrics);
    if (!principal) {
      metrics.rate_limit_unattributed_total++;
      metrics.rate_limit_allowed_total++;
      return undefined;
    }
    const policy = this.config.policies[name];
    const identity = name === 'catalog-search' ? ipBucket(principal) : principal.toLowerCase();
    const digest = createHmac('sha256', this.config.secret)
      .update(JSON.stringify(['phostore:rate-limit:v1', this.config.namespace, name, identity]))
      .digest('hex');
    const start = performance.now();
    let result = await this.cache.consumeRateLimit(
      `${this.config.namespace}:${name}`,
      digest,
      policy.windowSeconds,
    );
    const duration = Math.round((performance.now() - start) * 100) / 100;
    metrics.redis_attempt_total++;
    metrics.redis_elapsed_ms_total += duration;
    metrics.redis_elapsed_ms_max = Math.max(metrics.redis_elapsed_ms_max, duration);
    if (duration <= 1) metrics.redis_le_1ms++;
    if (duration <= 5) metrics.redis_le_5ms++;
    if (duration <= 10) metrics.redis_le_10ms++;
    if (duration <= 25) metrics.redis_le_25ms++;
    if (duration <= 40) metrics.redis_le_40ms++;
    const enforce = this.config.enforce.has(name);
    if (!result) {
      metrics.rate_limit_redis_error_total++;
      if (enforce && (name === 'admin-read' || name === 'admin-write')) {
        metrics.rate_limit_local_fallback_total++;
        result = this.localCounter(digest, policy.windowSeconds);
      }
    }
    if (result && result.count > policy.limit) {
      if (enforce) {
        metrics.rate_limit_blocked_total++;
        return { policy, retryAfter: result.ttlSeconds };
      }
      metrics.rate_limit_would_block_total++;
    }
    metrics.rate_limit_allowed_total++;
    return undefined;
  }

  private localCounter(key: string, windowSeconds: number) {
    const now = Date.now();
    let bucket = this.fallback.get(key);
    if (!bucket || bucket.until <= now) {
      if (this.fallback.size >= 4096) {
        for (const [id, old] of this.fallback) if (old.until <= now) this.fallback.delete(id);
        if (this.fallback.size >= 4096 && !this.fallback.has(key)) return undefined;
      }
      bucket = { count: 0, until: now + windowSeconds * 1000 };
      this.fallback.set(key, bucket);
    }
    return {
      count: ++bucket.count,
      ttlSeconds: Math.max(1, Math.ceil((bucket.until - now) / 1000)),
    };
  }
}

export function sendRateLimit(request: FastifyRequest, reply: FastifyReply, limited: Limited) {
  return reply
    .code(429)
    .header('Cache-Control', 'no-store')
    .header('Retry-After', String(limited.retryAfter))
    .header('RateLimit-Limit', String(limited.policy.limit))
    .header('RateLimit-Remaining', '0')
    .header('RateLimit-Reset', String(limited.retryAfter))
    .send({
      error: {
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Bạn gửi quá nhiều yêu cầu. Vui lòng thử lại sau.',
        retryAfterSeconds: limited.retryAfter,
      },
      requestId: request.id,
    });
}

const exemptAdminPaths = new Set([
  '/admin/status',
  '/admin/payments/health',
  '/admin/payments/:id',
  '/admin/fulfillment/health',
  '/admin/fulfillment/metrics',
  '/admin/wallet/orders/:id/refund',
  '/admin/order-resolutions/:id/:action',
  '/admin/suppliers/vuavia/reconciliation/:orderId/reference',
]);
export function adminRatePolicy(
  request: Pick<FastifyRequest, 'method' | 'routeOptions'>,
): RateLimitPolicyName | undefined {
  if (exemptAdminPaths.has(request.routeOptions.url ?? '')) return undefined;
  if (request.method === 'GET') return 'admin-read';
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method)) return 'admin-write';
  return undefined;
}

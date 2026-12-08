import Fastify, {
  LogController,
  type FastifyBaseLogger,
  type FastifyInstance,
  type FastifyRequest,
} from 'fastify';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import pino from 'pino';

import {
  createPerformanceTrace,
  runWithPerformanceTrace,
  performanceSummary,
  type PerformanceTrace,
} from '@sumistore/config';
import type { FulfillmentReadRepository } from '@sumistore/fulfillment';
import type { AdminReadRepository } from './admin-read-model.js';
import type {
  AdminSettingsDto,
  AdminSettingsPatch,
  PublicWebsiteMaintenanceDto,
} from '@sumistore/contracts';
import type { OrderResolutionService } from './order-resolution.js';
import type {
  CanbosoReadService,
  VuaviaReadService,
  NghienaiReadService,
  LehaiReadService,
} from '@sumistore/catalog';
import { registerHealthRoutes } from './health-routes.js';
import { registerAdminRoutes } from './admin-routes.js';
import { registerCustomerRoutes } from './customer-routes.js';
import { registerPublicRoutes } from './public-routes.js';
import { registerPublicAnnouncementRoutes } from './announcements-routes.js';
import { registerPublicDiscountRoutes } from './discount-routes.js';
import type { DiscountService } from '@sumistore/payments';
import { registerCheckoutRoutes } from './checkout-routes.js';
import { requestIdSchema } from './server-shared.js';
import type { BotContentService } from './bot-content-routes.js';
import { registerPublicCatalogRoutes, type CatalogApi } from './catalog-routes.js';
import type { PaymentEngine } from '@sumistore/payments';
import { createCustomerDashboard, type CustomerDashboard } from './customer-dashboard.js';
import type { AnnouncementService } from './announcements.js';
import type { RateLimitService } from './rate-limit-service.js';

export type AdminIdentity = { subject: string; role: 'admin' | 'owner' };
export type AdminVerification = AdminIdentity | { denied: 'FORBIDDEN' | 'UNAVAILABLE' } | null;
export type CustomerIdentity = { customerId: string; subject: string; email: string | null };
export type CustomerVerification =
  CustomerIdentity | { denied: 'FORBIDDEN' | 'UNAVAILABLE' } | null;
declare module 'fastify' {
  interface FastifyRequest {
    adminIdentity: AdminIdentity | null;
    customerIdentity: CustomerIdentity | null;
  }
}
export type ApiOptions = {
  botContent?: BotContentService;
  databaseUrl?: string;
  readyTimeoutMs?: number;
  checkDatabase?: () => Promise<void>;
  telegramSecret?: string;
  verifyAdmin?: (request: FastifyRequest) => Promise<AdminVerification>;
  verifyCustomer?: (request: FastifyRequest) => Promise<CustomerVerification>;
  logger?: FastifyBaseLogger;
  catalog?: CatalogApi | undefined;
  payments?: PaymentEngine;
  fulfillment?: FulfillmentReadRepository;
  adminRead?: AdminReadRepository;
  adminSettings?: () => AdminSettingsDto | Promise<AdminSettingsDto>;
  updateAdminSettings?: (patch: AdminSettingsPatch, subject: string) => Promise<AdminSettingsDto>;
  readWebsiteMaintenance?: () => Promise<PublicWebsiteMaintenanceDto>;
  orderResolution?: OrderResolutionService;
  /** Reuse the canonical runtime pool; the API must not silently create a second DB target. */
  databasePool?: Pick<Pool, 'query' | 'connect'>;
  customerDashboard?: CustomerDashboard;
  canbosoRead?: CanbosoReadService;
  vuaviaRead?: VuaviaReadService;
  nghienaiRead?: NghienaiReadService;
  lehaiRead?: LehaiReadService;
  announcements?: AnnouncementService;
  discounts?: DiscountService;
  rateLimit?: RateLimitService;
};

export const LOG_REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-partner-api-key"]',
  'req.headers["x-api-key"]',
  'req.headers["x-phostore-catalog-source"]',
  'deliveredItems',
  'req.headers["x-telegram-bot-api-secret-token"]',
  'body',
  'req.body',
  'res.body',
  'password',
  'token',
  'apiKey',
  'checksumKey',
  'ciphertext',
  'fulfillment',
  'databaseUrl',
];

export function createApi(options: ApiOptions = {}): FastifyInstance {
  const timeoutMs = options.readyTimeoutMs ?? 1000;
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 10000) {
    throw new Error('readiness timeout must be 1..10000 milliseconds');
  }
  const commonOptions = {
    logController: new LogController({ disableRequestLogging: true }),
    bodyLimit: 64 * 1024,
    // Trust only loopback and private/Docker bridge proxies so X-Forwarded-For cannot be spoofed directly.
    trustProxy: ['loopback', 'linklocal', 'uniquelocal'],
    genReqId: (request: { headers: Record<string, unknown> }) => {
      const parsed = requestIdSchema.safeParse(request.headers['x-request-id']);
      return parsed.success ? parsed.data : randomUUID();
    },
  };
  const logger: FastifyBaseLogger =
    options.logger ?? pino({ level: 'info', redact: LOG_REDACT_PATHS });
  const app = Fastify({ ...commonOptions, loggerInstance: logger });
  const requestStartedAt = new WeakMap<object, bigint>();
  const requestTraces = new WeakMap<object, PerformanceTrace>();
  app.addHook('onRequest', (request, _reply, done) => {
    const trace = createPerformanceTrace(request.id);
    requestTraces.set(request, trace);
    runWithPerformanceTrace(trace, done);
  });
  // Provider webhooks are authenticated cryptographically, but a bounded per-IP
  // guard prevents unauthenticated bodies from consuming all verification/DB work.
  const webhookWindows = new Map<string, { startedAt: number; count: number }>();
  const webhookWindowMs = 60_000;
  const webhookMaxPerWindow = 120;
  let webhookCleanupAfter = 0;
  app.addHook('onRequest', async (request, reply) => {
    requestStartedAt.set(request, process.hrtime.bigint());
    if (request.method !== 'POST' || request.raw.url?.split('?')[0] !== '/webhooks/payos') return;
    const now = Date.now();
    if (webhookWindows.size > 2048) {
      for (const [ip, window] of webhookWindows)
        if (now - window.startedAt >= webhookWindowMs) webhookWindows.delete(ip);
    }
    const ip = request.ip || 'unknown';
    if (pool) {
      try {
        const bucket = new Date(Math.floor(now / webhookWindowMs) * webhookWindowMs);
        const result = await pool.query(
          `INSERT INTO payment_webhook_rate_limits(bucket_start,client_ip,request_count)
          VALUES($1,$2,1) ON CONFLICT(bucket_start,client_ip) DO UPDATE
          SET request_count=LEAST(payment_webhook_rate_limits.request_count+1,121) RETURNING request_count`,
          [bucket, ip.slice(0, 128)],
        );
        if (now >= webhookCleanupAfter) {
          webhookCleanupAfter = now + webhookWindowMs;
          await pool.query(
            "DELETE FROM payment_webhook_rate_limits WHERE bucket_start < $1::timestamptz-interval '2 minutes'",
            [bucket],
          );
        }
        if (Number(result.rows[0]?.request_count) > webhookMaxPerWindow)
          return reply
            .code(429)
            .header('retry-after', '60')
            .send({ error: 'webhook_rate_limited', requestId: request.id });
      } catch {
        return reply
          .code(503)
          .send({ error: 'payment_processing_unavailable', requestId: request.id });
      }
    }
    const current = webhookWindows.get(ip);
    if (!current && webhookWindows.size >= 4096)
      return reply
        .code(429)
        .header('retry-after', '60')
        .send({ error: 'webhook_rate_limited', requestId: request.id });
    const window =
      !current || now - current.startedAt >= webhookWindowMs
        ? { startedAt: now, count: 1 }
        : { startedAt: current.startedAt, count: current.count + 1 };
    webhookWindows.set(ip, window);
    if (window.count > webhookMaxPerWindow) {
      reply.header('retry-after', '60');
      return reply.code(429).send({ error: 'webhook_rate_limited', requestId: request.id });
    }
  });
  app.decorateRequest('adminIdentity', null);
  app.decorateRequest('customerIdentity', null);
  const ownsPool = !options.databasePool && Boolean(options.databaseUrl && !options.checkDatabase);
  const pool =
    options.databasePool ??
    (options.databaseUrl && !options.checkDatabase
      ? new Pool({
          connectionString: options.databaseUrl,
          max: 1,
          connectionTimeoutMillis: timeoutMs,
          query_timeout: timeoutMs,
          statement_timeout: timeoutMs,
          idleTimeoutMillis: 1000,
        })
      : undefined);
  const customerDashboard =
    options.customerDashboard ??
    (pool ? createCustomerDashboard(pool, options.payments) : undefined);
  const databaseCheck =
    options.checkDatabase ??
    (pool
      ? async () => {
          await pool.query('SELECT 1');
        }
      : undefined);

  app.addHook('onRequest', async (request, reply) => {
    reply.header('x-request-id', request.id);
    reply.header('cache-control', 'no-store');
    reply.header('x-content-type-options', 'nosniff');
  });
  app.addHook('onResponse', async (request, reply) => {
    const trace = requestTraces.get(request);
    const startedAt = requestStartedAt.get(request);
    const durationMs = startedAt
      ? Math.round(Number(process.hrtime.bigint() - startedAt) / 10_000) / 100
      : undefined;
    request.log.info(
      {
        requestId: request.id,
        method: request.method,
        route: request.routeOptions.url ?? 'unmatched',
        statusCode: reply.statusCode,
        ...(trace ? performanceSummary(trace) : {}),
        ...(durationMs === undefined ? {} : { durationMs }),
      },
      'request completed',
    );
  });
  app.setErrorHandler((error: Error & { statusCode?: number }, request: FastifyRequest, reply) => {
    const status =
      error.statusCode && error.statusCode >= 400 && error.statusCode < 500
        ? error.statusCode
        : 500;
    // Do not log error messages, URLs, stacks or request payloads: provider errors may contain secrets.
    request.log.error({ requestId: request.id, statusCode: status }, 'request failed');
    reply.code(status).send({
      error: status === 500 ? 'internal_error' : 'invalid_request',
      requestId: request.id,
    });
  });
  app.setNotFoundHandler((request, reply) => {
    reply.code(404).send({ error: 'not_found', requestId: request.id });
  });

  registerHealthRoutes(app, databaseCheck, timeoutMs);
  registerAdminRoutes(app, options);
  if (options.announcements) registerPublicAnnouncementRoutes(app, options.announcements);
  if (options.discounts) registerPublicDiscountRoutes(app, options.discounts);
  if (options.catalog) registerPublicCatalogRoutes(app, options.catalog, options.rateLimit);
  registerCustomerRoutes(app, options, customerDashboard);
  registerPublicRoutes(app, options);
  registerCheckoutRoutes(app, options);
  app.addHook('onClose', async () => {
    if (ownsPool && pool && 'end' in pool && typeof pool.end === 'function') await pool.end();
  });
  return app;
}

import { attachmentDisposition } from '@sumistore/fulfillment/zip-delivery';
import Fastify, {
  LogController,
  type FastifyBaseLogger,
  type FastifyInstance,
  type FastifyRequest,
  type FastifyReply,
} from 'fastify';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { Pool } from 'pg';
import pino from 'pino';
import { z } from 'zod';
import {
  createPerformanceTrace,
  runWithPerformanceTrace,
  performanceSummary,
  type PerformanceTrace,
} from '@sumistore/config';
import {
  registerCatalogRoutes,
  registerPublicCatalogRoutes,
  type CatalogApi,
} from './catalog-routes.js';
import { registerPaymentRoutes } from './payment-routes.js';
import { websiteCheckoutOwner, type PaymentEngine } from '@sumistore/payments';
import { PaymentError, PaymentWebhookVerificationError, parsePurchaseInputs, purchaseInputsSchema } from '@sumistore/payments';
import type { FulfillmentReadRepository } from '@sumistore/fulfillment';
import { registerFulfillmentRoutes } from './fulfillment-routes.js';
import { registerAdminReadRoutes } from './admin-read-routes.js';
import { registerBotContentRoutes, type BotContentService } from './bot-content-routes.js';
import type { AdminReadRepository } from './admin-read-model.js';
import type { AdminSettingsDto, AdminSettingsPatch } from '@sumistore/contracts';
import type { OrderResolutionService } from './order-resolution.js';
import { registerCanbosoReadRoutes } from './canboso-routes.js';
import type { CanbosoReadService } from '@sumistore/catalog';
import { registerOrderResolutionRoutes } from './order-resolution-routes.js';
import {
  createCustomerDashboard,
  CustomerDashboardError,
  type CustomerDashboard,
} from './customer-dashboard.js';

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
  orderResolution?: OrderResolutionService;
  /** Reuse the canonical runtime pool; the API must not silently create a second DB target. */
  databasePool?: Pick<Pool, 'query' | 'connect'>;
  customerDashboard?: CustomerDashboard;
  canbosoRead?: CanbosoReadService;
};

export const LOG_REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-partner-api-key"]',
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

const requestIdSchema = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/);
const telegramUpdateSchema = z.object({ update_id: z.number().int().nonnegative() }).passthrough();
const publicCheckoutBody = z
  .object({
    productToken: z
      .string()
      .regex(/^p[A-Za-z0-9_-]{18}$/)
      .optional(),
    productId: z
      .string()
      .regex(/^(?:product-)?[0-9a-f-]{36}$/i)
      .optional(),
    checkoutKey: z
      .string()
      .regex(/^[A-Za-z0-9_-]{8,64}$/)
      .optional(),
    idempotencyKey: z
      .string()
      .regex(/^[A-Za-z0-9_-]{8,64}$/)
      .optional(),
    quantity: z.number().int().min(1).max(100).default(1),
    quoteToken: z.string().min(1).max(2048).optional(),
    purchaseInputs: purchaseInputsSchema.optional(),
  })
  .strict()
  .refine((value) => Boolean(value.productToken) !== Boolean(value.productId), {
    message: 'exactly one product reference is required',
  })
  .refine((value) => Boolean(value.checkoutKey || value.idempotencyKey), {
    message: 'idempotency key is required',
  })
  .refine((value) => !(value.checkoutKey && value.idempotencyKey), {
    message: 'only one idempotency key is allowed',
  })
  .refine((value) => !value.quoteToken || Boolean(value.productId), {
    message: 'quote tokens require a product ID',
  });
const websiteCartQuoteBody = z
  .object({
    items: z
      .array(
        z
          .object({
            productId: z.string().regex(/^(?:product-)?[0-9a-f-]{36}$/i),
            quantity: z.number().int().min(1).max(100),
            purchaseInputs: purchaseInputsSchema.optional(),
          })
          .strict(),
      )
      .min(1)
      .max(20),
  })
  .strict();
function sameSecret(expected: string | undefined, supplied: unknown): boolean {
  if (!expected || typeof supplied !== 'string') return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(supplied);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function boundedCheck(check: () => Promise<void>, timeoutMs: number): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      check(),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error('dependency_timeout')), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function createApi(options: ApiOptions = {}): FastifyInstance {
  const timeoutMs = options.readyTimeoutMs ?? 1000;
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 10000) {
    throw new Error('readiness timeout must be 1..10000 milliseconds');
  }
  const commonOptions = {
    logController: new LogController({ disableRequestLogging: true }),
    bodyLimit: 64 * 1024,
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

  app.get('/health', async (request) => ({
    status: 'ok',
    service: 'api',
    requestId: request.id,
    timestamp: new Date().toISOString(),
  }));
  app.get('/ready', async (request, reply) => {
    if (!databaseCheck) {
      return reply
        .code(503)
        .send({ status: 'not_ready', database: 'not_configured', requestId: request.id });
    }
    try {
      await boundedCheck(databaseCheck, timeoutMs);
      return { status: 'ready', database: 'available', requestId: request.id };
    } catch (error) {
      const code =
        error && typeof error === 'object' && 'code' in error && typeof error.code === 'string'
          ? error.code
          : undefined;
      const message = error instanceof Error ? error.message : '';
      const reason =
        code ||
        (['DB_SCHEMA_NOT_READY', 'SELF_SIGNED_CERT_IN_CHAIN', 'ECONNREFUSED', 'ETIMEDOUT'].includes(
          message,
        )
          ? message
          : 'unavailable');
      request.log.warn({ reason }, 'API readiness check failed');
      return reply
        .code(503)
        .send({ status: 'not_ready', database: 'unavailable', requestId: request.id });
    }
  });

  app.register(
    async (admin: FastifyInstance) => {
      admin.addHook('onRequest', async (request: FastifyRequest, reply) => {
        const identity = await options.verifyAdmin?.(request);
        if (identity && 'denied' in identity) {
          if (identity.denied === 'UNAVAILABLE') {
            return reply
              .code(503)
              .send({ error: { code: 'ADMIN_AUTH_UNAVAILABLE' }, requestId: request.id });
          }
          return reply.code(403).send({ error: 'admin_permission_denied', requestId: request.id });
        }
        if (!identity || !['admin', 'owner'].includes(identity.role)) {
          return reply.code(401).send({ error: 'admin_auth_required', requestId: request.id });
        }
        request.adminIdentity = identity;
      });
      if (options.catalog) registerCatalogRoutes(admin, { ...options.catalog, canbosoRead: options.canbosoRead ?? options.catalog.canbosoRead });
      if (options.canbosoRead) admin.register(async scope => registerCanbosoReadRoutes(scope, options.canbosoRead!));
      if (options.payments)
        admin.register(async (scope) => registerPaymentRoutes(scope, options.payments!));
      if (options.fulfillment)
        admin.register(async (scope) => registerFulfillmentRoutes(scope, options.fulfillment!));
      registerAdminReadRoutes(admin, {
        repository: options.adminRead,
        settings: options.adminSettings,
        updateSettings: options.updateAdminSettings,
      });
      if (options.orderResolution)
        admin.register(async (scope) =>
          registerOrderResolutionRoutes(scope, options.orderResolution!),
        );
      admin.register(async (scope) => registerBotContentRoutes(scope, options.botContent));
      admin.get('/status', async (_request: FastifyRequest, reply) =>
        reply.code(503).send({ error: 'admin_status_unavailable' }),
      );
    },
    { prefix: '/admin' },
  );

  // Public catalog endpoints use a customer-safe projection and never inherit admin auth.
  if (options.catalog) {
    app.register(async (publicCatalog: FastifyInstance) => {
      registerPublicCatalogRoutes(publicCatalog, options.catalog!);
    });
  }

  const requireWebsiteCustomer = async (
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<CustomerIdentity | null> => {
    if (!options.verifyCustomer) {
      await reply
        .code(503)
        .send({ error: { code: 'CUSTOMER_AUTH_UNAVAILABLE' }, requestId: request.id });
      return null;
    }
    const identity = await options.verifyCustomer(request);
    if (identity && 'denied' in identity) {
      await reply.code(identity.denied === 'UNAVAILABLE' ? 503 : 403).send({
        error: {
          code:
            identity.denied === 'UNAVAILABLE'
              ? 'CUSTOMER_AUTH_UNAVAILABLE'
              : 'CUSTOMER_PERMISSION_DENIED',
        },
        requestId: request.id,
      });
      return null;
    }
    if (!identity) {
      await reply
        .code(401)
        .send({ error: { code: 'CUSTOMER_AUTH_REQUIRED' }, requestId: request.id });
      return null;
    }
    return identity;
  };

  app.register(
    async (customer: FastifyInstance) => {
      const dataUnavailable = (reply: FastifyReply, request: FastifyRequest) =>
        reply
          .code(503)
          .send({ error: { code: 'CUSTOMER_DATA_UNAVAILABLE' }, requestId: request.id });
      customer.addHook('onRequest', async (request: FastifyRequest, reply) => {
        const identity = await options.verifyCustomer?.(request);
        if (identity && 'denied' in identity)
          return reply.code(identity.denied === 'UNAVAILABLE' ? 503 : 403).send({
            error: {
              code:
                identity.denied === 'UNAVAILABLE'
                  ? 'CUSTOMER_AUTH_UNAVAILABLE'
                  : 'CUSTOMER_PERMISSION_DENIED',
            },
            requestId: request.id,
          });
        if (!identity)
          return reply
            .code(401)
            .send({ error: { code: 'CUSTOMER_AUTH_REQUIRED' }, requestId: request.id });
        request.customerIdentity = identity;
      });
      customer.get('/me', async (request, reply) => {
        if (!customerDashboard) return dataUnavailable(reply, request);
        try {
          const profile = await customerDashboard.profile(request.customerIdentity!.customerId);
          return {
            data: { ...profile, subject: request.customerIdentity!.subject },
            requestId: request.id,
          };
        } catch (error) {
          if (error instanceof Error && error.message === 'CUSTOMER_NOT_FOUND')
            return reply
              .code(404)
              .send({ error: { code: 'CUSTOMER_NOT_FOUND' }, requestId: request.id });
          return dataUnavailable(reply, request);
        }
      });
      customer.get('/overview', async (request, reply) => {
        if (!customerDashboard) return dataUnavailable(reply, request);
        try {
          return {
            data: await customerDashboard.overview(request.customerIdentity!.customerId),
            requestId: request.id,
          };
        } catch {
          return dataUnavailable(reply, request);
        }
      });
      customer.get('/dashboard', async (request, reply) => {
        if (!customerDashboard) return dataUnavailable(reply, request);
        try {
          const customerId = request.customerIdentity!.customerId;
          const [profile, overview, orders] = await Promise.all([
            customerDashboard.profile(customerId),
            customerDashboard.overview(customerId),
            customerDashboard.listOrders(customerId, { page: 1, limit: 5 }),
          ]);
          return { data: { profile, overview, orders }, requestId: request.id };
        } catch {
          return dataUnavailable(reply, request);
        }
      });
      customer.get('/orders', async (request, reply) => {
        if (!customerDashboard) return dataUnavailable(reply, request);
        const query = request.query as Record<string, unknown>;
        const page = Number(query.page ?? 1);
        const limit = Number(query.limit ?? 20);
        const channel = query.channel === undefined ? undefined : String(query.channel);
        const status = query.status === undefined ? undefined : String(query.status);
        const from = query.from === undefined ? undefined : String(query.from);
        const to = query.to === undefined ? undefined : String(query.to);
        if (
          !Number.isInteger(page) ||
          page < 1 ||
          page > 100000 ||
          !Number.isInteger(limit) ||
          limit < 1 ||
          limit > 100
        )
          return reply
            .code(400)
            .send({ error: { code: 'CUSTOMER_PAGINATION_INVALID' }, requestId: request.id });
        if (channel !== undefined && channel !== 'TELEGRAM_QR' && channel !== 'WEBSITE')
          return reply
            .code(400)
            .send({ error: { code: 'CUSTOMER_CHANNEL_INVALID' }, requestId: request.id });
        try {
          const data = await customerDashboard.listOrders(request.customerIdentity!.customerId, {
            page,
            limit,
            ...(channel ? { channel: channel as 'TELEGRAM_QR' | 'WEBSITE' } : {}),
            ...(status ? { status } : {}),
            ...(from ? { from } : {}),
            ...(to ? { to } : {}),
          });
          return { data, requestId: request.id };
        } catch (error) {
          if (
            error instanceof Error &&
            error.message.startsWith('CUSTOMER_') &&
            error.message !== 'CUSTOMER_AMOUNT_OUT_OF_RANGE'
          )
            return reply.code(400).send({ error: { code: error.message }, requestId: request.id });
          return dataUnavailable(reply, request);
        }
      });
      customer.get('/orders/:id', async (request, reply) => {
        if (!customerDashboard) return dataUnavailable(reply, request);
        const reference = String((request.params as { id?: string }).id ?? '');
        try {
          const data = await customerDashboard.detail(
            request.customerIdentity!.customerId,
            reference,
          );
          if (!data)
            return reply
              .code(404)
              .send({ error: { code: 'CUSTOMER_ORDER_NOT_FOUND' }, requestId: request.id });
          return { data, requestId: request.id };
        } catch {
          return dataUnavailable(reply, request);
        }
      });
      customer.get('/orders/:id/delivery', async (request, reply) => {
        if (!customerDashboard) return dataUnavailable(reply, request);
        const reference = String((request.params as { id?: string }).id ?? '');
        try {
          const data = await customerDashboard.delivery(
            request.customerIdentity!.customerId,
            reference,
          );
          if (!data)
            return reply
              .code(404)
              .send({ error: { code: 'CUSTOMER_ORDER_NOT_FOUND' }, requestId: request.id });
          return { data, requestId: request.id };
        } catch {
          return dataUnavailable(reply, request);
        }
      });
      customer.post('/orders/:id/download', async (request, reply) => {
        if (!customerDashboard?.download) return dataUnavailable(reply, request);
        // Downloads are deliberately bodyless. A caller cannot smuggle a path,
        // filename, or entitlement selector through the request payload.
        if (request.body !== undefined && request.body !== null)
          return reply
            .code(400)
            .send({ error: { code: 'CUSTOMER_DOWNLOAD_BODY_INVALID' }, requestId: request.id });
        const reference = String((request.params as { id?: string }).id ?? '');
        try {
          const artifact = await customerDashboard.download(
            request.customerIdentity!.customerId,
            reference,
            { forceZip: (request.query as { format?: string }).format === 'zip' },
          );
          if (!artifact)
            return reply
              .code(404)
              .send({ error: { code: 'CUSTOMER_ORDER_NOT_FOUND' }, requestId: request.id });
          return reply
            .type(artifact.contentType)
            .header('content-disposition', attachmentDisposition(artifact.filename))
            .send(Buffer.from(artifact.content));
        } catch (error) {
          if (error instanceof CustomerDashboardError)
            return reply
              .code(error.status)
              .send({ error: { code: error.code }, requestId: request.id });
          return dataUnavailable(reply, request);
        }
      });
      customer.get('/connections', async (request, reply) => {
        if (!customerDashboard) return dataUnavailable(reply, request);
        try {
          return {
            data: await customerDashboard.connections(request.customerIdentity!.customerId),
            requestId: request.id,
          };
        } catch {
          return dataUnavailable(reply, request);
        }
      });
    },
    { prefix: '/customer' },
  );

  app.post('/webhooks/telegram', async (request: FastifyRequest, reply) => {
    if (!options.telegramSecret) {
      return reply.code(503).send({ error: 'telegram_webhook_not_configured' });
    }
    if (!sameSecret(options.telegramSecret, request.headers['x-telegram-bot-api-secret-token'])) {
      return reply.code(401).send({ error: 'telegram_secret_invalid' });
    }
    if (!telegramUpdateSchema.safeParse(request.body).success) {
      return reply.code(400).send({ error: 'invalid_telegram_update' });
    }
    return reply.code(503).send({ error: 'telegram_processing_unavailable' });
  });
  // payOS redirects are informational only. They never confirm payment; the
  // signed webhook remains the sole source of PAID state.
  app.get('/payment/success', async (_request: FastifyRequest, reply) =>
    reply
      .type('text/plain; charset=utf-8')
      .send('Bạn đã quay lại cửa hàng. Hãy mở Bot để kiểm tra trạng thái đơn hàng.'),
  );
  app.get('/payment/cancel', async (_request: FastifyRequest, reply) =>
    reply
      .type('text/plain; charset=utf-8')
      .send(
        'Thanh toán chưa được xác nhận. Hãy kiểm tra trạng thái đơn trong Bot trước khi thanh toán lại.',
      ),
  );
  app.post('/webhooks/payos', async (_request: FastifyRequest, reply) => {
    if (options.payments?.enabled) {
      try {
        return await options.payments.webhook(_request.body);
      } catch (error) {
        const rejected =
          error instanceof PaymentError && error.code === 'INVALID_WEBHOOK_SIGNATURE';
        _request.log.warn(
          {
            requestId: _request.id,
            code: rejected ? 'INVALID_WEBHOOK_SIGNATURE' : 'PAYMENT_WEBHOOK_PROCESSING_FAILED',
            ...(error instanceof PaymentWebhookVerificationError
              ? { verificationStage: error.verificationStage, invalidFields: error.invalidFields }
              : {}),
          },
          'payOS webhook rejected',
        );
        return reply
          .code(rejected ? 400 : 503)
          .send({ error: 'payment_webhook_rejected', requestId: _request.id });
      }
    }
    return reply
      .code(503)
      .send({ error: 'payment_processing_unavailable', requestId: _request.id });
  });
  app.post('/checkout/quote', async (request: FastifyRequest, reply: FastifyReply) => {
    if (!options.payments?.publicWebsiteCheckoutEnabled)
      return reply.code(503).send({ error: 'website_checkout_unavailable', requestId: request.id });
    const identity = await requireWebsiteCustomer(request, reply);
    if (!identity) return reply;
    const parsed = websiteCartQuoteBody.safeParse(request.body);
    if (!parsed.success || !identity)
      return reply.code(parsed.success ? 401 : 400).send({
        error: { code: parsed.success ? 'CUSTOMER_AUTH_REQUIRED' : 'INVALID_CART' },
        requestId: request.id,
      });
    try {
      const items = parsed.data.items.map((item) => {
        const purchaseInputs = parsePurchaseInputs(item.purchaseInputs);
        return purchaseInputs
          ? { productId: item.productId.replace(/^product-/, ''), quantity: item.quantity, purchaseInputs }
          : { productId: item.productId.replace(/^product-/, ''), quantity: item.quantity };
      });
      return {
        data: await options.payments.websiteQuote(identity.customerId, items),
        requestId: request.id,
      };
    } catch (error) {
      if (error instanceof PaymentError)
        return reply
          .code(error.statusCode)
          .send({ error: { code: error.code }, requestId: request.id });
      return reply
        .code(503)
        .send({ error: { code: 'CHECKOUT_UNAVAILABLE' }, requestId: request.id });
    }
  });
  app.post('/checkout', async (request: FastifyRequest, reply: FastifyReply) => {
    if (!options.payments?.publicWebsiteCheckoutEnabled)
      return reply.code(503).send({ error: 'website_checkout_unavailable', requestId: request.id });
    const parsed = publicCheckoutBody.safeParse(request.body);
    if (!parsed.success)
      return reply.code(400).send({ error: 'invalid_checkout_request', requestId: request.id });
    const identity = await requireWebsiteCustomer(request, reply);
    if (!identity) return reply;
    const key = parsed.data.idempotencyKey ?? parsed.data.checkoutKey!;
    try {
      const data = parsed.data.productId
        ? await options.payments.websiteCheckout(
            identity.customerId,
            parsed.data.productId.replace(/^product-/i, ''),
            key,
            parsed.data.quantity,
            parsed.data.quoteToken,
            parsePurchaseInputs(parsed.data.purchaseInputs),
          )
        : await options.payments.checkout(
            parsed.data.productToken!,
            websiteCheckoutOwner(identity.customerId),
            key,
            parsed.data.quantity,
            undefined,
            identity.customerId,
            undefined,
            parsePurchaseInputs(parsed.data.purchaseInputs),
          );
      return {
        data,
        requestId: request.id,
      };
    } catch (error) {
      if (error instanceof PaymentError)
        return reply.code(error.statusCode).send({ error: error.code, requestId: request.id });
      return reply.code(503).send({ error: 'checkout_unavailable', requestId: request.id });
    }
  });
  app.get('/checkout/:token', async (request: FastifyRequest, reply: FastifyReply) => {
    if (!options.payments?.publicWebsiteCheckoutEnabled)
      return reply.code(503).send({ error: 'website_checkout_unavailable', requestId: request.id });
    const parsed = z
      .object({ token: z.string().regex(/^[A-Za-z0-9_-]{24}$/) })
      .safeParse(request.params);
    if (!parsed.success)
      return reply.code(400).send({ error: 'invalid_checkout_token', requestId: request.id });
    const identity = await requireWebsiteCustomer(request, reply);
    if (!identity) return reply;
    try {
      return {
        data: await options.payments.websiteStatusForCustomer(
          parsed.data.token,
          identity.customerId,
        ),
        requestId: request.id,
      };
    } catch (error) {
      if (error instanceof PaymentError)
        return reply.code(error.statusCode).send({ error: error.code, requestId: request.id });
      return reply.code(503).send({ error: 'checkout_unavailable', requestId: request.id });
    }
  });
  app.addHook('onClose', async () => {
    if (ownsPool && pool && 'end' in pool && typeof pool.end === 'function') await pool.end();
  });
  return app;
}

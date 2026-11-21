import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import rateLimit from '@fastify/rate-limit';
import type { DestinationStream } from 'pino';
import type { IncomingMessage } from 'node:http';
import { LogController } from 'fastify';
import { AppModule } from './app.module.js';
import { parseApiV2Config } from './common/config/config.js';
import { ApiV2ExceptionFilter, errorEnvelope } from './common/filters/http-errors.js';
import { createV2Logger, NestV2Logger } from './common/logging/logger.js';
import { HttpShapeValidationPipe } from './common/pipes/validation.js';
import {
  paymentWebhookPath,
  paymentWritePath,
  registerPaymentRawBody,
  fulfillmentWebhookPath,
  fulfillmentWritePath,
} from './modules/payments/payment-http.js';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const draftPatchPath =
  /^\/api\/v2\/admin\/catalog\/products\/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const promotionPath =
  /^\/api\/v2\/admin\/discount-codes\/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const customerRefundPath =
  /^\/api\/v2\/customer\/orders\/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\/refund$/i;
const deliveryRetryPath = /^\/api\/v2\/admin\/purchases\/[0-9a-f-]{36}\/delivery-retry$/i;
const legacyPaymentWebhookPath = /^\/api\/v2\/webhooks\/payos$/i;
const legacyTelegramWebhookPath = /^\/api\/v2\/webhooks\/telegram$/i;

/** Importing this module does not start a listener, connect a DB or load V1 runtimes. */
export async function createApiV2(
  input: NodeJS.ProcessEnv = process.env,
  destination?: DestinationStream,
) {
  const config = parseApiV2Config(input);
  const logger = createV2Logger(config, destination);
  const adapter = new FastifyAdapter({
    loggerInstance: logger,
    logController: new LogController({ disableRequestLogging: true }),
    bodyLimit: 65_536,
    requestTimeout: 10_000,
    connectionTimeout: 10_000,
    keepAliveTimeout: 5000,
    forceCloseConnections: true,
    trustProxy: false,
    requestIdHeader: false,
    genReqId: (request: IncomingMessage) => {
      const supplied = request.headers['x-request-id'];
      return typeof supplied === 'string' && uuid.test(supplied)
        ? supplied.toLowerCase()
        : randomUUID();
    },
  });
  const server = adapter.getInstance();
  server.addHook('onRequest', async (request, reply) => {
    reply.header('x-request-id', request.id);
    reply.header('cache-control', 'no-store');
    reply.header('x-content-type-options', 'nosniff');
    const path = request.url.split('?')[0] ?? '';
    const adminWrite =
      config.API_V2_ADMIN_WRITES_ENABLED &&
      ((request.method === 'PATCH' &&
        (draftPatchPath.test(path) || path === '/api/v2/admin/settings')) ||
        (request.method === 'POST' && path === '/api/v2/admin/discount-codes') ||
        (['PUT', 'PATCH', 'DELETE'].includes(request.method) && promotionPath.test(path)));
    const checkoutWrite =
      request.method === 'POST' &&
      (path === '/api/v2/customer/checkout/quote' ||
        ((config.API_V2_CHECKOUT_ENABLED || config.API_V2_LEGACY_LOGIC_ENABLED) &&
          path === '/api/v2/customer/checkout'));
    const paymentWebhook = request.method === 'POST' && path === paymentWebhookPath;
    const legacyPaymentWebhook =
      config.API_V2_LEGACY_LOGIC_ENABLED &&
      request.method === 'POST' &&
      legacyPaymentWebhookPath.test(path);
    const legacyTelegramWebhook =
      config.API_V2_LEGACY_LOGIC_ENABLED &&
      request.method === 'POST' &&
      legacyTelegramWebhookPath.test(path);
    const legacyAdminWrite =
      config.API_V2_LEGACY_LOGIC_ENABLED &&
      path.startsWith('/api/v2/admin/') &&
      ['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method);
    const legacyCustomerDownload =
      config.API_V2_LEGACY_LOGIC_ENABLED &&
      request.method === 'POST' &&
      /^\/api\/v2\/customer\/orders\/[A-Za-z0-9_-]{1,128}\/download$/i.test(path);
    const fulfillmentWebhook = request.method === 'POST' && fulfillmentWebhookPath.test(path);
    const fulfillmentWrite =
      config.API_V2_FULFILLMENT_ENABLED &&
      request.method === 'POST' &&
      fulfillmentWritePath.test(path);
    const paymentWrite =
      config.API_V2_PAYMENT_ENABLED && request.method === 'POST' && paymentWritePath.test(path);
    const customerRefundWrite = request.method === 'POST' && customerRefundPath.test(path);
    const deliveryRetryWrite = request.method === 'POST' && deliveryRetryPath.test(path);
    if (paymentWebhook && !config.API_V2_PAYMENT_ENABLED)
      return reply.code(503).send(errorEnvelope(503, request.id));
    if (fulfillmentWebhook && !config.API_V2_FULFILLMENT_ENABLED)
      return reply.code(503).send(errorEnvelope(503, request.id));
    if (
      request.url.split('?')[0]?.startsWith('/api/v2') &&
      !['GET', 'HEAD'].includes(request.method) &&
      !adminWrite &&
      !legacyAdminWrite &&
      !checkoutWrite &&
      !customerRefundWrite &&
      !deliveryRetryWrite &&
      !paymentWrite &&
      !paymentWebhook &&
      !legacyPaymentWebhook &&
      !legacyTelegramWebhook &&
      !legacyCustomerDownload &&
      !fulfillmentWrite &&
      !fulfillmentWebhook
    )
      return reply.header('allow', 'GET, HEAD').code(405).send(errorEnvelope(405, request.id));
    const length = Number(request.headers['content-length'] ?? 0);
    if (length > 65_536) return reply.code(413).send(errorEnvelope(413, request.id));
    if (
      adminWrite ||
      legacyAdminWrite ||
      checkoutWrite ||
      customerRefundWrite ||
      deliveryRetryWrite ||
      paymentWrite ||
      paymentWebhook ||
      legacyPaymentWebhook ||
      legacyTelegramWebhook ||
      legacyCustomerDownload ||
      fulfillmentWrite ||
      fulfillmentWebhook
    ) {
      // Server-to-server bearer boundary. Browser/cookie writes are not accepted.
      if (
        request.headers.origin !== undefined ||
        request.headers.cookie !== undefined ||
        request.headers['sec-fetch-site'] !== undefined
      )
        return reply.code(403).send(errorEnvelope(403, request.id));
      if (Object.keys(request.query as object).length)
        return reply.code(400).send(errorEnvelope(400, request.id));
      if (
        !paymentWebhook &&
        !legacyPaymentWebhook &&
        !legacyTelegramWebhook &&
        !legacyCustomerDownload &&
        !fulfillmentWebhook &&
        !/^Bearer [A-Za-z0-9._~-]{20,8192}$/.test(request.headers.authorization ?? '')
      )
        return reply.code(401).send(errorEnvelope(401, request.id));
      if (
        (!legacyPaymentWebhook &&
          !legacyTelegramWebhook &&
          !legacyCustomerDownload &&
          !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(
            request.headers['content-type'] ?? '',
          )) ||
        request.headers['content-encoding']
      )
        return reply.code(415).send(errorEnvelope(415, request.id));
      return;
    }
    if (length > 0 || request.headers['transfer-encoding'])
      return reply.code(400).send(errorEnvelope(400, request.id));
  });
  server.addContentTypeParser(
    ['image/jpeg', 'image/png', 'image/webp', 'application/octet-stream'],
    { parseAs: 'buffer', bodyLimit: 8 * 1024 * 1024 },
    (_request, body, done) => done(null, body),
  );
  registerPaymentRawBody(server);
  server.addHook('onResponse', async (request, reply) => {
    logger.info({
      event: 'request.completed',
      requestId: request.id,
      method: request.method,
      route: request.routeOptions.url ?? 'unmatched',
      statusCode: reply.statusCode,
      durationMs: Math.round(reply.elapsedTime * 100) / 100,
    });
  });
  await server.register(rateLimit, {
    global: true,
    max: config.API_V2_RATE_LIMIT_MAX,
    timeWindow: 60_000,
    cache: 2048,
    keyGenerator: (request) => request.ip,
  });
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule.register(config),
    adapter,
    {
      logger: new NestV2Logger(logger),
      abortOnError: false,
    },
  );
  try {
    app.setGlobalPrefix('api/v2');
    app.useGlobalPipes(new HttpShapeValidationPipe());
    app.useGlobalFilters(new ApiV2ExceptionFilter());
    await app.init();
    await server.ready();
    return { app, config, logger };
  } catch (error) {
    await app.close();
    throw error;
  }
}

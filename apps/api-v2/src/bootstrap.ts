import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import rateLimit from '@fastify/rate-limit';
import type { DestinationStream } from 'pino';
import type { IncomingMessage } from 'node:http';
import { LogController } from 'fastify';
import { PRODUCT_IMAGE_MAX_BYTES } from '@sumistore/catalog';
import { AppModule } from './app.module.js';
import { parseApiV2Config } from './common/config/config.js';
import { ApiV2ExceptionFilter, errorEnvelope } from './common/filters/http-errors.js';
import { createV2Logger, NestV2Logger } from './common/logging/logger.js';
import { HttpShapeValidationPipe } from './common/pipes/validation.js';
import {
  paymentWebhookPath,
  paymentWebhookAliasPath,
  paymentWritePath,
  registerPaymentRawBody,
  fulfillmentWebhookPath,
  fulfillmentWritePath,
} from './modules/payments/payment-http.js';

// Keep the V1 request-id contract while still generating UUIDs for missing or invalid values.
const requestId = /^[A-Za-z0-9_-]{8,64}$/;
const draftPatchPath =
  /^\/api\/v2\/admin\/catalog\/products\/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const productImagePath =
  /^\/api\/v2\/admin\/catalog\/products\/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\/website-image$/i;
const promotionPath =
  /^\/api\/v2\/admin\/discount-codes\/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const customerRefundPath =
  /^\/api\/v2\/customer\/orders\/[A-Za-z0-9_-]{1,128}\/refund$/i;
const deliveryRetryPath = /^\/api\/v2\/admin\/purchases\/[0-9a-f-]{36}\/delivery-retry$/i;
const orderResolutionPath =
  /^\/api\/v2\/admin\/order-resolutions\/[0-9a-f-]{36}\/(?:REVIEW|RECONCILE|PENDING_CONFIRMATION|RECORD_MANUAL_REFUND|REJECTED|REFUNDED)$/i;
const botContentWritePath =
  /^\/api\/v2\/admin\/(?:bot-content(?:\/reset|\/preview)?|bot-commands\/sync)$/i;
const telegramWebhookPath = /^\/api\/v2\/webhooks\/telegram$/i;
const supplierWritePath =
  /^\/api\/v2\/admin\/(?:supplier\/wallet\/refresh|suppliers\/(?:canboso|vuavia)\/refresh|catalog\/(?:sync-runs|suppliers\/[a-z][a-z0-9_-]{1,63}\/(?:sales|sync)))$/i;
const customerArtifactPath = /^\/api\/v2\/customer\/orders\/[A-Za-z0-9_-]{1,128}\/download$/i;
const announcementPath = /^\/api\/v2\/admin\/announcements\/[0-9a-f-]{36}$/i;
const announcementTransitionPath = /^\/api\/v2\/admin\/announcements\/[0-9a-f-]{36}\/(?:publish|archive)$/i;
const fulfillmentAdminWritePath = /^\/api\/v2\/admin\/fulfillment\/[A-Za-z0-9_-]{1,128}\/(?:manual-review|retry-delivery|recover-historical-purchase)$/i;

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
      return typeof supplied === 'string' && requestId.test(supplied)
        ? supplied
        : randomUUID();
    },
  });
  const server = adapter.getInstance();
  server.addHook('onRoute', (route) => {
    if (route.method === 'PUT' && route.url === '/api/v2/admin/catalog/products/:id/website-image')
      route.bodyLimit = PRODUCT_IMAGE_MAX_BYTES;
    if (route.url.startsWith('/api/v2/catalog/')) {
      route.config = {
        ...route.config,
        rateLimit: { max: 600, timeWindow: 60_000 },
      };
    }
  });
  server.addHook('onRequest', async (request, reply) => {
    reply.header('x-request-id', request.id);
    reply.header('cache-control', 'no-store');
    reply.header('x-content-type-options', 'nosniff');
    const path = request.url.split('?')[0] ?? '';
    const imageWrite = config.API_V2_ADMIN_WRITES_ENABLED &&
      (request.method === 'PUT' || request.method === 'DELETE') && productImagePath.test(path);
    const adminWrite =
      config.API_V2_ADMIN_WRITES_ENABLED &&
      ((request.method === 'PATCH' &&
        (draftPatchPath.test(path) || announcementPath.test(path) || path === '/api/v2/admin/settings')) ||
        imageWrite ||
        (request.method === 'POST' &&
          (path === '/api/v2/admin/discount-codes' || path === '/api/v2/admin/announcements' ||
            announcementTransitionPath.test(path))) ||
        (['PUT', 'PATCH', 'DELETE'].includes(request.method) && promotionPath.test(path)));
    const checkoutWrite =
      request.method === 'POST' &&
      (path === '/api/v2/customer/checkout/quote' || path === '/api/v2/checkout/quote' ||
        (config.API_V2_CHECKOUT_ENABLED &&
          (path === '/api/v2/customer/checkout' || path === '/api/v2/checkout')));
    const paymentWebhook =
      request.method === 'POST' && (path === paymentWebhookPath || path === paymentWebhookAliasPath);
    const fulfillmentWebhook = request.method === 'POST' && fulfillmentWebhookPath.test(path);
    const fulfillmentWrite =
      config.API_V2_FULFILLMENT_ENABLED &&
      request.method === 'POST' &&
      fulfillmentWritePath.test(path);
    const paymentWrite =
      config.API_V2_PAYMENT_ENABLED && request.method === 'POST' && paymentWritePath.test(path);
    const customerRefundWrite = request.method === 'POST' && customerRefundPath.test(path);
    const deliveryRetryWrite = request.method === 'POST' && deliveryRetryPath.test(path);
    const orderResolutionWrite = request.method === 'POST' && orderResolutionPath.test(path);
    const botContentWrite =
      ['POST', 'PATCH'].includes(request.method) &&
      botContentWritePath.test(path);
    const telegramWebhook = request.method === 'POST' && telegramWebhookPath.test(path);
    const telegramLinkWrite = request.method === 'POST' && path === '/api/v2/customer/auth/telegram/link';
    const supplierWrite = request.method === 'POST' && supplierWritePath.test(path);
    const customerArtifactWrite = request.method === 'POST' && customerArtifactPath.test(path);
    const fulfillmentAdminWrite = request.method === 'POST' && fulfillmentAdminWritePath.test(path);
    if (fulfillmentWebhook && !config.API_V2_FULFILLMENT_ENABLED)
      return reply.code(503).send(errorEnvelope(503, request.id));
    if (
      request.url.split('?')[0]?.startsWith('/api/v2') &&
      !['GET', 'HEAD'].includes(request.method) &&
      !adminWrite &&
      !checkoutWrite &&
      !customerRefundWrite &&
      !deliveryRetryWrite &&
      !orderResolutionWrite &&
      !botContentWrite &&
      !telegramWebhook &&
      !telegramLinkWrite &&
      !supplierWrite &&
      !customerArtifactWrite &&
      !fulfillmentAdminWrite &&
      !paymentWrite &&
      !paymentWebhook &&
      !fulfillmentWrite &&
      !fulfillmentWebhook
    )
      return reply.header('allow', 'GET, HEAD').code(405).send(errorEnvelope(405, request.id));
    const length = Number(request.headers['content-length'] ?? 0);
    if (imageWrite) {
      if (request.method === 'DELETE' && (length > 0 || request.headers['transfer-encoding']))
        return reply.code(400).send({ error: { code: 'PRODUCT_IMAGE_BODY_PROHIBITED' }, requestId: request.id });
      if (length > PRODUCT_IMAGE_MAX_BYTES)
        return reply.code(413).send({ error: { code: 'PRODUCT_IMAGE_TOO_LARGE' }, requestId: request.id });
    } else if (length > 65_536) return reply.code(413).send(errorEnvelope(413, request.id));
    if (
      adminWrite ||
      checkoutWrite ||
      customerRefundWrite ||
      deliveryRetryWrite ||
      orderResolutionWrite ||
      botContentWrite ||
      telegramWebhook ||
      telegramLinkWrite ||
      supplierWrite ||
      customerArtifactWrite ||
      fulfillmentAdminWrite ||
      paymentWrite ||
      paymentWebhook ||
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
      const query = request.query as Record<string, unknown>;
      if (Object.keys(query).length &&
        !(customerArtifactWrite && Object.keys(query).length === 1 && query.format === 'zip'))
        return reply.code(400).send(errorEnvelope(400, request.id));
      if (
        !paymentWebhook &&
        !telegramWebhook &&
        !fulfillmentWebhook &&
        !/^Bearer [A-Za-z0-9._~-]{20,8192}$/.test(request.headers.authorization ?? '')
      )
        return reply.code(401).send(errorEnvelope(401, request.id));
      if (
        (!paymentWebhook && !telegramWebhook && !customerArtifactWrite && !imageWrite &&
          !(request.method === 'POST' && (announcementTransitionPath.test(path) || telegramLinkWrite) &&
            length === 0 && !request.headers['transfer-encoding']) &&
          !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(
            request.headers['content-type'] ?? '',
          )) ||
        request.headers['content-encoding']
      )
        return reply.code(415).send(errorEnvelope(415, request.id));
      if (imageWrite && request.method === 'PUT' &&
          !/^(image\/(?:jpeg|png|webp)|application\/octet-stream)$/i.test(request.headers['content-type'] ?? ''))
        return reply.code(415).send({ error: { code: 'PRODUCT_IMAGE_INVALID_TYPE' }, requestId: request.id });
      return;
    }
    if (length > 0 || request.headers['transfer-encoding'])
      return reply.code(400).send(errorEnvelope(400, request.id));
  });
  server.addContentTypeParser(
    ['image/jpeg', 'image/png', 'image/webp', 'application/octet-stream'],
    { parseAs: 'buffer', bodyLimit: PRODUCT_IMAGE_MAX_BYTES },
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

import { Catch, HttpException, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import { BotContentError } from '@sumistore/contracts';
import { CatalogTrafficError } from '../../modules/catalog/catalog-traffic.service.js';
import type { FastifyReply, FastifyRequest } from 'fastify';

const errors: Record<number, [string, string]> = {
  400: ['INVALID_REQUEST', 'Invalid request.'],
  401: ['AUTH_REQUIRED', 'Authentication required.'],
  403: ['FORBIDDEN', 'Access denied.'],
  404: ['NOT_FOUND', 'Route not found.'],
  405: ['READ_ONLY', 'API V2 is read-only.'],
  409: ['CAPABILITY_UNAVAILABLE', 'Supplier capability unavailable.'],
  413: ['BODY_TOO_LARGE', 'Request body too large.'],
  415: ['UNSUPPORTED_MEDIA_TYPE', 'Unsupported media type.'],
  422: ['UNPROCESSABLE_REQUEST', 'Unable to process request.'],
  429: ['RATE_LIMITED', 'Too many requests.'],
  503: ['DEPENDENCY_UNAVAILABLE', 'Service unavailable.'],
};
export class ProductImageError extends HttpException {
  constructor(readonly code: string, status: number) {
    super(code, status);
  }
}
export class CatalogMutationError extends HttpException {
  constructor(
    readonly safeCode:
      | 'STALE_PRODUCT_VERSION'
      | 'PUBLISHED_PRODUCT_READ_ONLY'
      | 'PUBLISH_VALIDATION_FAILED',
    readonly reasonCodes: string[] = [],
  ) {
    super('Catalog mutation unavailable.', safeCode === 'PUBLISH_VALIDATION_FAILED' ? 422 : 409);
  }
}
export class CheckoutError extends HttpException {
  constructor(
    readonly safeCode:
      | 'CHECKOUT_DISABLED'
      | 'QUOTE_INVALID'
      | 'QUOTE_EXPIRED'
      | 'PRODUCT_UNAVAILABLE'
      | 'QUOTE_STALE'
      | 'IDEMPOTENCY_CONFLICT'
      | 'CHECKOUT_RETRY_REQUIRED'
      | 'DISCOUNT_INVALID'
      | 'DISCOUNT_UNAVAILABLE'
      | 'DISCOUNT_NOT_APPLICABLE'
      | 'DISCOUNT_MIN_ORDER'
      | 'DISCOUNT_PAYMENT_MINIMUM'
      | 'DISCOUNT_LIMIT_REACHED'
      | 'DISCOUNTS_UNAVAILABLE'
      | 'DISCOUNT_RATE_LIMITED',
  ) {
    super('Checkout unavailable.',
      safeCode === 'CHECKOUT_DISABLED' || safeCode === 'DISCOUNTS_UNAVAILABLE' ? 503
        : safeCode === 'DISCOUNT_RATE_LIMITED' ? 429
          : safeCode.startsWith('DISCOUNT_') ? 422 : 409,
    );
  }
}
export class PaymentV2Error extends HttpException {
  constructor(
    readonly safeCode:
      | 'PAYMENT_DISABLED'
      | 'WEBHOOK_INVALID_SIGNATURE'
      | 'PAYMENT_AMOUNT_MISMATCH'
      | 'PAYMENT_REVIEW_REQUIRED'
      | 'PAYMENT_RETRY_REQUIRED',
  ) {
    super(
      'Payment unavailable.',
      safeCode === 'PAYMENT_DISABLED' ? 503 : safeCode === 'WEBHOOK_INVALID_SIGNATURE' ? 400 : 409,
    );
  }
}
export class FulfillmentV2Error extends HttpException {
  constructor(
    readonly safeCode:
      | 'FULFILLMENT_DISABLED'
      | 'SUPPLIER_CAPABILITY_UNAVAILABLE'
      | 'SUPPLIER_FUNDING_UNAVAILABLE'
      | 'PURCHASE_REVIEW_REQUIRED'
      | 'PURCHASE_RETRY_REQUIRED'
      | 'EVIDENCE_INVALID_SIGNATURE'
      | 'EVIDENCE_CONFLICT'
      | 'EVIDENCE_OWNERSHIP_UNPROVEN',
  ) {
    super(
      'Fulfillment unavailable.',
      safeCode === 'FULFILLMENT_DISABLED'
        ? 503
        : safeCode === 'EVIDENCE_INVALID_SIGNATURE'
          ? 400
          : 409,
    );
  }
}
export class CustomerV2Error extends HttpException {
  constructor(
    readonly safeCode:
      | 'REFUND_V1_OWNER_ACTIVE'
      | 'REFUND_NOT_ELIGIBLE'
      | 'PAYMENT_CAPTURE_NOT_VERIFIED'
      | 'CUSTOMER_DATA_UNAVAILABLE',
  ) {
    super('Customer operation unavailable.', 503);
  }
}
export function errorEnvelope(status: number, requestId: string) {
  const [code, message] = errors[status] ?? ['INTERNAL_ERROR', 'Internal server error.'];
  return { error: { code, message }, requestId };
}
export class AdminMutationError extends HttpException {
  constructor(
    readonly safeCode:
      | 'ADMIN_WRITES_DISABLED'
      | 'REVISION_CONFLICT'
      | 'RESOURCE_CONFLICT'
      | 'INVALID_REFERENCE'
      | 'DISCOUNT_CODE_EXISTS'
      | 'DISCOUNT_CONFLICT'
      | 'DISCOUNT_NOT_FOUND'
      | 'DISCOUNT_SCOPE_INVALID'
      | 'DISCOUNT_RULES_LOCKED'
      | 'ADMIN_OWNER_REQUIRED'
      | 'SETTINGS_WRITE_UNAVAILABLE'
      | 'INVALID_SETTINGS_PATCH'
      | 'SETTINGS_WRITE_FAILED',
  ) {
    super(
      'Admin mutation unavailable.',
      safeCode === 'ADMIN_WRITES_DISABLED'
        ? 503
        : safeCode === 'SETTINGS_WRITE_UNAVAILABLE' || safeCode === 'SETTINGS_WRITE_FAILED'
          ? 503
          : safeCode === 'ADMIN_OWNER_REQUIRED'
            ? 403
            : safeCode === 'INVALID_SETTINGS_PATCH'
              ? 400
        : safeCode === 'DISCOUNT_NOT_FOUND'
          ? 404
          : safeCode === 'INVALID_REFERENCE' || safeCode === 'DISCOUNT_SCOPE_INVALID'
            ? 400
            : 409,
    );
  }
}

export function sendSafeError(error: unknown, request: FastifyRequest, reply: FastifyReply) {
  const path = request.url.split('?')[0] ?? '';
  const isPayosWebhook =
    request.method === 'POST' &&
    (path === '/api/v2/payment/webhooks/payos' || path === '/api/v2/webhooks/payos');
  if (isPayosWebhook) {
    const rawStatus =
      error instanceof HttpException
        ? error.getStatus()
        : error && typeof error === 'object' && 'statusCode' in error
          ? error.statusCode
          : undefined;
    if (rawStatus === 400 || rawStatus === 413)
      return reply.code(rawStatus).send({ error: 'payment_webhook_rejected', requestId: request.id });
    return reply.code(503).send({ error: 'payment_webhook_rejected', requestId: request.id });
  }
  if (error instanceof BotContentError) {
    return reply.code(error.status).send({ error: { code: error.code }, requestId: request.id });
  }
  if (error instanceof ProductImageError) {
    if (error.code === 'PRODUCT_IMAGE_RATE_LIMITED') reply.header('retry-after', '60');
    return reply.code(error.getStatus()).send({ error: { code: error.code }, requestId: request.id });
  }
  if (error instanceof CatalogTrafficError) {
    if (error.safeCode === 'CATALOG_RATE_LIMITED') reply.header('retry-after', '60');
    return reply
      .code(error.getStatus())
      .send({ error: { code: error.safeCode }, requestId: request.id });
  }
  const legacyCode = error instanceof Error ? error.message : undefined;
  let legacyStatus: number | undefined;
  if (legacyCode) {
    if (
      /^(?:INVALID_|CUSTOMER_.*INVALID|TELEGRAM_SECRET_INVALID|PRODUCT_IMAGE_INVALID|BOT_CONTENT_INVALID)/.test(
        legacyCode,
      )
    )
      legacyStatus = 400;
    else if (/(?:NOT_FOUND|_NOT_FOUND)$/.test(legacyCode)) legacyStatus = 404;
    else if (/(?:FORBIDDEN|OWNER_REQUIRED|SECRET_INVALID)/.test(legacyCode)) legacyStatus = 403;
    else if (/(?:DISABLED|UNAVAILABLE|CONFIGURATION|PROCESSING)/.test(legacyCode))
      legacyStatus = 503;
    else if (/(?:CONFLICT|STALE|BUSY|CAPABILITY)/.test(legacyCode)) legacyStatus = 409;
  }
  const rawStatus =
    error instanceof HttpException
      ? error.getStatus()
      : error && typeof error === 'object' && 'statusCode' in error
        ? error.statusCode
        : (legacyStatus ?? 500);
  const status =
    typeof rawStatus === 'number' && errors[rawStatus] ? rawStatus : (legacyStatus ?? 500);
  const envelope = errorEnvelope(status, request.id);
  if (status === 503 && path.startsWith('/api/v2/customer/'))
    envelope.error.code = 'CUSTOMER_DATA_UNAVAILABLE';
  if (status === 503 && request.method === 'GET' && path.startsWith('/api/v2/admin/'))
    envelope.error.code = 'ADMIN_READ_FAILED';
  if (legacyCode && status < 500 && /^[A-Z][A-Z0-9_]{2,96}$/.test(legacyCode))
    envelope.error.code = legacyCode;
  if (
    error instanceof CatalogMutationError ||
    error instanceof AdminMutationError ||
    error instanceof CheckoutError ||
    error instanceof PaymentV2Error ||
    error instanceof FulfillmentV2Error ||
    error instanceof CustomerV2Error
    || error instanceof CatalogTrafficError
  )
    envelope.error.code = error.safeCode;
  if (error instanceof CatalogMutationError && error.reasonCodes.length)
    (envelope.error as { code: string; message: string; reasonCodes?: string[] }).reasonCodes = error.reasonCodes;
  return reply.code(status).send(envelope);
}

@Catch()
export class ApiV2ExceptionFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp();
    sendSafeError(error, http.getRequest<FastifyRequest>(), http.getResponse<FastifyReply>());
  }
}

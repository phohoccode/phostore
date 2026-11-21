import { Catch, HttpException, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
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
  429: ['RATE_LIMITED', 'Too many requests.'],
  503: ['DEPENDENCY_UNAVAILABLE', 'Service unavailable.'],
};
export class CatalogMutationError extends HttpException {
  constructor(readonly safeCode: 'STALE_PRODUCT_VERSION' | 'PUBLISHED_PRODUCT_READ_ONLY') {
    super('Catalog mutation unavailable.', 409);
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
      | 'CHECKOUT_RETRY_REQUIRED',
  ) {
    super('Checkout unavailable.', safeCode === 'CHECKOUT_DISABLED' ? 503 : 409);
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
      'REFUND_V1_OWNER_ACTIVE' | 'REFUND_NOT_ELIGIBLE' | 'PAYMENT_CAPTURE_NOT_VERIFIED',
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
      | 'DISCOUNT_RULES_LOCKED',
  ) {
    super(
      'Admin mutation unavailable.',
      safeCode === 'ADMIN_WRITES_DISABLED' ? 503 : safeCode === 'INVALID_REFERENCE' ? 400 : 409,
    );
  }
}

export function sendSafeError(error: unknown, request: FastifyRequest, reply: FastifyReply) {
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
  if (legacyCode && status < 500 && /^[A-Z][A-Z0-9_]{2,96}$/.test(legacyCode))
    envelope.error.code = legacyCode;
  if (
    error instanceof CatalogMutationError ||
    error instanceof AdminMutationError ||
    error instanceof CheckoutError ||
    error instanceof PaymentV2Error ||
    error instanceof FulfillmentV2Error ||
    error instanceof CustomerV2Error
  )
    envelope.error.code = error.safeCode;
  return reply.code(status).send(envelope);
}

@Catch()
export class ApiV2ExceptionFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp();
    sendSafeError(error, http.getRequest<FastifyRequest>(), http.getResponse<FastifyReply>());
  }
}

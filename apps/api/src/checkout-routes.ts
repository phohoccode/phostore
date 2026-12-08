import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import {
  PaymentError,
  parsePurchaseInputs,
  SUPPLIER_BALANCE_SUPPORT_URL,
  websiteCheckoutOwner,
} from '@sumistore/payments';
import type { ApiOptions } from './server.js';
import { RateLimitRejection, sendRateLimit } from './rate-limit-service.js';
import {
  publicCheckoutBody,
  websiteCartQuoteBody,
  requireWebsiteCustomer,
} from './server-shared.js';
export function registerCheckoutRoutes(app: FastifyInstance, options: ApiOptions) {
  const balanceError = (error: PaymentError) =>
    ['SUPPLIER_BALANCE_INSUFFICIENT', 'SUPPLIER_BALANCE_UNAVAILABLE'].includes(error.code)
      ? {
          code: error.code,
          message: 'Sản phẩm hiện tạm thời chưa thể thanh toán. Vui lòng liên hệ hỗ trợ.',
          supportUrl: SUPPLIER_BALANCE_SUPPORT_URL,
        }
      : null;
  async function rejectIfWebsiteMaintenance(request: FastifyRequest, reply: FastifyReply) {
    if (!options.readWebsiteMaintenance) return false;
    try {
      const state = await options.readWebsiteMaintenance();
      if (!state.enabled) return false;
      reply.code(503).send({
        error: {
          code: 'WEBSITE_MAINTENANCE',
          message: state.message,
          expectedEndAt: state.expectedEndAt,
        },
        requestId: request.id,
      });
      return true;
    } catch {
      return false;
    }
  }
  app.post('/checkout/quote', async (request: FastifyRequest, reply: FastifyReply) => {
    reply.header('Cache-Control', 'no-store, private');
    if (await rejectIfWebsiteMaintenance(request, reply)) return reply;
    if (!options.payments?.publicWebsiteCheckoutEnabled)
      return reply.code(503).send({ error: 'website_checkout_unavailable', requestId: request.id });
    const identity = await requireWebsiteCustomer(options, request, reply);
    if (!identity) return reply;
    const parsed = websiteCartQuoteBody.safeParse(request.body);
    if (!parsed.success || !identity)
      return reply.code(parsed.success ? 401 : 400).send({
        error: { code: parsed.success ? 'CUSTOMER_AUTH_REQUIRED' : 'INVALID_CART' },
        requestId: request.id,
      });
    const limited = await options.rateLimit?.check('checkout-quote', identity.customerId);
    if (limited) return sendRateLimit(request, reply, limited);
    try {
      const items = parsed.data.items.map((item) => {
        const purchaseInputs = parsePurchaseInputs(item.purchaseInputs);
        return purchaseInputs
          ? {
              productId: item.productId.replace(/^product-/, ''),
              quantity: item.quantity,
              purchaseInputs,
            }
          : { productId: item.productId.replace(/^product-/, ''), quantity: item.quantity };
      });
      return {
        data: await options.payments.websiteQuote(
          identity.customerId,
          items,
          parsed.data.discountCode,
        ),
        requestId: request.id,
      };
    } catch (error) {
      if (error instanceof PaymentError)
        return reply
          .code(error.statusCode)
          .send({ error: balanceError(error) ?? { code: error.code }, requestId: request.id });
      return reply
        .code(503)
        .send({ error: { code: 'CHECKOUT_UNAVAILABLE' }, requestId: request.id });
    }
  });
  app.post('/checkout', async (request: FastifyRequest, reply: FastifyReply) => {
    reply.header('Cache-Control', 'no-store, private');
    if (await rejectIfWebsiteMaintenance(request, reply)) return reply;
    if (!options.payments?.publicWebsiteCheckoutEnabled)
      return reply.code(503).send({ error: 'website_checkout_unavailable', requestId: request.id });
    const parsed = publicCheckoutBody.safeParse(request.body);
    if (!parsed.success)
      return reply.code(400).send({ error: 'invalid_checkout_request', requestId: request.id });
    const identity = await requireWebsiteCustomer(options, request, reply);
    if (!identity) return reply;
    const key = parsed.data.idempotencyKey ?? parsed.data.checkoutKey!;
    const admission = options.rateLimit?.admission('checkout-create', identity.customerId);
    try {
      const data = parsed.data.productId
        ? await options.payments.websiteCheckout(
            identity.customerId,
            parsed.data.productId.replace(/^product-/i, ''),
            key,
            parsed.data.quantity,
            parsed.data.quoteToken,
            parsePurchaseInputs(parsed.data.purchaseInputs),
            parsed.data.discountCode,
            parsed.data.paymentMethod,
            ...(admission ? [admission] as const : []),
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
            parsed.data.discountCode,
            parsed.data.paymentMethod,
            ...(admission ? [admission] as const : []),
          );
      return {
        data,
        requestId: request.id,
      };
    } catch (error) {
      if (error instanceof RateLimitRejection) return sendRateLimit(request, reply, error.limit);
      if (error instanceof PaymentError)
        return reply
          .code(error.statusCode)
          .send({ error: balanceError(error) ?? error.code, requestId: request.id });
      return reply.code(503).send({ error: 'checkout_unavailable', requestId: request.id });
    }
  });
  app.get('/checkout/:token', async (request: FastifyRequest, reply: FastifyReply) => {
    if (!options.payments?.publicWebsitePaymentEnabled)
      return reply.code(503).send({ error: 'website_checkout_unavailable', requestId: request.id });
    const parsed = z
      .object({ token: z.string().regex(/^[A-Za-z0-9_-]{24}$/) })
      .safeParse(request.params);
    if (!parsed.success)
      return reply.code(400).send({ error: 'invalid_checkout_token', requestId: request.id });
    const identity = await requireWebsiteCustomer(options, request, reply);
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
}

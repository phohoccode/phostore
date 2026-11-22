import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { attachmentDisposition } from '@sumistore/fulfillment/zip-delivery';
import { PaymentError } from '@sumistore/payments';
import { CustomerDashboardError, type CustomerDashboard } from './customer-dashboard.js';
import type { ApiOptions } from './server.js';
import { RateLimitRejection, sendRateLimit } from './rate-limit-service.js';
export function registerCustomerRoutes(
  app: FastifyInstance,
  options: ApiOptions,
  customerDashboard: CustomerDashboard | undefined,
) {
  app.register(
    async (customer: FastifyInstance) => {
      const dataUnavailable = (reply: FastifyReply, request: FastifyRequest) =>
        reply
          .code(503)
          .send({ error: { code: 'CUSTOMER_DATA_UNAVAILABLE' }, requestId: request.id });
      customer.addHook('onRequest', async (request: FastifyRequest, reply) => {
        if (/^\/customer\/wallet(?:\/|$)/.test(request.routeOptions.url ?? ''))
          reply.header('Cache-Control', 'no-store, private');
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
      customer.get('/wallet', async (request, reply) => {
        if (!options.payments) return dataUnavailable(reply, request);
        try {
          return {
            data: await options.payments.walletBalance(request.customerIdentity!.customerId),
            requestId: request.id,
          };
        } catch {
          return dataUnavailable(reply, request);
        }
      });
      customer.get('/wallet/transactions', async (request, reply) => {
        if (!options.payments) return dataUnavailable(reply, request);
        const parsed = z
          .object({
            limit: z.coerce.number().int().min(1).max(100).default(25),
            cursor: z.string().max(256).optional(),
          })
          .strict()
          .safeParse(request.query);
        if (!parsed.success)
          return reply
            .code(400)
            .send({ error: { code: 'INVALID_WALLET_QUERY' }, requestId: request.id });
        try {
          return {
            data: await options.payments.walletTransactions(
              request.customerIdentity!.customerId,
              parsed.data.limit,
              parsed.data.cursor,
            ),
            requestId: request.id,
          };
        } catch (error) {
          if (error instanceof PaymentError)
            return reply
              .code(error.statusCode)
              .send({ error: { code: error.code }, requestId: request.id });
          return dataUnavailable(reply, request);
        }
      });
      customer.get('/wallet/topups', async (request, reply) => {
        if (!options.payments) return dataUnavailable(reply, request);
        const parsed = z
          .object({ limit: z.coerce.number().int().min(1).max(100).default(25) })
          .strict()
          .safeParse(request.query);
        if (!parsed.success)
          return reply
            .code(400)
            .send({ error: { code: 'INVALID_WALLET_QUERY' }, requestId: request.id });
        try {
          return {
            data: await options.payments.walletTopups(
              request.customerIdentity!.customerId,
              parsed.data.limit,
            ),
            requestId: request.id,
          };
        } catch {
          return dataUnavailable(reply, request);
        }
      });
      customer.post('/wallet/topups', async (request, reply) => {
        if (!options.payments) return dataUnavailable(reply, request);
        const parsed = z
          .object({
            amountVnd: z.number().int().safe(),
            idempotencyKey: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/),
          })
          .strict()
          .safeParse(request.body);
        if (!parsed.success)
          return reply
            .code(422)
            .send({ error: { code: 'INVALID_TOPUP_REQUEST' }, requestId: request.id });
        const admission = options.rateLimit?.admission('wallet-topup-create', request.customerIdentity!.customerId);
        try {
          return {
            data: await options.payments.createWalletTopup(
              request.customerIdentity!.customerId,
              parsed.data.amountVnd,
              parsed.data.idempotencyKey,
              ...(admission ? [admission] as const : []),
            ),
            requestId: request.id,
          };
        } catch (error) {
          if (error instanceof RateLimitRejection) return sendRateLimit(request, reply, error.limit);
          if (error instanceof PaymentError)
            return reply
              .code(error.statusCode)
              .send({ error: { code: error.code }, requestId: request.id });
          return dataUnavailable(reply, request);
        }
      });
      customer.get('/wallet/topups/:id', async (request, reply) => {
        if (!options.payments) return dataUnavailable(reply, request);
        const parsed = z.object({ id: z.string().uuid() }).strict().safeParse(request.params);
        if (!parsed.success)
          return reply
            .code(400)
            .send({ error: { code: 'INVALID_TOPUP_ID' }, requestId: request.id });
        try {
          return {
            data: await options.payments.walletTopupStatus(
              request.customerIdentity!.customerId,
              parsed.data.id,
            ),
            requestId: request.id,
          };
        } catch (error) {
          if (error instanceof PaymentError)
            return reply
              .code(error.statusCode)
              .send({ error: { code: error.code }, requestId: request.id });
          return dataUnavailable(reply, request);
        }
      });
      customer.get('/wallet/payments', async (request, reply) => {
        if (!options.payments) return dataUnavailable(reply, request);
        const parsed = z
          .object({ limit: z.coerce.number().int().min(1).max(100).default(25) })
          .strict()
          .safeParse(request.query);
        if (!parsed.success)
          return reply
            .code(400)
            .send({ error: { code: 'INVALID_WALLET_QUERY' }, requestId: request.id });
        try {
          return {
            data: await options.payments.walletPayments(
              request.customerIdentity!.customerId,
              parsed.data.limit,
            ),
            requestId: request.id,
          };
        } catch {
          return dataUnavailable(reply, request);
        }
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
}

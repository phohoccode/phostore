import type { FastifyInstance, FastifyRequest } from 'fastify';
import { PaymentError } from '@sumistore/payments';
import type { ApiOptions } from './server.js';
import { registerCatalogRoutes } from './catalog-routes.js';
import { registerPaymentRoutes } from './payment-routes.js';
import { registerFulfillmentRoutes } from './fulfillment-routes.js';
import { registerAdminReadRoutes } from './admin-read-routes.js';
import { registerBotContentRoutes } from './bot-content-routes.js';
import { registerCanbosoReadRoutes } from './canboso-routes.js';
import { registerVuaviaRoutes } from './vuavia-routes.js';
import { registerOrderResolutionRoutes } from './order-resolution-routes.js';
import { registerAdminAnnouncementRoutes } from './announcements-routes.js';
import { registerAdminDiscountRoutes } from './discount-routes.js';
import { z } from 'zod';
export function registerAdminRoutes(app: FastifyInstance, options: ApiOptions) {
  app.register(
    async (admin: FastifyInstance) => {
      admin.addHook('onRequest', async (request: FastifyRequest, reply) => {
        if (/^\/admin\/wallet(?:s|[-/]|$)/.test(request.routeOptions.url ?? ''))
          reply.header('Cache-Control', 'no-store, private');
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
      if (options.catalog)
        registerCatalogRoutes(admin, {
          ...options.catalog,
          canbosoRead: options.canbosoRead ?? options.catalog.canbosoRead,
          vuaviaRead: options.vuaviaRead ?? options.catalog.vuaviaRead,
        });
      if (options.canbosoRead)
        admin.register(async (scope) => registerCanbosoReadRoutes(scope, options.canbosoRead!));
      if (options.vuaviaRead)
        admin.register(async (scope) => registerVuaviaRoutes(scope, options.vuaviaRead!));
      if (options.payments)
        admin.register(async (scope) => registerPaymentRoutes(scope, options.payments!));
      if (options.fulfillment)
        admin.register(async (scope) => registerFulfillmentRoutes(scope, options.fulfillment!));
      registerAdminReadRoutes(admin, {
        repository: options.adminRead,
        settings: options.adminSettings,
        updateSettings: options.updateAdminSettings,
      });
      if (options.announcements) registerAdminAnnouncementRoutes(admin, options.announcements);
      if (options.discounts)
        admin.register(async (scope) => registerAdminDiscountRoutes(scope, options.discounts!));
      if (options.orderResolution)
        admin.register(async (scope) =>
          registerOrderResolutionRoutes(scope, options.orderResolution!),
        );
      admin.get('/wallets', async (request, reply) => {
        if (!options.databasePool)
          return reply
            .code(503)
            .send({ error: { code: 'WALLET_ADMIN_UNAVAILABLE' }, requestId: request.id });
        const parsed = z
          .object({
            limit: z.coerce.number().int().min(1).max(100).default(25),
            status: z
              .string()
              .regex(/^[A-Z_]{1,40}$/)
              .optional(),
          })
          .strict()
          .safeParse(request.query);
        if (!parsed.success)
          return reply.code(400).send({ error: { code: 'INVALID_QUERY' }, requestId: request.id });
        const values: unknown[] = [];
        const where = parsed.data.status ? 'WHERE t.status=$1' : '';
        if (parsed.data.status) values.push(parsed.data.status);
        values.push(parsed.data.limit);
        const topups = await options.databasePool.query(
          `SELECT t.id,t.customer_id,t.amount_vnd,t.currency,t.status,t.payos_order_code,t.expires_at,t.created_at,
                  w.available_balance_vnd
           FROM wallet_topups t JOIN customer_wallets w ON w.customer_id=t.customer_id
           ${where} ORDER BY t.created_at DESC,t.id DESC LIMIT $${values.length}`,
          values,
        );
        return {
          data: {
            topups: topups.rows.map((row) => ({
              id: String(row.id),
              customerId: String(row.customer_id),
              amountVnd: Number(row.amount_vnd),
              currency: 'VND',
              status: String(row.status),
              payosOrderCode: Number(row.payos_order_code),
              walletBalanceVnd: Number(row.available_balance_vnd),
              expiresAt: new Date(row.expires_at).toISOString(),
              createdAt: new Date(row.created_at).toISOString(),
            })),
          },
          requestId: request.id,
        };
      });
      admin.get('/wallet-transactions', async (request, reply) => {
        if (!options.databasePool)
          return reply
            .code(503)
            .send({ error: { code: 'WALLET_ADMIN_UNAVAILABLE' }, requestId: request.id });
        const parsed = z
          .object({ limit: z.coerce.number().int().min(1).max(100).default(25) })
          .strict()
          .safeParse(request.query);
        if (!parsed.success)
          return reply.code(400).send({ error: { code: 'INVALID_QUERY' }, requestId: request.id });
        const rows = await options.databasePool.query(
          `SELECT id,customer_id,direction,operation_type,amount_vnd,source_type,source_id,balance_before_vnd,balance_after_vnd,created_at
           FROM wallet_ledger_entries ORDER BY created_at DESC,id DESC LIMIT $1`,
          [parsed.data.limit],
        );
        return {
          data: {
            items: rows.rows.map((row) => ({
              id: String(row.id),
              customerId: String(row.customer_id),
              direction: row.direction,
              operationType: row.operation_type,
              amountVnd: Number(row.amount_vnd),
              sourceType: row.source_type,
              sourceId: String(row.source_id),
              balanceBeforeVnd: Number(row.balance_before_vnd),
              balanceAfterVnd: Number(row.balance_after_vnd),
              createdAt: new Date(row.created_at).toISOString(),
            })),
          },
          requestId: request.id,
        };
      });
      admin.get('/wallet-reconciliation', async (request, reply) => {
        if (!options.payments)
          return reply
            .code(503)
            .send({ error: { code: 'WALLET_ADMIN_UNAVAILABLE' }, requestId: request.id });
        try {
          return { data: await options.payments.walletReconciliation(), requestId: request.id };
        } catch {
          return reply
            .code(503)
            .send({ error: { code: 'WALLET_RECONCILIATION_UNAVAILABLE' }, requestId: request.id });
        }
      });
      admin.post('/wallet/orders/:id/refund', async (request, reply) => {
        if (request.adminIdentity?.role !== 'owner' || !options.payments)
          return reply.code(request.adminIdentity?.role === 'owner' ? 503 : 403).send({
            error: {
              code:
                request.adminIdentity?.role === 'owner'
                  ? 'WALLET_ADMIN_UNAVAILABLE'
                  : 'OWNER_REQUIRED',
            },
            requestId: request.id,
          });
        const params = z.object({ id: z.string().uuid() }).strict().safeParse(request.params);
        const body = z
          .object({ reason: z.string().trim().min(3).max(500) })
          .strict()
          .safeParse(request.body);
        if (!params.success || !body.success)
          return reply
            .code(422)
            .send({ error: { code: 'INVALID_WALLET_REFUND' }, requestId: request.id });
        try {
          await options.payments.refundWalletOrder(
            params.data.id,
            request.adminIdentity.subject,
            body.data.reason,
          );
          return { data: { orderId: params.data.id, status: 'REFUNDED' }, requestId: request.id };
        } catch (error) {
          if (error instanceof PaymentError)
            return reply
              .code(error.statusCode)
              .send({ error: { code: error.code }, requestId: request.id });
          return reply
            .code(503)
            .send({ error: { code: 'WALLET_ADMIN_UNAVAILABLE' }, requestId: request.id });
        }
      });
      admin.register(async (scope) => registerBotContentRoutes(scope, options.botContent));
      admin.get('/status', async (_request: FastifyRequest, reply) =>
        reply.code(503).send({ error: 'admin_status_unavailable' }),
      );
    },
    { prefix: '/admin' },
  );
}

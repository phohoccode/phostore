import type { FastifyInstance, FastifyRequest } from 'fastify';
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
export function registerAdminRoutes(app: FastifyInstance, options: ApiOptions) {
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
      admin.register(async (scope) => registerBotContentRoutes(scope, options.botContent));
      admin.get('/status', async (_request: FastifyRequest, reply) =>
        reply.code(503).send({ error: 'admin_status_unavailable' }),
      );
    },
    { prefix: '/admin' },
  );
}

import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { SupplierReadError, type VuaviaReadService } from '@sumistore/catalog';

const pagination = z
  .object({
    page: z.coerce.number().int().min(0).max(9999).default(0),
    size: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();
const products = pagination.extend({
  q: z.string().max(200).optional(),
  categoryId: z.coerce.number().int().positive().safe().optional(),
  sort: z.enum(['newest', 'price_asc', 'price_desc']).optional(),
});
export function registerVuaviaRoutes(app: FastifyInstance, service: VuaviaReadService) {
  app.setErrorHandler((error, request, reply) => {
    const code = error instanceof SupplierReadError ? error.code : 'VUAVIA_READ_FAILED';
    const status = error instanceof SupplierReadError ? error.httpStatus : 503;
    request.log.warn(
      { requestId: request.id, supplierId: 'vuavia', code },
      'supplier operation failed',
    );
    if (error instanceof SupplierReadError && error.retryAfterMs > 0)
      reply.header('retry-after', String(Math.ceil(error.retryAfterMs / 1000)));
    return reply.code(status).send({ error: { code }, requestId: request.id });
  });
  app.get('/suppliers/vuavia/status', async (request) => ({
    data: await service.status(),
    requestId: request.id,
  }));
  app.get('/suppliers/vuavia/balance', async (request) => ({
    data: { snapshot: await service.snapshot('balance') },
    requestId: request.id,
  }));
  app.get('/suppliers/vuavia/products', async (request) => {
    const query = products.safeParse(request.query);
    if (!query.success) throw new SupplierReadError('INVALID_QUERY', 400);
    return { data: await service.listProducts(query.data), requestId: request.id };
  });
  app.get('/suppliers/vuavia/orders', async (request) => {
    const query = pagination.safeParse(request.query);
    if (!query.success) throw new SupplierReadError('INVALID_QUERY', 400);
    return { data: await service.listOrders(query.data), requestId: request.id };
  });
  app.get('/suppliers/vuavia/orders/:id', async (request) => {
    const params = z
      .object({ id: z.coerce.number().int().positive().safe() })
      .safeParse(request.params);
    if (!params.success || Object.keys(request.query as object).length)
      throw new SupplierReadError('INVALID_QUERY', 400);
    return { data: await service.order(params.data.id), requestId: request.id };
  });
  app.get('/suppliers/vuavia/reconciliation', async (request) => {
    const query = pagination.safeParse(request.query);
    if (!query.success) throw new SupplierReadError('INVALID_QUERY', 400);
    return {
      data: await service.reconciliation(query.data.page, query.data.size),
      requestId: request.id,
    };
  });
  app.post('/suppliers/vuavia/refresh', async (request) => {
    if (request.headers.origin || request.headers['sec-fetch-site'] === 'cross-site')
      throw new SupplierReadError('ORIGIN_FORBIDDEN', 403);
    const body = z
      .object({ endpoint: z.enum(['products', 'balance', 'orders']) })
      .strict()
      .safeParse(request.body);
    if (!body.success || Object.keys(request.query as object).length)
      throw new SupplierReadError('INVALID_INPUT', 400);
    return {
      data: { snapshot: await service.refresh(body.data.endpoint, request.adminIdentity!.subject) },
      requestId: request.id,
    };
  });
  app.post('/suppliers/vuavia/reconciliation/:orderId/reference', async (request) => {
    if (request.adminIdentity?.role !== 'owner') throw new SupplierReadError('OWNER_REQUIRED', 403);
    if (request.headers.origin || request.headers['sec-fetch-site'] === 'cross-site')
      throw new SupplierReadError('ORIGIN_FORBIDDEN', 403);
    const params = z.object({ orderId: z.string().uuid() }).safeParse(request.params);
    const body = z
      .object({
        externalOrderId: z.number().int().positive().safe(),
        verificationReference: z.string().trim().min(10).max(500),
        confirmedWithSupplier: z.literal(true),
      })
      .strict()
      .safeParse(request.body);
    if (!params.success || !body.success || Object.keys(request.query as object).length)
      throw new SupplierReadError('INVALID_INPUT', 400);
    return {
      data: await service.bindReference(
        params.data.orderId,
        body.data.externalOrderId,
        body.data.verificationReference,
        request.adminIdentity!.subject,
      ),
      requestId: request.id,
    };
  });
}

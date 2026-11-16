import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { SupplierReadError, type CanbosoReadService } from '@sumistore/catalog';
const pagination = z
  .object({
    page: z.coerce.number().int().min(1).max(100).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strict();
const refresh = z.object({ endpoint: z.enum(['products', 'balance', 'orders']) }).strict();
export function registerCanbosoReadRoutes(app: FastifyInstance, service: CanbosoReadService) {
  app.addHook('onRequest', async (_request, reply) => {
    reply.header('cache-control', 'no-store');
  });
  app.setErrorHandler((error, request, reply) => {
    const code = error instanceof SupplierReadError ? error.code : 'CANBOSO_READ_FAILED';
    const status = error instanceof SupplierReadError ? error.httpStatus : 503;
    if (error instanceof SupplierReadError && error.retryAfterMs > 0)
      reply.header('retry-after', String(Math.ceil(error.retryAfterMs / 1000)));
    request.log.warn(
      { requestId: request.id, supplier_id: 'canboso', code },
      'supplier read request failed',
    );
    return reply.code(status).send({
      error: {
        code,
        ...(error instanceof SupplierReadError && error.retryAfterMs > 0
          ? { retryAfterSeconds: Math.ceil(error.retryAfterMs / 1000) }
          : {}),
      },
      requestId: request.id,
    });
  });
  for (const endpoint of ['products', 'balance', 'orders'] as const) {
    app.get(`/suppliers/canboso/${endpoint}`, async (request) => {
      const parsed =
        endpoint === 'balance'
          ? z.object({}).strict().safeParse(request.query)
          : pagination.safeParse(request.query);
      if (!parsed.success) throw new SupplierReadError('INVALID_QUERY', 400);
      const page = 'page' in parsed.data ? Number(parsed.data.page) : 1;
      const limit = 'limit' in parsed.data ? Number(parsed.data.limit) : 50;
      return {
        data: { snapshot: await service.snapshot(endpoint, page, limit) },
        requestId: request.id,
      };
    });
  }
  // Server-to-server bearer auth, inherited from /admin. No browser/cookie mutation path.
  app.post('/suppliers/canboso/refresh', async (request) => {
    if (request.headers.origin || request.headers['sec-fetch-site'] === 'cross-site')
      throw new SupplierReadError('ORIGIN_FORBIDDEN', 403);
    const parsed = refresh.safeParse(request.body);
    if (!parsed.success || Object.keys(request.query as object).length)
      throw new SupplierReadError('INVALID_INPUT', 400);
    return {
      data: { snapshot: await service.refresh(parsed.data.endpoint) },
      requestId: request.id,
    };
  });
}

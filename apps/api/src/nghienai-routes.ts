import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { SupplierReadError, type NghienaiReadService } from '@sumistore/catalog';

const refresh = z.object({ endpoint: z.enum(['products', 'balance', 'orders']) }).strict();

export function registerNghienaiRoutes(app: FastifyInstance, service: NghienaiReadService) {
  app.addHook('onRequest', async (_request, reply) => {
    reply.header('cache-control', 'no-store');
  });
  app.setErrorHandler((error, request, reply) => {
    const code = error instanceof SupplierReadError ? error.code : 'NGHIENAI_READ_FAILED';
    const status = error instanceof SupplierReadError ? error.httpStatus : 503;
    if (error instanceof SupplierReadError && error.retryAfterMs > 0)
      reply.header('retry-after', String(Math.ceil(error.retryAfterMs / 1000)));
    request.log.warn(
      { requestId: request.id, supplierId: 'nghienai', code },
      'supplier operation failed',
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

  app.get('/suppliers/nghienai/status', async (request) => ({
    data: await service.status(),
    requestId: request.id,
  }));

  for (const endpoint of ['products', 'balance', 'orders'] as const) {
    app.get(`/suppliers/nghienai/${endpoint}`, async (request) => {
      if (Object.keys(request.query as object).length)
        throw new SupplierReadError('INVALID_QUERY', 400);
      return {
        data: { snapshot: await service.snapshot(endpoint) },
        requestId: request.id,
      };
    });
  }

  // Server-to-server bearer auth, inherited from /admin. No browser/cookie mutation path.
  app.post('/suppliers/nghienai/refresh', async (request) => {
    if (request.headers.origin || request.headers['sec-fetch-site'] === 'cross-site')
      throw new SupplierReadError('ORIGIN_FORBIDDEN', 403);
    const parsed = refresh.safeParse(request.body);
    if (!parsed.success || Object.keys(request.query as object).length)
      throw new SupplierReadError('INVALID_INPUT', 400);
    return {
      data: {
        snapshot: await service.refresh(
          parsed.data.endpoint,
          request.adminIdentity?.subject ?? 'admin',
        ),
      },
      requestId: request.id,
    };
  });
}

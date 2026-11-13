import type { FastifyInstance } from 'fastify';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import {
  CatalogError,
  CatalogPublishValidationError,
  listQuerySchema,
  type CatalogRepository,
  type CatalogSync,
} from '@sumistore/catalog';
export type CatalogApi = { repository: CatalogRepository; sync?: CatalogSync | undefined };
const uuid = z.object({ id: z.string().uuid() });
const trigger = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('FULL') }).strict(),
  z.object({ kind: z.literal('BALANCE') }).strict(),
  z
    .object({ kind: z.literal('PRODUCT'), productId: z.string().regex(/^[A-Za-z0-9_-]{1,200}$/) })
    .strict(),
  z
    .object({
      kind: z.literal('PARTIAL'),
      search: z.string().max(200).optional(),
      categoryId: z.string().max(200).optional(),
      inStockOnly: z.boolean().optional(),
    })
    .strict(),
]);
export function registerCatalogRoutes(app: FastifyInstance, api: CatalogApi) {
  app.setErrorHandler((error: Error & { statusCode?: number }, request, reply) => {
    const code = error instanceof CatalogError ? error.code : 'CATALOG_INTERNAL_ERROR';
    const status =
      error instanceof CatalogError
        ? error.httpStatus
        : error.statusCode && error.statusCode >= 400 && error.statusCode < 500
          ? error.statusCode
          : 500;
    if (error instanceof CatalogPublishValidationError) {
      const productId = uuid.safeParse(request.params);
      request.log.warn(
        {
          event: 'catalog_publish_rejected',
          requestId: request.id,
          productRef: productId.success
            ? createHash('sha256').update(productId.data.id).digest('hex').slice(0, 16)
            : undefined,
          reasonCodes: error.reasonCodes,
          ...error.diagnostics,
        },
        'catalog publish validation rejected',
      );
    }
    return reply.code(status).send({
      error: {
        code,
        ...(error instanceof CatalogPublishValidationError ? { reasonCodes: error.reasonCodes } : {}),
      },
      requestId: request.id,
    });
  });
  const id = (input: unknown) => {
    const parsed = uuid.safeParse(input);
    if (!parsed.success) throw new CatalogError('INVALID_ID', 400);
    return parsed.data.id;
  };
  app.get('/catalog/categories', async (request) => ({
    data: await api.repository.categories(),
    requestId: request.id,
  }));
  app.get('/catalog/products', async (request) => ({
    data: await (async () => {
      const parsed = listQuerySchema.safeParse(request.query);
      if (!parsed.success) {
        request.log.warn(
          {
            event: 'invalid_admin_query',
            requestId: request.id,
            route: request.routeOptions.url,
            queryKeys: Object.keys(request.query as Record<string, unknown>).sort(),
            issues: parsed.error.issues.map((issue) => ({
              path: issue.path.map(String),
              code: issue.code,
              message: issue.message,
            })),
          },
          'admin query rejected',
        );
        throw new CatalogError('INVALID_QUERY', 400);
      }
      return api.repository.list(parsed.data);
    })(),
    requestId: request.id,
  }));
  app.get('/catalog/products/stats', async (request) => ({
    data: await api.repository.stats(),
    requestId: request.id,
  }));
  app.get('/catalog/products/:id', async (request) => ({
    data: await api.repository.detail(id(request.params)),
    requestId: request.id,
  }));
  app.patch('/catalog/products/:id', async (request) => ({
    data: await api.repository.update(
      id(request.params),
      request.body,
      request.adminIdentity!.subject,
    ),
    requestId: request.id,
  }));
  app.get('/supplier/wallet', async (request) => ({
    data: await api.repository.wallet(),
    requestId: request.id,
  }));
  app.post('/supplier/wallet/refresh', async (request, reply) => {
    if (!api.sync) throw new CatalogError('SUPPLIER_CONFIG_OR_CONSENT_MISSING', 503);
    await api.sync.refreshBalance(request.adminIdentity!.subject);
    reply.header('cache-control', 'no-store');
    return { data: await api.repository.wallet(), requestId: request.id };
  });
  app.get('/catalog/sync-runs', async (request) => ({
    data: await api.repository.runs(),
    requestId: request.id,
  }));
  app.get('/catalog/sync-runs/:id', async (request) => {
    const run = (await api.repository.runs(id(request.params)))[0];
    if (!run) throw new CatalogError('SYNC_RUN_NOT_FOUND', 404);
    return { data: run, requestId: request.id };
  });
  app.post('/catalog/sync-runs', async (request, reply) => {
    const parsed = trigger.safeParse(request.body);
    if (!parsed.success) throw new CatalogError('INVALID_SYNC_REQUEST', 400);
    if (!api.sync) throw new CatalogError('SUPPLIER_CONFIG_OR_CONSENT_MISSING', 503);
    const runId = await api.sync.start(parsed.data, request.adminIdentity!.subject);
    return reply.code(202).send({ data: { id: runId, status: 'RUNNING' }, requestId: request.id });
  });
  app.get('/catalog/health', async (request) => ({
    data: await api.repository.health(),
    requestId: request.id,
  }));
}

/** Customer-safe read-only catalog. This is intentionally separate from the admin route tree. */
export function registerPublicCatalogRoutes(app: FastifyInstance, api: CatalogApi) {
  app.setErrorHandler((error: Error & { statusCode?: number }, request, reply) => {
    const code = error instanceof CatalogError ? error.code : 'CATALOG_INTERNAL_ERROR';
    const status =
      error instanceof CatalogError
        ? error.httpStatus
        : error.statusCode && error.statusCode >= 400 && error.statusCode < 500
          ? error.statusCode
          : 500;
    reply.header('cache-control', 'no-store');
    return reply.code(status).send({ error: { code }, requestId: request.id });
  });
  const cache = (reply: { header(name: string, value: string): unknown }) =>
    reply.header('cache-control', 'public, max-age=30, stale-while-revalidate=60');
  app.get('/catalog/home', async (request, reply) => {
    const data = await api.repository.publicHome();
    cache(reply);
    return { data, requestId: request.id };
  });
  app.get('/catalog/categories', async (request, reply) => {
    const data = await api.repository.publicCategories();
    cache(reply);
    return { data, requestId: request.id };
  });
  app.get('/catalog/products', async (request, reply) => {
    const data = await api.repository.publicList(request.query);
    cache(reply);
    return { data, requestId: request.id };
  });
  app.get('/catalog/products/:slug', async (request, reply) => {
    const slug = (request.params as { slug?: string }).slug ?? '';
    const data = await api.repository.publicDetail(slug);
    cache(reply);
    return { data, requestId: request.id };
  });
}

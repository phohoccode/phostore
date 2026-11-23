import type { FastifyInstance } from 'fastify';
import { CatalogError, listQuerySchema, catalogScopeSchema } from '@sumistore/catalog';
import { catalogId as id, type CatalogApi } from './catalog-route-context.js';
import { catalogCache, statsCache } from './catalog-cache.js';

export function registerCatalogProductRoutes(app: FastifyInstance, api: CatalogApi) {
  app.get('/catalog/categories', async (request) => ({
    data: await api.repository.categories(request.query),
    requestId: request.id,
  }));
  app.get('/catalog/offers', async (request) => ({
    data: await api.repository.offers.list(request.query),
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
    data: await (async () => {
      const parsed = catalogScopeSchema.safeParse(request.query);
      if (!parsed.success) throw new CatalogError('INVALID_QUERY', 400);
      const load = () => api.repository.stats(parsed.data);
      const role = request.adminIdentity?.role;
      return role &&
        !parsed.data.supplierId &&
        !parsed.data.search &&
        !parsed.data.categoryId &&
        !parsed.data.categoryGroupId
        ? catalogCache(api, 'catalog-admin', ['product-stats', role], 15, statsCache, load)
        : load();
    })(),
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
}

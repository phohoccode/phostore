import type { FastifyInstance } from 'fastify';
import { CatalogError, publicCatalogListQuerySchema } from '@sumistore/catalog';
import type { CatalogApi } from './catalog-route-context.js';
import { z } from 'zod';
import { catalogCache, categoriesCache, homeCache, pageCache, productCache } from './catalog-cache.js';
import { sendRateLimit, type RateLimitService } from './rate-limit-service.js';

/** Customer-safe read-only catalog routes and shared anonymous DB lease guard. */
export function registerPublicCatalogRoutes(app: FastifyInstance, api: CatalogApi, rateLimit?: RateLimitService) {
  // Anonymous guards must never run on Admin, health, payment or other sibling routes.
  app.register(async (catalog) => {
    // Bound anonymous database work even when the caller bypasses shared caches.
    // Use the socket peer supplied by Fastify, never arbitrary forwarded headers.
    const windows = new Map<string, { at: number; count: number }>();
    const active = new WeakSet<object>();
    const leases = new WeakMap<object, string>();
    let inFlight = 0;
    catalog.addHook('onRequest', async (request, reply) => {
      const now = Date.now();
      for (const [ip, window] of windows) if (now - window.at >= 60_000) windows.delete(ip);
      const source = rateLimit?.catalogSource(request);
      if (rateLimit && request.method === 'GET' && request.routeOptions.url === '/catalog/products') {
        const query = publicCatalogListQuerySchema.safeParse(request.query);
        if (query.success && (query.data.q || query.data.search)) {
          const limited = await rateLimit.check('catalog-search', source);
          if (limited) return sendRateLimit(request, reply, limited);
        }
      }
      const ip = source ?? request.ip;
      const window = windows.get(ip) ?? { at: now, count: 0 };
      if (window.count >= 600 || (!windows.has(ip) && windows.size >= 4096) || inFlight >= 16) {
        return reply
          .code(429)
          .header('cache-control', 'no-store')
          .header('retry-after', '60')
          .send({
            error: { code: 'CATALOG_RATE_LIMITED' },
            requestId: request.id,
          });
      }
      window.count++;
      windows.set(ip, window);
      // Reserve locally before the first await so simultaneous requests cannot race this guard.
      inFlight++;
      active.add(request);
      let lease: string | null;
      try {
        lease = await api.repository.claimPublicCatalogRequest(ip);
      } catch {
        return reply
          .code(503)
          .header('cache-control', 'no-store')
          .send({
            error: { code: 'CATALOG_RATE_LIMIT_UNAVAILABLE' },
            requestId: request.id,
          });
      }
      if (!lease) {
        return reply
          .code(429)
          .header('cache-control', 'no-store')
          .header('retry-after', '60')
          .send({
            error: { code: 'CATALOG_RATE_LIMITED' },
            requestId: request.id,
          });
      }
      leases.set(request, lease);
    });
    catalog.addHook('onResponse', async (request) => {
      try {
        const lease = leases.get(request);
        if (lease) {
          leases.delete(request);
          await api.repository.releasePublicCatalogRequest(lease);
        }
      } catch {
        // A failed release expires automatically; do not change a response already sent.
        request.log.warn({ event: 'catalog_lease_release_failed' });
      } finally {
        if (active.delete(request)) inFlight--;
      }
    });
    catalog.setErrorHandler((error: Error & { statusCode?: number }, request, reply) => {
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
    catalog.get('/catalog/home', async (request, reply) => {
      const data = await catalogCache(api, 'catalog-public', ['home'], 10, homeCache,
        () => api.repository.publicHome());
      reply.header('cache-control', 'no-store');
      return { data, requestId: request.id };
    });
    catalog.get('/catalog/categories', async (request, reply) => {
      const data = await catalogCache(api, 'catalog-public', ['categories'], 600, categoriesCache,
        () => api.repository.publicCategories());
      cache(reply);
      return { data, requestId: request.id };
    });
    catalog.get('/catalog/products', async (request, reply) => {
      const load = () => api.repository.publicList(request.query);
      const parsed = publicCatalogListQuerySchema.safeParse(request.query);
      const q = parsed.data;
      const data = q && !q.q && !q.search && !q.availability && q.page <= 3 && [12, 24, 48].includes(q.limit)
        ? await catalogCache(api, 'catalog-public',
            ['products', q.category?.replace(/^category-/, '').toLowerCase() ?? '', q.page, q.limit, q.sort],
            10, pageCache, load, (page) => page.items.length > 0)
        : await load();
      reply.header('cache-control', 'no-store');
      return { data, requestId: request.id };
    });
    catalog.get('/catalog/products/:slug', async (request, reply) => {
      const slug = (request.params as { slug?: string }).slug ?? '';
      const load = () => api.repository.publicDetail(slug);
      const id = z.uuid().safeParse(slug.replace(/^product-/, ''));
      const data = id.success
        ? await catalogCache(api, 'catalog-public', ['detail', id.data.toLowerCase()], 10, productCache, load)
        : await load();
      reply.header('cache-control', 'no-store');
      return { data, requestId: request.id };
    });
  });
}

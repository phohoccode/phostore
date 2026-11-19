import type { FastifyInstance } from 'fastify';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import {
  CatalogError,
  CatalogPublishValidationError,
  listQuerySchema,
  catalogScopeSchema,
  SupplierReadError,
  type CatalogRepository,
  type CatalogSync,
  PRODUCT_IMAGE_MAX_BYTES,
  type ProductWebsiteImages,
  type CanbosoReadService,
  type CanbosoSalesControl,
  type SupplierSalesControl,
  type VuaviaReadService,
} from '@sumistore/catalog';
import { SUPPLIER_ID_PATTERN, type CatalogSupplierId } from '@sumistore/contracts';
export type CatalogApi = {
  repository: CatalogRepository;
  sync?: CatalogSync | undefined;
  images?: ProductWebsiteImages | undefined;
  canbosoRead?: CanbosoReadService | undefined;
  canbosoSales?: CanbosoSalesControl | undefined;
  supplierSales?: SupplierSalesControl | undefined;
  vuaviaRead?: VuaviaReadService | undefined;
};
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
  app.addHook('onRequest', async (_request, reply) => {
    reply.header('cache-control', 'no-store');
  });
  app.setErrorHandler((error: Error & { statusCode?: number }, request, reply) => {
    const operational = error instanceof CatalogError || error instanceof SupplierReadError;
    const code = operational ? error.code : 'CATALOG_INTERNAL_ERROR';
    const status = operational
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
    if (operational && error.retryAfterMs > 0)
      reply.header('retry-after', String(Math.ceil(error.retryAfterMs / 1000)));
    return reply.code(status).send({
      error: {
        code,
        ...(operational && error.retryAfterMs > 0
          ? { retryAfterSeconds: Math.ceil(error.retryAfterMs / 1000) }
          : {}),
        ...(error instanceof CatalogPublishValidationError
          ? { reasonCodes: error.reasonCodes }
          : {}),
      },
      requestId: request.id,
    });
  });
  const id = (input: unknown) => {
    const parsed = uuid.safeParse(input);
    if (!parsed.success) throw new CatalogError('INVALID_ID', 400);
    return parsed.data.id;
  };
  // Registry enumeration: admin UI and callers list registered suppliers instead of a hardcoded array.
  app.get('/catalog/suppliers', async (request) => ({
    data: await api.repository.knownSupplierIds(),
    requestId: request.id,
  }));
  app.get('/catalog/categories', async (request) => ({
    data: await api.repository.categories(request.query),
    requestId: request.id,
  }));
  app.get('/catalog/offers', async (request) => ({
    data: await api.repository.offers.list(request.query),
    requestId: request.id,
  }));
  /**
   * Registry-backed supplier gate. A well-formed id that is not in the registry
   * fails closed as INVALID_SUPPLIER_ID; it never falls back to SumiStore.
   */
  const supplier = async (params: unknown): Promise<CatalogSupplierId> => {
    const parsed = z
      .object({ supplierId: z.string().regex(SUPPLIER_ID_PATTERN) })
      .strict()
      .safeParse(params);
    if (!parsed.success) throw new CatalogError('INVALID_SUPPLIER_ID', 400);
    await api.repository.requireKnownSupplier(parsed.data.supplierId);
    return parsed.data.supplierId;
  };
  const managedSupplier = (supplierId: CatalogSupplierId): 'sumistore' | 'canboso' | 'vuavia' => {
    if (supplierId !== 'sumistore' && supplierId !== 'canboso' && supplierId !== 'vuavia')
      throw new CatalogError('SUPPLIER_NOT_SUPPORTED', 409);
    return supplierId as 'sumistore' | 'canboso' | 'vuavia';
  };
  app.get('/catalog/suppliers/:supplierId/health', async (request) => {
    const supplierId = await supplier(request.params);
    if (Object.keys(request.query as object).length) throw new CatalogError('INVALID_QUERY', 400);
    if (supplierId === 'vuavia') {
      if (!api.vuaviaRead) throw new CatalogError('VUAVIA_NOT_CONFIGURED', 503);
      return {
        data: {
          ...(await api.vuaviaRead.catalogHealth()),
          ...(api.supplierSales ? { sales: await api.supplierSales.status('vuavia') } : {}),
        },
        requestId: request.id,
      };
    }
    if (supplierId === 'canboso') {
      return {
        data: api.canbosoRead
          ? {
              ...(await api.canbosoRead.catalogHealth()),
              ...(api.supplierSales
                ? { sales: await api.supplierSales.status('canboso') }
                : api.canbosoSales
                  ? { sales: await api.canbosoSales.status() }
                  : {}),
            }
          : {
              supplierId,
              configured: false,
              freshness: 'UNKNOWN',
              fetchedAt: null,
              lastAttemptAt: null,
              refreshAvailableAt: null,
              errorCode: 'CANBOSO_NOT_CONFIGURED',
            },
        requestId: request.id,
      };
    }
    const health = await api.repository.health();
    return {
      data: {
        supplierId,
        configured: !!api.sync,
        freshness:
          api.sync && health.supplierHealth === 'ONLINE'
            ? 'FRESH'
            : health.lastSuccessfulSyncAt
              ? 'STALE'
              : 'UNKNOWN',
        fetchedAt: health.lastSuccessfulSyncAt,
        lastAttemptAt: health.latestRun?.startedAt ?? null,
        refreshAvailableAt: null,
        errorCode: !api.sync
          ? 'SUPPLIER_CONFIG_OR_CONSENT_MISSING'
          : (health.latestRun?.errorCode ?? null),
        ...(api.supplierSales ? { sales: await api.supplierSales.status('sumistore') } : {}),
      },
      requestId: request.id,
    };
  });
  app.post('/catalog/suppliers/:supplierId/sales', async (request) => {
    if (request.headers.origin || request.headers['sec-fetch-site'] === 'cross-site')
      throw new CatalogError('ORIGIN_FORBIDDEN', 403);
    const supplierId = await supplier(request.params);
    const managedId = api.supplierSales ? supplierId : managedSupplier(supplierId);
    const parsed = z
      .object({
        action: z.enum(['enable', 'disable']),
        approval: z
          .object({
            currency: z.literal('VND'),
            confirmedNonIdempotentPurchase: z.literal(true),
            verificationReference: z.string().trim().min(10).max(500),
          })
          .strict()
          .optional(),
      })
      .strict()
      .safeParse(request.body);
    if (!parsed.success) throw new CatalogError('INVALID_SALES_ACTION', 400);
    if (Object.keys(request.query as object).length) throw new CatalogError('INVALID_QUERY', 400);
    if (api.supplierSales && !api.supplierSales.supports(managedId))
      throw new CatalogError('SUPPLIER_SALES_CONTROL_UNAVAILABLE', 503);
    if (!api.supplierSales && !(managedId === 'canboso' && api.canbosoSales))
      throw new CatalogError('SUPPLIER_SALES_CONTROL_UNAVAILABLE', 503);
    const { action, approval } = parsed.data;
    if (approval && action !== 'enable') throw new CatalogError('INVALID_SALES_ACTION', 400);
    if (approval && api.supplierSales && !api.supplierSales.requiresOwnerApproval(managedId))
      throw new CatalogError('INVALID_SALES_ACTION', 400);
    if (
      api.supplierSales?.requiresOwnerApproval(managedId) &&
      action === 'enable' &&
      request.adminIdentity?.role !== 'owner'
    )
      throw new CatalogError('OWNER_REQUIRED', 403);
    return {
      data:
        action === 'enable'
          ? await (api.supplierSales
              ? api.supplierSales.enable(managedId, request.adminIdentity!.subject, approval)
              : api.canbosoSales!.enable(request.adminIdentity!.subject))
          : await (api.supplierSales
              ? api.supplierSales.disable(managedId, request.adminIdentity!.subject)
              : api.canbosoSales!.disable(request.adminIdentity!.subject)),
      requestId: request.id,
    };
  });
  app.post('/catalog/suppliers/:supplierId/sync', async (request, reply) => {
    const supplierId = await supplier(request.params);
    const managedId = managedSupplier(supplierId);
    if (request.headers.origin || request.headers['sec-fetch-site'] === 'cross-site')
      throw new CatalogError('ORIGIN_FORBIDDEN', 403);
    if (
      !z.object({}).strict().safeParse(request.body).success ||
      Object.keys(request.query as object).length
    )
      throw new CatalogError('INVALID_SYNC_REQUEST', 400);
    reply.header('cache-control', 'no-store');
    if (managedId === 'vuavia') {
      if (!api.vuaviaRead) throw new CatalogError('VUAVIA_NOT_CONFIGURED', 503);
      return {
        data: {
          supplierId: managedId,
          mode: 'SNAPSHOT',
          snapshot: await api.vuaviaRead.refresh('products', request.adminIdentity!.subject),
        },
        requestId: request.id,
      };
    }
    if (managedId === 'canboso') {
      if (!api.canbosoRead) throw new CatalogError('CANBOSO_NOT_CONFIGURED', 503);
      return {
        data: {
          supplierId: managedId,
          mode: 'SNAPSHOT',
          snapshot: await api.canbosoRead.refresh('products'),
        },
        requestId: request.id,
      };
    }
    if (!api.sync) throw new CatalogError('SUPPLIER_CONFIG_OR_CONSENT_MISSING', 503);
    const runId = await api.sync.start({ kind: 'FULL' }, request.adminIdentity!.subject);
    return reply.code(202).send({
      data: { supplierId: managedId, mode: 'RUN', id: runId, status: 'RUNNING' },
      requestId: request.id,
    });
  });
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
      return api.repository.stats(parsed.data);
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
  // Encapsulated binary parser: all other Admin routes keep their existing JSON/body limits.
  app.register(async (images) => {
    const windows = new Map<string, { at: number; count: number }>();
    images.addHook('onRequest', async (request, reply) => {
      const subject = request.adminIdentity!.subject;
      const now = Date.now();
      for (const [key, value] of windows) if (now - value.at >= 60_000) windows.delete(key);
      const current = windows.get(subject) ?? { at: now, count: 0 };
      if ((!windows.has(subject) && windows.size >= 2048) || current.count >= 12) {
        return reply
          .code(429)
          .header('retry-after', '60')
          .send({
            error: { code: 'PRODUCT_IMAGE_RATE_LIMITED' },
            requestId: request.id,
          });
      }
      current.count++;
      windows.set(subject, current);
    });
    images.addContentTypeParser(
      ['image/jpeg', 'image/png', 'image/webp', 'application/octet-stream'],
      { parseAs: 'buffer', bodyLimit: PRODUCT_IMAGE_MAX_BYTES },
      (_request, body, done) => done(null, body),
    );
    const version = (value: unknown) => {
      const match = typeof value === 'string' && /^"([1-9][0-9]{0,9})"$/.exec(value);
      if (!match || Number(match[1]) > 2147483646)
        throw new CatalogError('PRODUCT_IMAGE_VERSION_REQUIRED', 400);
      return Number(match[1]);
    };
    images.put(
      '/catalog/products/:id/website-image',
      { bodyLimit: PRODUCT_IMAGE_MAX_BYTES },
      async (request) => {
        const productId = id(request.params);
        const expected = version(request.headers['if-match']);
        if (!Buffer.isBuffer(request.body))
          throw new CatalogError('PRODUCT_IMAGE_INVALID_TYPE', 415);
        if (!api.images) throw new CatalogError('PRODUCT_IMAGE_STORAGE_UNCONFIGURED', 503);
        return {
          data: await api.images.replace(
            productId,
            expected,
            request.body,
            request.adminIdentity!.subject,
          ),
          requestId: request.id,
        };
      },
    );
    images.delete('/catalog/products/:id/website-image', async (request) => {
      const productId = id(request.params);
      const expected = version(request.headers['if-match']);
      if (request.body !== undefined) throw new CatalogError('PRODUCT_IMAGE_BODY_PROHIBITED', 400);
      if (!api.images) throw new CatalogError('PRODUCT_IMAGE_STORAGE_UNCONFIGURED', 503);
      return {
        data: await api.images.remove(productId, expected, request.adminIdentity!.subject),
        requestId: request.id,
      };
    });
    images.setErrorHandler(
      (error: Error & { statusCode?: number; code?: string }, request, reply) => {
        const status =
          error instanceof CatalogError
            ? error.httpStatus
            : error.statusCode === 413
              ? 413
              : error.statusCode === 415
                ? 415
                : 503;
        const code =
          error instanceof CatalogError
            ? error.code
            : status === 413
              ? 'PRODUCT_IMAGE_TOO_LARGE'
              : status === 415
                ? 'PRODUCT_IMAGE_INVALID_TYPE'
                : 'PRODUCT_IMAGE_UPDATE_FAILED';
        return reply.code(status).send({ error: { code }, requestId: request.id });
      },
    );
  });
  app.get('/supplier/wallet', async (request) => ({
    data: { ...(await api.repository.wallet()), configured: !!api.sync },
    requestId: request.id,
  }));
  app.post('/supplier/wallet/refresh', async (request, reply) => {
    if (!api.sync) throw new CatalogError('SUPPLIER_CONFIG_OR_CONSENT_MISSING', 503);
    await api.sync.refreshBalance(request.adminIdentity!.subject);
    reply.header('cache-control', 'no-store');
    return {
      data: { ...(await api.repository.wallet()), configured: !!api.sync },
      requestId: request.id,
    };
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
  // Bound anonymous database work even when the caller bypasses shared caches.
  // Use the socket peer supplied by Fastify, never arbitrary forwarded headers.
  const windows = new Map<string, { at: number; count: number }>();
  const active = new WeakSet<object>();
  const leases = new WeakMap<object, string>();
  let inFlight = 0;
  app.addHook('onRequest', async (request, reply) => {
    const now = Date.now();
    for (const [ip, window] of windows) if (now - window.at >= 60_000) windows.delete(ip);
    const ip = request.ip;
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
  app.addHook('onResponse', async (request) => {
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
    reply.header('cache-control', 'no-store');
    return { data, requestId: request.id };
  });
  app.get('/catalog/categories', async (request, reply) => {
    const data = await api.repository.publicCategories();
    cache(reply);
    return { data, requestId: request.id };
  });
  app.get('/catalog/products', async (request, reply) => {
    const data = await api.repository.publicList(request.query);
    reply.header('cache-control', 'no-store');
    return { data, requestId: request.id };
  });
  app.get('/catalog/products/:slug', async (request, reply) => {
    const slug = (request.params as { slug?: string }).slug ?? '';
    const data = await api.repository.publicDetail(slug);
    reply.header('cache-control', 'no-store');
    return { data, requestId: request.id };
  });
}

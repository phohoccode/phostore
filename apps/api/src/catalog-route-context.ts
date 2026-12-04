import type { FastifyInstance } from 'fastify';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import {
  CatalogError,
  CatalogPublishValidationError,
  SupplierReadError,
  type CatalogRepository,
  type CatalogSync,
  type ProductWebsiteImages,
  type CanbosoReadService,
  type CanbosoSalesControl,
  type SupplierSalesControl,
  type VuaviaReadService,
  type NghienaiReadService,
  type LehaiReadService,
  type SupplierOperationsRegistry,
} from '@sumistore/catalog';
import { SUPPLIER_ID_PATTERN, type CatalogSupplierId } from '@sumistore/contracts';
import type { CacheService } from './cache-service.js';
export type CatalogApi = {
  supplierOperations?: SupplierOperationsRegistry;
  repository: CatalogRepository;
  sync?: CatalogSync | undefined;
  images?: ProductWebsiteImages | undefined;
  canbosoRead?: CanbosoReadService | undefined;
  canbosoSales?: CanbosoSalesControl | undefined;
  supplierSales?: SupplierSalesControl | undefined;
  vuaviaRead?: VuaviaReadService | undefined;
  nghienaiRead?: NghienaiReadService | undefined;
  lehaiRead?: LehaiReadService | undefined;
  cache?: CacheService | undefined;
};
export const uuid = z.object({ id: z.string().uuid() });
export const trigger = z.discriminatedUnion('kind', [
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

export function installCatalogErrorHandler(app: FastifyInstance) {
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
}
export const catalogId = (input: unknown) => {
  const parsed = uuid.safeParse(input);
  if (!parsed.success) throw new CatalogError('INVALID_ID', 400);
  return parsed.data.id;
};
export async function supplierId(api: CatalogApi, params: unknown): Promise<CatalogSupplierId> {
  const parsed = z
    .object({ supplierId: z.string().regex(SUPPLIER_ID_PATTERN) })
    .strict()
    .safeParse(params);
  if (!parsed.success) throw new CatalogError('INVALID_SUPPLIER_ID', 400);
  await api.repository.requireKnownSupplier(parsed.data.supplierId);
  return parsed.data.supplierId;
}

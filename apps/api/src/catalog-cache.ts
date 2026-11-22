import { z } from 'zod';
import type { CatalogApi } from './catalog-route-context.js';

const count = z.number().int().nonnegative();
export const categoryCache = z.strictObject({
  id: z.uuid(),
  slug: z.string(),
  name: z.string(),
  productCount: count.optional(),
});
export const categoriesCache = z.array(categoryCache);
export const productCache = z.strictObject({
  id: z.uuid(),
  slug: z.string(),
  title: z.string(),
  shortDescription: z.string().nullable(),
  description: z.string().nullable(),
  category: categoryCache.nullable(),
  priceVnd: count,
  currency: z.literal('VND'),
  availability: z.enum(['AVAILABLE', 'OUT_OF_STOCK', 'UNKNOWN']),
  stockFreshness: z.enum(['FRESH', 'STALE', 'UNKNOWN']),
  stockQuantity: count.nullable().optional(),
  lastSyncedAt: z.iso.datetime(),
  imageUrl: z
    .url({ protocol: /^https?$/ })
    .nullable()
    .optional(),
  usageInstructions: z.string().nullable().optional(),
  warrantyPolicy: z.string().nullable().optional(),
  productType: z.string().nullable().optional(),
  purchaseRequirements: z
    .strictObject({
      customerEmail: z.boolean().optional(),
      customerAccounts: z.boolean().optional(),
      slotMonths: z.boolean().optional(),
      allowedMonths: z
        .custom<readonly number[]>(
          (value) =>
            Array.isArray(value) && value.every((item) => Number.isSafeInteger(item) && item >= 0),
        )
        .optional(),
      quantityFixed: count.optional(),
    })
    .nullable()
    .optional(),
});
export const pageCache = z.strictObject({
  items: z.array(productCache),
  page: count,
  limit: count,
  total: count,
  hasNext: z.boolean(),
});
export const homeCache = z.strictObject({ categories: categoriesCache, products: pageCache });
export const statsCache = z.strictObject({
  total: count,
  active: count,
  disabled: count,
  inStock: count,
  outOfStock: count,
  unpriced: count,
  attention: count,
});

export async function catalogCache<T>(
  api: CatalogApi,
  scope: 'catalog-public' | 'catalog-admin',
  components: readonly (string | number)[],
  ttl: number,
  decoder: { safeParse(input: unknown): { success: true; data: T } | { success: false } },
  load: () => Promise<T>,
  cacheable?: (data: T) => boolean,
): Promise<T> {
  if (!api.cache?.ready()) return load();
  const revision = await api.repository.publicCatalogCacheRevision();
  if (!revision) return load();
  return api.cache.getOrLoad(
    scope,
    [revision, ...api.repository.catalogCachePolicy, ...components],
    ttl,
    decoder,
    load,
    cacheable,
  );
}

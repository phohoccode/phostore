import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { z } from 'zod';

export const emptyQuery = z.object({}).strict();
const category = z
  .string()
  .regex(/^(?:category-)?[0-9a-f-]{36}$/i)
  .transform((value) => value.replace(/^category-/, ''))
  .pipe(z.string().uuid());
export const productQuery = z
  .object({
    q: z.string().trim().max(100).default(''),
    search: z.string().trim().max(100).optional(),
    category: category.optional(),
    availability: z.enum(['AVAILABLE', 'OUT_OF_STOCK', 'UNKNOWN']).optional(),
    page: z.coerce.number().int().min(1).max(100000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(24),
    sort: z.enum(['newest', 'price_asc', 'price_desc']).default('newest'),
  })
  .strict()
  .refine((q) => (q.page - 1) * q.limit <= 10000);

export function parseQuery(input: unknown) {
  const parsed = productQuery.safeParse(input);
  if (!parsed.success) throw new BadRequestException();
  return parsed.data;
}
export function money(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'number' && (typeof value !== 'string' || !/^\d+$/.test(value))) return null;
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 0 ? number : null;
}
export function timestamp(value: Date | string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}
export type ProductRow = {
  id: string;
  display_name: string;
  display_description: string | null;
  sale_price_vnd: string | number;
  category_id: string | null;
  category_name: string | null;
  synced_at: string | Date | null;
  availability: 'AVAILABLE' | 'OUT_OF_STOCK' | 'UNKNOWN';
  stock_freshness: 'FRESH' | 'STALE' | 'UNKNOWN';
  stock_quantity: number | null;
};
export function productDto(row: ProductRow) {
  const price = money(row.sale_price_vnd);
  if (price === null || price === 0) throw new ServiceUnavailableException();
  return {
    id: row.id,
    slug: `product-${row.id}`,
    title: row.display_name,
    description: row.display_description,
    priceVnd: price,
    currency: 'VND' as const,
    category: row.category_id
      ? { id: row.category_id, slug: `category-${row.category_id}`, name: row.category_name }
      : null,
    availability: row.availability,
    stockFreshness: row.stock_freshness,
    stockQuantity:
      row.stock_freshness === 'FRESH' && row.availability !== 'UNKNOWN'
        ? money(row.stock_quantity)
        : null,
    lastSyncedAt: timestamp(row.synced_at),
  };
}

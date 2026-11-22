import { z } from 'zod';
import { SUPPLIER_ID_PATTERN } from '@sumistore/contracts';

export const productPatchSchema = z
  .object({
    version: z.number().int().positive(),
    title: z.string().trim().min(1).max(300).optional(),
    description: z.string().max(10000).nullable().optional(),
    usageInstructions: z.string().max(10000).nullable().optional(),
    warrantyPolicy: z.string().max(10000).nullable().optional(),
    salePriceVnd: z.number().int().positive().safe().nullable().optional(),
    isPublished: z.boolean().optional(),
    sortOrder: z.number().int().min(-100000).max(100000).optional(),
    minimumMarginBps: z.number().int().min(0).max(10000).optional(),
  })
  .strict()
  .refine((p) => Object.keys(p).length > 1);
export const listQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(100000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    search: z.string().max(200).default(''),
    categoryId: z.string().uuid().optional(),
    status: z
      .enum(['ACTIVE', 'DISABLED', 'IN_STOCK', 'OUT_OF_STOCK', 'UNKNOWN', 'UNPRICED', 'ATTENTION'])
      .optional(),
    sort: z
      .enum(['default', 'price_desc', 'price_asc', 'profit_desc', 'stock_desc'])
      .default('default'),
    supplierId: z.string().regex(SUPPLIER_ID_PATTERN).optional(),
    ids: z.preprocess(
      (value) => (typeof value === 'string' ? value.split(',').filter(Boolean) : value),
      z.array(z.string().uuid()).max(50).optional(),
    ),
  })
  .strict();
export const supplierFilterSchema = z
  .object({ supplierId: z.string().regex(SUPPLIER_ID_PATTERN).optional() })
  .strict();
export const catalogScopeSchema = supplierFilterSchema.extend({
  search: z.string().max(200).default(''),
  categoryId: z.string().uuid().optional(),
});
export const publicCatalogListQuerySchema = z
  .object({
    q: z.string().trim().max(100).default(''),
    search: z.string().trim().max(100).optional(),
    category: z
      .string()
      .regex(
        /^(?:category-)?[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
      )
      .optional(),
    availability: z.enum(['AVAILABLE', 'OUT_OF_STOCK', 'UNKNOWN']).optional(),
    page: z.coerce.number().int().min(1).max(100000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(24),
    sort: z.enum(['newest', 'price_asc', 'price_desc']).default('newest'),
  })
  .strict()
  .refine((q) => (q.page - 1) * q.limit <= 10000, { message: 'Pagination too deep' });

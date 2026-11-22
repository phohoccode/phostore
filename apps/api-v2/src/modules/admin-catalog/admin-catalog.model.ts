import { ServiceUnavailableException } from '@nestjs/common';
import { z } from 'zod';
import { money, timestamp } from '../catalog/catalog-read.model.js';

export const productId = z.object({ id: z.string().uuid() }).strict();
export const adminCatalogQuery = z
  .object({
    page: z.coerce.number().int().min(1).max(10000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    q: z.string().trim().max(100).default(''),
  })
  .strict()
  .refine((query) => (query.page - 1) * query.limit <= 10000);
export const draftPatch = z
  .object({
    version: z.number().int().min(1).max(2147483646),
    title: z.string().trim().min(1).max(300).optional(),
    description: z.string().max(10000).nullable().optional(),
    usageInstructions: z.string().max(10000).nullable().optional(),
    warrantyPolicy: z.string().max(10000).nullable().optional(),
    salePriceVnd: z.number().int().min(1).safe().nullable().optional(),
    isPublished: z.boolean().optional(),
    sortOrder: z.number().int().min(-100000).max(100000).optional(),
    minimumMarginBps: z.number().int().min(0).max(10000).optional(),
  })
  .strict()
  .refine((patch) => Object.keys(patch).length > 1);
export type DraftPatch = z.infer<typeof draftPatch>;
export type AdminProductRow = {
  id: string;
  display_name: string;
  display_description: string | null;
  sale_price_vnd: string | number | null;
  sellable: boolean;
  version: number;
  updated_at: Date | string;
};
export const adminProductColumns =
  'id,display_name,display_description,sale_price_vnd,sellable,version,updated_at';
export function adminProductDto(row: AdminProductRow) {
  const amount = money(row.sale_price_vnd);
  if (row.sale_price_vnd !== null && amount === null) throw new ServiceUnavailableException();
  return {
    id: row.id,
    title: row.display_name,
    description: row.display_description,
    salePriceVnd: amount,
    currency: 'VND',
    isPublished: row.sellable,
    version: row.version,
    updatedAt: timestamp(row.updated_at),
  };
}

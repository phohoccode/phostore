import { ServiceUnavailableException } from '@nestjs/common';
import { z } from 'zod';
import { money, timestamp } from '../catalog/catalog-read.model.js';

const code = z
  .string()
  .max(64)
  .refine((value) => [...value].every((char) => char.charCodeAt(0) <= 127))
  .transform((value) => value.trim().toUpperCase())
  .pipe(z.string().regex(/^[A-Z0-9][A-Z0-9_-]{2,31}$/));
const amount = z.number().int().positive().safe();
export const revision = z.number().int().min(1).max(2147483646);
export const promotionInput = z
  .object({
    code,
    discountType: z.enum(['PERCENT', 'FIXED_VND']),
    discountValue: amount,
    maxDiscountVnd: amount.nullable().default(null),
    minOrderVnd: z.number().int().nonnegative().safe().default(0),
    startsAt: z.string().datetime({ offset: true }),
    expiresAt: z.string().datetime({ offset: true }).nullable().default(null),
    isActive: z.boolean().default(false),
    visibility: z.enum(['PUBLIC', 'PRIVATE']).default('PRIVATE'),
    scope: z.enum(['ALL', 'PRODUCTS', 'CATEGORIES']).default('ALL'),
    scopeIds: z.array(z.string().uuid()).max(100).default([]),
    totalUsageLimit: z.number().int().positive().max(2147483647).nullable().default(null),
    perCustomerLimit: z.number().int().positive().max(2147483647).nullable().default(null),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (
      (value.discountType === 'PERCENT' && value.discountValue > 100) ||
      (value.discountType === 'FIXED_VND' && value.maxDiscountVnd !== null) ||
      (value.expiresAt !== null && Date.parse(value.expiresAt) <= Date.parse(value.startsAt)) ||
      (value.scope === 'ALL' ? value.scopeIds.length !== 0 : value.scopeIds.length === 0) ||
      new Set(value.scopeIds.map((id) => id.toLowerCase())).size !== value.scopeIds.length
    )
      ctx.addIssue({ code: 'custom', message: 'INVALID_DISCOUNT_RULE' });
  });
export const promotionCreate = z.object({ id: z.string().uuid(), rules: promotionInput }).strict();
export const promotionReplace = z.object({ revision, rules: promotionInput }).strict();
export const promotionPatch = z
  .object({
    revision,
    isActive: z.boolean().optional(),
    visibility: z.enum(['PUBLIC', 'PRIVATE']).optional(),
  })
  .strict()
  .refine((value) => value.isActive !== undefined || value.visibility !== undefined);
export const promotionArchive = z.object({ revision }).strict();
export const promotionQuery = z
  .object({
    page: z.coerce.number().int().min(1).max(10000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    active: z.enum(['true', 'false']).optional(),
    visibility: z.enum(['PUBLIC', 'PRIVATE']).optional(),
  })
  .strict()
  .refine((q) => (q.page - 1) * q.limit <= 10000);
export type PromotionRules = z.infer<typeof promotionInput>;
export type PromotionRow = {
  id: string;
  code: string;
  discount_type: string;
  discount_value: string | number;
  max_discount_vnd: string | number | null;
  min_order_vnd: string | number;
  starts_at: string | Date;
  expires_at: string | Date | null;
  is_active: boolean;
  visibility: string;
  scope: string;
  total_usage_limit: number | null;
  per_customer_limit: number | null;
  revision: number;
  created_at: string | Date;
  updated_at: string | Date;
  scope_ids: string[];
};
export const promotionSelect = `SELECT d.id,d.code,d.discount_type,d.discount_value,d.max_discount_vnd,d.min_order_vnd,d.starts_at,d.expires_at,
  d.is_active,d.visibility,d.scope,d.total_usage_limit,d.per_customer_limit,d.revision,d.created_at,d.updated_at,
  ARRAY(SELECT COALESCE(s.product_id,s.category_id)::text FROM discount_code_scopes s WHERE s.code_id=d.id ORDER BY COALESCE(s.product_id,s.category_id)) AS scope_ids
  FROM discount_codes d`;
export function promotionDto(row: PromotionRow) {
  const value = money(row.discount_value),
    minimum = money(row.min_order_vnd),
    maximum = money(row.max_discount_vnd);
  if (value === null || minimum === null || (row.max_discount_vnd !== null && maximum === null))
    throw new ServiceUnavailableException();
  return {
    id: row.id,
    code: row.code,
    discountType: row.discount_type,
    discountValue: value,
    maxDiscountVnd: maximum,
    minOrderVnd: minimum,
    startsAt: timestamp(row.starts_at),
    expiresAt: timestamp(row.expires_at),
    isActive: row.is_active,
    visibility: row.visibility,
    scope: row.scope,
    scopeIds: row.scope_ids,
    totalUsageLimit: row.total_usage_limit,
    perCustomerLimit: row.per_customer_limit,
    revision: row.revision,
    createdAt: timestamp(row.created_at),
    updatedAt: timestamp(row.updated_at),
  };
}

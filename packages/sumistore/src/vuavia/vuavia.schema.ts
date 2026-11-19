import { z } from 'zod';

const count = z.number().int().nonnegative().safe();
export const vuaviaId = count.positive();
const money = z.number().finite().nonnegative().max(Number.MAX_SAFE_INTEGER);
export const vuaviaProductSchema = z.object({
  id: vuaviaId,
  name: z.string().min(1).max(2000),
  price: money,
  stockCount: count,
  deliveryType: z.string().min(1).max(100),
  categoryId: vuaviaId.nullish(),
  categoryName: z.string().max(2000).nullish(),
});
export const vuaviaOrderSummarySchema = z.object({
  id: vuaviaId,
  productName: z.string().max(2000).optional(),
  status: z.string().min(1).max(100),
  totalAmount: money,
  quantity: count.positive(),
  createdAt: z.string().datetime({ offset: true }),
});
export const vuaviaOrderSchema = vuaviaOrderSummarySchema.extend({
  deliveredItems: z.array(z.string().max(100000)).max(100),
  // Content is never interpreted or returned through the Admin metadata API.
  deliveryNote: z.unknown().optional(),
});
export function vuaviaPageSchema<T extends z.ZodTypeAny>(item: T, requireSize = false) {
  return z.object({
    content: z.array(item).max(100),
    totalElements: count,
    totalPages: count.max(10000),
    number: count.max(9999),
    size: requireSize ? count.positive().max(100) : count.positive().max(100).optional(),
  });
}
export const vuaviaEnvelopeSchema = z.object({
  success: z.boolean(),
  data: z.unknown().optional(),
  // Ignore vendor messages: they may echo credentials or account data.
  error: z.object({ code: z.string() }).nullish(),
});
export const vuaviaProductsQuery = z
  .object({
    q: z.string().max(200).optional(),
    categoryId: vuaviaId.optional(),
    page: count.max(9999).default(0),
    size: count.positive().max(100).default(20),
    sort: z.enum(['newest', 'price_asc', 'price_desc']).optional(),
  })
  .strict();
export const vuaviaOrdersQuery = vuaviaProductsQuery.pick({ page: true, size: true });
export type VuaviaProduct = z.infer<typeof vuaviaProductSchema>;
export type VuaviaOrder = z.infer<typeof vuaviaOrderSchema>;

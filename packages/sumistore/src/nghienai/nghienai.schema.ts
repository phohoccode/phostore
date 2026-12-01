import { z } from 'zod';

const count = z.number().int().nonnegative().safe();
export const nghienaiId = count.positive();
export const nghienaiOrderCode = z.string().regex(/^MP[A-F0-9]{12}$/);
const money = z.number().int().nonnegative().safe();

export const nghienaiInputModeSchema = z.enum(['instant', 'email', 'username', 'otp_rental']);
export type NghienaiInputMode = z.infer<typeof nghienaiInputModeSchema>;

export const nghienaiWarrantySchema = z
  .object({
    kind: z.string().max(100).optional(),
    duration: count.nullish(),
    unit: z.string().max(50).nullish(),
  })
  .nullish();

export const nghienaiProductSchema = z.object({
  id: nghienaiId,
  name: z.string().min(1).max(2000),
  category: z.string().min(1).max(500),
  price: money,
  retail_price: money.optional(),
  currency: z.string().min(1).max(16),
  stock: count,
  in_stock: z.boolean(),
  input_mode: nghienaiInputModeSchema,
  requires_email: z.boolean().optional(),
  requires_username: z.boolean().optional(),
  min_quantity: nghienaiId.optional(),
  max_quantity: nghienaiId.optional(),
  quantity_fixed: nghienaiId.nullish(),
  description: z.string().max(50000).nullish(),
  user_guide: z.string().max(50000).nullish(),
  warranty: nghienaiWarrantySchema,
});

export const nghienaiPaginationMetaSchema = z.object({
  total: count,
  page: nghienaiId,
  per_page: nghienaiId,
  total_pages: count.max(10000),
});

export const nghienaiMeSchema = z.object({
  success: z.literal(true),
  balance: money,
  currency: z.string().min(1).max(16),
  partner: z
    .object({
      id: nghienaiId.optional(),
      name: z.string().max(500).optional(),
      discount_percent: z.number().finite().optional(),
      rate_limit_rpm: count.optional(),
      webhook_configured: z.boolean().optional(),
    })
    .optional(),
});

export const nghienaiOrderSchema = z.object({
  order_code: nghienaiOrderCode,
  product_id: nghienaiId,
  product_name: z.string().max(2000).optional(),
  input_mode: nghienaiInputModeSchema,
  quantity: nghienaiId,
  unit_price: money,
  total_price: money,
  refunded_amount: money.default(0),
  currency: z.string().min(1).max(16),
  status: z.enum(['delivered', 'processing', 'otp_active', 'refunded', 'failed']),
  customer_input: z.string().max(2000).nullish(),
  accounts: z.array(z.string().max(100000)).max(1000).default([]),
  instructions: z.string().max(20000).nullish(),
  error_code: z.string().max(200).nullish(),
  created_at: z.string().min(1).max(100),
  completed_at: z.string().max(100).nullish(),
});

export const nghienaiProductsQuerySchema = z
  .object({
    page: nghienaiId.max(1000).default(1),
    per_page: nghienaiId.max(200).default(100),
    q: z.string().max(200).optional(),
    category: z.string().max(500).optional(),
    input_mode: nghienaiInputModeSchema.optional(),
    in_stock: z.enum(['1', 'true']).optional(),
  })
  .strict();

export const nghienaiOrdersQuerySchema = z
  .object({
    page: nghienaiId.max(1000).default(1),
    per_page: nghienaiId.max(100).default(20),
  })
  .strict();

export const nghienaiErrorEnvelopeSchema = z.object({
  success: z.literal(false),
  error: z.object({
    code: z.string().min(1).max(120),
  }),
});

export type NghienaiProduct = z.infer<typeof nghienaiProductSchema>;
export type NghienaiOrder = z.infer<typeof nghienaiOrderSchema>;
export type NghienaiMe = z.infer<typeof nghienaiMeSchema>;

import type { FastifyRequest, FastifyReply } from 'fastify';
import { timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { purchaseInputsSchema } from '@sumistore/payments';
import type { CustomerVerification } from './server.js';
export const requestIdSchema = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/);
export const telegramUpdateSchema = z
  .object({ update_id: z.number().int().nonnegative() })
  .passthrough();
export const publicCheckoutBody = z
  .object({
    productToken: z
      .string()
      .regex(/^p[A-Za-z0-9_-]{18}$/)
      .optional(),
    productId: z
      .string()
      .regex(/^(?:product-)?[0-9a-f-]{36}$/i)
      .optional(),
    checkoutKey: z
      .string()
      .regex(/^[A-Za-z0-9_-]{8,64}$/)
      .optional(),
    idempotencyKey: z
      .string()
      .regex(/^[A-Za-z0-9_-]{8,64}$/)
      .optional(),
    quantity: z.number().int().min(1).max(100).default(1),
    quoteToken: z.string().min(1).max(2048).optional(),
    discountCode: z.string().max(64).optional(),
    purchaseInputs: purchaseInputsSchema.optional(),
    paymentMethod: z.enum(['PAYOS_QR', 'WALLET']).default('PAYOS_QR'),
  })
  .strict()
  .refine((v) => Boolean(v.productToken) !== Boolean(v.productId), {
    message: 'exactly one product reference is required',
  })
  .refine((v) => Boolean(v.checkoutKey || v.idempotencyKey), {
    message: 'idempotency key is required',
  })
  .refine((v) => !(v.checkoutKey && v.idempotencyKey), {
    message: 'only one idempotency key is allowed',
  })
  .refine((v) => !v.quoteToken || Boolean(v.productId), {
    message: 'quote tokens require a product ID',
  });
export const websiteCartQuoteBody = z
  .object({
    items: z
      .array(
        z
          .object({
            productId: z.string().regex(/^(?:product-)?[0-9a-f-]{36}$/i),
            quantity: z.number().int().min(1).max(100),
            purchaseInputs: purchaseInputsSchema.optional(),
          })
          .strict(),
      )
      .min(1)
      .max(20),
    discountCode: z.string().max(64).optional(),
  })
  .strict();
export function sameSecret(expected: string | undefined, supplied: unknown): boolean {
  const a = Buffer.from(expected ?? '');
  const b = Buffer.from(typeof supplied === 'string' ? supplied : '');
  return Boolean(expected) && a.length === b.length && timingSafeEqual(a, b);
}
export async function boundedCheck(check: () => Promise<void>, timeoutMs: number): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      check(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('dependency_timeout')), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
export async function requireWebsiteCustomer(
  options: { verifyCustomer?: (request: FastifyRequest) => Promise<CustomerVerification> },
  request: FastifyRequest,
  reply: FastifyReply,
) {
  if (!options.verifyCustomer) {
    await reply
      .code(503)
      .send({ error: { code: 'CUSTOMER_AUTH_UNAVAILABLE' }, requestId: request.id });
    return null;
  }
  const identity = await options.verifyCustomer(request);
  if (identity && 'denied' in identity) {
    await reply.code(identity.denied === 'UNAVAILABLE' ? 503 : 403).send({
      error: {
        code:
          identity.denied === 'UNAVAILABLE'
            ? 'CUSTOMER_AUTH_UNAVAILABLE'
            : 'CUSTOMER_PERMISSION_DENIED',
      },
      requestId: request.id,
    });
    return null;
  }
  if (!identity) {
    await reply
      .code(401)
      .send({ error: { code: 'CUSTOMER_AUTH_REQUIRED' }, requestId: request.id });
    return null;
  }
  return identity;
}

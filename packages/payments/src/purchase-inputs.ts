import { z } from 'zod';
import { createHmac } from 'node:crypto';
import { normalizePurchaseInputs, type PurchaseInputs } from '@sumistore/contracts';

/** Strict Website input boundary. Client type, supplier, price and source field names are rejected. */
export const purchaseInputsSchema = z
  .object({
    customerEmail: z.string().trim().email().max(320).optional(),
    slotMonths: z.number().int().min(1).max(120).optional(),
    customerAccounts: z.array(z.string().trim().min(1).max(500)).min(1).max(100).optional(),
  })
  .strict();

export function parsePurchaseInputs(value: unknown): PurchaseInputs | undefined {
  const parsed = purchaseInputsSchema.optional().safeParse(value);
  if (!parsed.success || parsed.data === undefined) return undefined;
  return {
    ...(parsed.data.customerEmail !== undefined
      ? { customerEmail: parsed.data.customerEmail }
      : {}),
    ...(parsed.data.slotMonths !== undefined ? { slotMonths: parsed.data.slotMonths } : {}),
    ...(parsed.data.customerAccounts !== undefined
      ? { customerAccounts: parsed.data.customerAccounts }
      : {}),
  };
}

export function checkoutInputFingerprint(
  inputs: PurchaseInputs | undefined,
  secret: string,
): string {
  return createHmac('sha256', secret)
    .update(`checkout-inputs:v1:${JSON.stringify(normalizePurchaseInputs(inputs) || {})}`)
    .digest('hex');
}

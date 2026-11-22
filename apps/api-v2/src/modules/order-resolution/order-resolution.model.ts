import { z } from 'zod';

export const resolutionAction = z.enum([
  'REVIEW',
  'RECONCILE',
  'PENDING_CONFIRMATION',
  'RECORD_MANUAL_REFUND',
  'REJECTED',
  'REFUNDED',
]);

export const actionInput = z
  .object({
    revision: z.number().int().positive(),
    evidence: z
      .object({
        reference: z.string().trim().min(1).max(160),
        hash: z.string().regex(/^[a-f0-9]{64}$/i),
      })
      .optional(),
    reason: z.string().trim().max(500).optional(),
    amountVnd: z.number().int().safe().positive().optional(),
    method: z.literal('BANK_TRANSFER').optional(),
    transferredAt: z.string().datetime({ offset: true }).optional(),
    confirmedTransferred: z.boolean().optional(),
  })
  .strict();

const resolutionStatuses = [
  'NONE',
  'NEEDS_REVIEW',
  'RECONCILING',
  'SUPPLIER_UNKNOWN',
  'REFUND_REQUESTED',
  'REFUND_REVIEW',
  'REFUND_PENDING_CONFIRMATION',
  'REFUNDED',
  'RESOLVED_DELIVERED',
] as const;

export const listInput = z
  .object({
    status: z.enum(resolutionStatuses).optional(),
    page: z.coerce.number().int().min(1).max(10000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    overdue: z.coerce.boolean().default(false),
    channel: z.enum(['TELEGRAM_QR', 'TELEGRAM_STARS', 'WEBSITE', 'UNKNOWN']).optional(),
  })
  .strict();

export type ResolutionAction = z.infer<typeof resolutionAction>;
export type ActionInput = z.infer<typeof actionInput>;

export function safeOperatorText(value: string) {
  return (
    ![...value].some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127) &&
    !/[<>]/.test(value)
  );
}

export function normalizeEvidence(evidence: ActionInput['evidence']) {
  if (!evidence) return undefined;
  const normalized = { reference: evidence.reference.trim(), hash: evidence.hash.toLowerCase() };
  if (
    !normalized.reference ||
    !safeOperatorText(normalized.reference) ||
    !/^[a-f0-9]{64}$/.test(normalized.hash)
  )
    throw new Error('REFUND_EVIDENCE_REQUIRED');
  return normalized;
}

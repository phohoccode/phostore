import type { RefundAdminActionInput } from '@sumistore/contracts';
import {
  OrderResolutionError,
  type RefundRow,
  type RefundEvidence,
  type RecordedRefundAction,
} from './types.js';

export function safeRefundOperatorText(value: string) {
  return (
    ![...value].some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127) &&
    !/[<>]/.test(value)
  );
}

export function normalizeRefundEvidence(evidence?: RefundEvidence): RefundEvidence | undefined {
  if (!evidence) return undefined;
  const normalized = { reference: evidence.reference.trim(), hash: evidence.hash.toLowerCase() };
  if (
    !normalized.reference ||
    normalized.reference.length > 160 ||
    !safeRefundOperatorText(normalized.reference) ||
    !/^[a-f0-9]{64}$/.test(normalized.hash)
  )
    throw new OrderResolutionError('REFUND_EVIDENCE_REQUIRED', 422);
  return normalized;
}

/** Pure guards run only on the fresh refund/order snapshot locked by the transaction. */
export function assertOwnerTransition(
  row: RefundRow,
  action: RecordedRefundAction,
  revision: number,
  evidence?: RefundEvidence,
) {
  if (!Number.isSafeInteger(revision) || revision !== row.revision)
    throw new OrderResolutionError('REVISION_CONFLICT');
  if (
    row.payment_state !== 'PAID' ||
    row.fulfillment_state === 'DELIVERED' ||
    row.refund_state === 'REFUNDED'
  )
    throw new OrderResolutionError('REFUND_NOT_ELIGIBLE');
  const manual = action === 'RECORD_MANUAL_REFUND';
  let allowed: boolean;
  switch (action) {
    case 'REVIEW':
      allowed = row.status === 'REQUESTED';
      break;
    case 'PENDING_CONFIRMATION':
    case 'RECORD_MANUAL_REFUND':
      allowed =
        row.status === 'REVIEW' ||
        (manual && row.status === 'PENDING_CONFIRMATION' && !row.manual_refund_amount_vnd);
      break;
    case 'RECONCILE':
    case 'REJECTED':
      allowed = ['REQUESTED', 'REVIEW'].includes(row.status);
      break;
    default:
      throw new OrderResolutionError('REFUND_TRANSITION_CONFLICT');
  }
  if (!allowed) throw new OrderResolutionError('REFUND_TRANSITION_CONFLICT');
  if (
    row.refund_state !== 'NONE' &&
    !(manual && row.status === 'PENDING_CONFIRMATION' && row.refund_state === 'REFUND_PENDING')
  )
    throw new OrderResolutionError('REFUND_OUTCOME_UNCERTAIN');
  if (
    manual &&
    row.status === 'PENDING_CONFIRMATION' &&
    (evidence?.reference !== row.evidence_reference ||
      evidence?.hash !== String(row.evidence_hash).toLowerCase())
  )
    throw new OrderResolutionError('REFUND_EVIDENCE_IMMUTABLE');
}

export function requireRefundEvidence(
  evidence?: RefundEvidence,
): asserts evidence is RefundEvidence {
  if (!evidence?.reference || !/^[a-f0-9]{64}$/i.test(evidence.hash))
    throw new OrderResolutionError('REFUND_EVIDENCE_REQUIRED', 422);
}

export function assertReconciliationEvidence(
  row: RefundRow,
  input: Partial<RefundAdminActionInput>,
  evidence?: RefundEvidence,
) {
  if (row.status !== 'REVIEW') throw new OrderResolutionError('REFUND_TRANSITION_CONFLICT');
  if (
    !input.reason?.trim() ||
    input.reason.trim().length > 500 ||
    !safeRefundOperatorText(input.reason)
  )
    throw new OrderResolutionError('REFUND_EVIDENCE_REQUIRED', 422);
  requireRefundEvidence(evidence);
}

export function assertManualRefundInput(row: RefundRow, input: Partial<RefundAdminActionInput>) {
  const transferredAt = new Date(input.transferredAt ?? '');
  if (
    !Number.isSafeInteger(input.amountVnd) ||
    input.amountVnd !== Number(row.amount_vnd) ||
    input.method !== 'BANK_TRANSFER' ||
    input.confirmedTransferred !== true ||
    !input.reason?.trim() ||
    input.reason.trim().length > 500 ||
    !safeRefundOperatorText(input.reason) ||
    !Number.isFinite(transferredAt.getTime()) ||
    transferredAt.getTime() > Date.now()
  )
    throw new OrderResolutionError('REFUND_MANUAL_EVIDENCE_REQUIRED', 422);
}

export function assertRejectionReason(input: Partial<RefundAdminActionInput>) {
  if (
    !input.reason?.trim() ||
    input.reason.trim().length < 3 ||
    input.reason.trim().length > 500 ||
    !safeRefundOperatorText(input.reason)
  )
    throw new OrderResolutionError('REFUND_REASON_REQUIRED', 422);
}

export function refundActionOutcome(action: Exclude<RecordedRefundAction, 'RECONCILE'>) {
  const manual = action === 'RECORD_MANUAL_REFUND';
  const transition = manual ? 'PENDING_CONFIRMATION' : action;
  const state =
    action === 'REVIEW'
      ? 'REFUND_REVIEW'
      : transition === 'PENDING_CONFIRMATION'
        ? 'REFUND_PENDING_CONFIRMATION'
        : 'NEEDS_REVIEW';
  return { manual, transition, state };
}

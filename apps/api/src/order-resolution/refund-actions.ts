import type { Pool, PoolClient } from 'pg';
import type { RefundAdminActionInput } from '@sumistore/contracts';
import {
  OrderResolutionError,
  type RefundRow,
  type RefundEvidence,
  type RecordedRefundAction,
} from './types.js';
import {
  assertOwnerTransition,
  assertReconciliationEvidence,
  assertManualRefundInput,
  assertRejectionReason,
  requireRefundEvidence,
  refundActionOutcome,
} from './policy.js';
import {
  lockRefund,
  capturedPayment,
  dispatchConflict,
  supplierConflict,
  reconciliationSnapshot,
  markRefundPending,
} from './refund-store.js';
import { persistReconciliation, persistRefundAction } from './refund-ledger.js';
import { refundTransaction } from './transaction.js';

async function preparePendingRefund(
  client: PoolClient,
  row: RefundRow,
  manual: boolean,
  evidence: RefundEvidence | undefined,
  input: Partial<RefundAdminActionInput>,
) {
  requireRefundEvidence(evidence);
  const captured = await capturedPayment(client, row.order_id);
  if (!captured || String(captured.amount_vnd) !== String(row.amount_vnd))
    throw new OrderResolutionError('PAYMENT_CAPTURE_NOT_VERIFIED');
  if (
    ['PURCHASING', 'RECONCILING'].includes(row.purchase_state) ||
    ['DELIVERING', 'DELIVERY_UNCERTAIN'].includes(row.fulfillment_state)
  )
    throw new OrderResolutionError('REFUND_OUTCOME_UNCERTAIN');
  if (await dispatchConflict(client, row.order_id))
    throw new OrderResolutionError('REFUND_DELIVERY_CONFLICT');
  const supplier = await supplierConflict(client, row.order_id);
  if (row.purchase_state === 'PURCHASED' || supplier)
    throw new OrderResolutionError('REFUND_SUPPLIER_UNCERTAIN');
  if (manual) assertManualRefundInput(row, input);
  // Fulfillment dispatch rechecks refund_state under this same order lock.
  await markRefundPending(client, row.order_id);
}

/** Record an Owner decision/evidence. This workflow never transfers money or calls suppliers. */
export async function recordRefundAction(
  pool: Pool,
  orderId: string,
  action: RecordedRefundAction,
  subject: string,
  revision: number,
  evidence: RefundEvidence | undefined,
  input: Partial<RefundAdminActionInput>,
) {
  try {
    await refundTransaction(pool, async (client) => {
      const row = await lockRefund(client, orderId);
      assertOwnerTransition(row, action, revision, evidence);
      if (action === 'RECONCILE') {
        assertReconciliationEvidence(row, input, evidence);
        // The snapshot is durable DB evidence, not a live supplier lookup.
        const snapshot = await reconciliationSnapshot(client, orderId);
        await persistReconciliation(client, row, subject, {
          reason: input.reason!.trim(),
          reference: evidence!.reference,
          hash: evidence!.hash,
          paymentState: row.payment_state,
          purchaseState: row.purchase_state,
          fulfillmentState: row.fulfillment_state,
          ...snapshot,
          supplierLookupSupported: false,
        });
        return;
      }
      if (action === 'PENDING_CONFIRMATION' || action === 'RECORD_MANUAL_REFUND')
        await preparePendingRefund(client, row, action === 'RECORD_MANUAL_REFUND', evidence, input);
      if (action === 'REJECTED') assertRejectionReason(input);
      await persistRefundAction(
        client,
        row,
        action,
        subject,
        evidence,
        input,
        refundActionOutcome(action),
      );
    });
  } catch (error) {
    if ((error as { code?: string }).code === '23505')
      throw new OrderResolutionError('REFUND_REFERENCE_ALREADY_USED');
    throw error;
  }
}

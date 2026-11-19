import type { Pool, PoolClient } from 'pg';
import { verifiedCapturedPaymentSql } from '@sumistore/customer';
import { refundDispatchConflict, supplierRefundConflict } from './queries.js';
import {
  OrderResolutionError,
  type CapturedPayment,
  type RefundRow,
  type RefundPreflight,
} from './types.js';

export async function lockRefund(client: PoolClient, orderId: string): Promise<RefundRow> {
  // Lock both refund_requests and orders, as worker dispatch also locks the order.
  const row = (
    await client.query<RefundRow>(
      `SELECT r.*,o.payment_state,o.purchase_state,o.fulfillment_state,o.refund_state
    FROM refund_requests r JOIN orders o ON o.id=r.order_id WHERE o.id=$1 FOR UPDATE`,
      [orderId],
    )
  ).rows[0];
  if (!row) throw new OrderResolutionError('REFUND_REQUEST_NOT_FOUND', 404);
  return row;
}

export async function refundPreflight(pool: Pool, orderId: string): Promise<RefundPreflight> {
  const row = (
    await pool.query<RefundPreflight>(
      `SELECT r.id,r.revision,r.status,r.amount_vnd,r.evidence_reference,r.evidence_hash,
      o.payment_state,o.purchase_state,o.fulfillment_state,o.refund_state,
      pay.amount_vnd AS captured_amount_vnd,pay.currency AS captured_currency
    FROM refund_requests r JOIN orders o ON o.id=r.order_id
    LEFT JOIN LATERAL (${verifiedCapturedPaymentSql}) pay ON true
    WHERE o.id=$1`,
      [orderId],
    )
  ).rows[0];
  if (!row) throw new OrderResolutionError('REFUND_REQUEST_NOT_FOUND', 404);
  return row;
}

export async function capturedPayment(
  client: PoolClient,
  orderId: string,
): Promise<CapturedPayment | undefined> {
  return (
    await client.query<CapturedPayment>(
      `SELECT pay.amount_vnd,pay.currency FROM orders o
    JOIN LATERAL (${verifiedCapturedPaymentSql}) pay ON true WHERE o.id=$1`,
      [orderId],
    )
  ).rows[0];
}

export async function dispatchConflict(client: PoolClient, orderId: string) {
  return Boolean(
    (
      await client.query<{ conflict: boolean }>(
        `SELECT (${refundDispatchConflict}) AS conflict FROM orders o WHERE o.id=$1`,
        [orderId],
      )
    ).rows[0]?.conflict,
  );
}

export async function supplierConflict(client: PoolClient, orderId: string) {
  return Boolean(
    (
      await client.query<{ conflict: boolean }>(
        `SELECT (${supplierRefundConflict}) AS conflict FROM orders o WHERE o.id=$1`,
        [orderId],
      )
    ).rows[0]?.conflict,
  );
}

export async function reconciliationSnapshot(client: PoolClient, orderId: string) {
  return (
    await client.query<{ supplier_conflict: boolean; dispatch_conflict: boolean }>(
      `SELECT (${supplierRefundConflict}) AS supplier_conflict, (${refundDispatchConflict}) AS dispatch_conflict FROM orders o WHERE o.id=$1`,
      [orderId],
    )
  ).rows[0];
}

export async function markRefundPending(client: PoolClient, orderId: string) {
  // Enrichment of an already pending manual transfer intentionally changes no order row.
  await client.query(
    "UPDATE orders SET refund_state='REFUND_PENDING' WHERE id=$1 AND refund_state='NONE'",
    [orderId],
  );
}

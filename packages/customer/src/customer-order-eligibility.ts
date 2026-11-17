import type { PoolClient } from 'pg';
import type { AccessRow } from './customer-access-types.js';
import { accessHash, CustomerAccessError, validAccessToken } from './customer-access-session.js';
import { customerCancellationColumns } from './cancellation-policy.js';
import { verifiedCapturedPaymentSql } from './refund-request.js';
import {
  customerOrderPaymentState,
  customerOrderState,
  canCustomerCancelOrder,
  customerOrderStatusLabels,
  type CustomerOrderWebView,
} from '@sumistore/contracts';

const acknowledgedDeliveryPartSql = `(o.sales_channel='WEBSITE' AND p.message_id ~ '^WEB:[a-f0-9-]+:[1-9][0-9]*$') OR (o.sales_channel<>'WEBSITE' AND p.message_id ~ '^[1-9][0-9]*$')`;
export const eligibleArtifactSql = `o.payment_state='PAID' AND o.purchase_state='PURCHASED' AND o.fulfillment_state='DELIVERED' AND o.refund_state='NONE'
 AND EXISTS(SELECT 1 FROM fulfillments f WHERE f.order_id=o.id AND f.owner_telegram_snapshot IS NOT DISTINCT FROM o.owner_telegram_snapshot AND f.state='DELIVERED'
 AND EXISTS(SELECT 1 FROM fulfillment_delivery_parts p WHERE p.fulfillment_id=f.id AND p.state='SENT' AND (${acknowledgedDeliveryPartSql}))
 AND NOT EXISTS(SELECT 1 FROM fulfillment_delivery_parts p WHERE p.fulfillment_id=f.id AND (p.state<>'SENT' OR p.message_id IS NULL OR NOT (${acknowledgedDeliveryPartSql}))))`;

export class CustomerOrderEligibility {
  async authorized(
    client: PoolClient,
    sessionRaw: string | undefined,
    code: string,
  ): Promise<AccessRow> {
    if (!sessionRaw || !validAccessToken(sessionRaw))
      throw new CustomerAccessError('UNAUTHORIZED', 401);
    const session = (
      await client.query(
        'SELECT * FROM customer_web_sessions WHERE session_hash=$1 AND expires_at>now() AND revoked_at IS NULL FOR SHARE',
        [accessHash(sessionRaw)],
      )
    ).rows[0];
    if (!session) throw new CustomerAccessError('UNAUTHORIZED', 401);
    const row = (
      await client.query(
        `SELECT o.*,(${eligibleArtifactSql}) AS artifact_available FROM orders o JOIN customers u ON u.id=o.customer_id JOIN customer_order_grants g ON g.order_id=o.id
      WHERE o.public_code=$1 AND g.session_hash=$2 AND o.customer_id=$3 AND o.owner_telegram_snapshot=$4 AND u.telegram_user_id=$4 FOR SHARE OF o`,
        [code, session.session_hash, session.customer_id, session.owner_telegram],
      )
    ).rows[0];
    if (!row) throw new CustomerAccessError('NOT_FOUND', 404);
    return row;
  }

  async forCustomer(client: PoolClient, customerId: string, code: string): Promise<AccessRow> {
    const row = (
      await client.query(
        `SELECT o.*,(${eligibleArtifactSql}) AS artifact_available FROM orders o
           WHERE o.public_code=$1 AND o.customer_id=$2::uuid
           FOR SHARE OF o`,
        [code, customerId],
      )
    ).rows[0];
    if (!row) throw new CustomerAccessError('NOT_FOUND', 404);
    return row;
  }

  async detail(
    client: PoolClient,
    session: string | undefined,
    code: string,
    supportText: string,
  ): Promise<CustomerOrderWebView> {
    const row = await this.authorized(client, session, code);
    const resolution = (
      await client.query(
        `SELECT p17_resolution_state(o.payment_state,o.purchase_state,o.fulfillment_state,o.refund_state,r.status) AS state,
        r.status AS refund_status,pay.amount_vnd AS captured_amount_vnd,${customerCancellationColumns}
        FROM orders o LEFT JOIN refund_requests r ON r.order_id=o.id
        LEFT JOIN payment_intents i ON i.order_id=o.id AND i.superseded_by IS NULL LEFT JOIN payments p ON p.id=i.payment_id
        LEFT JOIN LATERAL (${verifiedCapturedPaymentSql}) pay ON true WHERE o.id=$1`,
        [row.id],
      )
    ).rows[0]!;
    const status = customerOrderState({
      payment_state: row.payment_state,
      purchase_state: row.purchase_state,
      fulfillment_state: row.fulfillment_state,
      intent_status: resolution.intent_status,
    });
    const metadata = row.delivery_metadata_snapshot ?? {};
    const text = (key: string) =>
      typeof metadata[key] === 'string' ? (metadata[key] as string) : null;
    return {
      publicCode: row.public_code,
      title: row.product_title_snapshot ?? 'Sản phẩm',
      quantity: row.quantity,
      unitPriceVnd: Number(row.sale_price_snapshot_vnd),
      totalVnd: Number(
        row.total_snapshot_vnd ?? Number(row.sale_price_snapshot_vnd) * row.quantity,
      ),
      createdAt: new Date(row.created_at).toISOString(),
      paymentState: customerOrderPaymentState(row.payment_state, resolution.intent_status),
      purchaseState: row.purchase_state,
      fulfillmentState: row.fulfillment_state,
      status,
      statusLabel: customerOrderStatusLabels[status],
      canCancel: canCustomerCancelOrder({ ...row, ...resolution }),
      canceledAt: row.canceled_at ? new Date(row.canceled_at).toISOString() : null,
      cancellationReason: row.cancellation_reason ?? null,
      expiresAt: row.payment_expires_at ? new Date(row.payment_expires_at).toISOString() : null,
      description: text('description'),
      usageGuide: text('instructions'),
      warranty: text('warranty'),
      deliveryFormat: row.delivery_format,
      artifactAvailable: Boolean(row.artifact_available),
      zipAvailable: Boolean(row.artifact_available),
      supportText,
      resolutionState: resolution.state,
      refundStatus: resolution.refund_status ?? null,
      refundConsiderationAmountVnd:
        resolution.captured_amount_vnd == null ? null : Number(resolution.captured_amount_vnd),
      canRequestRefund:
        row.payment_state === 'PAID' &&
        row.fulfillment_state !== 'DELIVERED' &&
        row.refund_state === 'NONE' &&
        !resolution.refund_status &&
        resolution.captured_amount_vnd != null,
      payment: null,
    };
  }
}

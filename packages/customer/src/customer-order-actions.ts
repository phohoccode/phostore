import {
  customerOrderPaymentState,
  customerOrderState,
  canCustomerCancelOrder,
} from '@sumistore/contracts';
import type { CustomerOrder } from '@sumistore/contracts';
import { Pool } from 'pg';
import { requestOrderRefund, verifiedCapturedPaymentSql } from './refund-request.js';
import { customerCancellationColumns } from './cancellation-policy.js';
import type { CustomerPool } from './customer-types.js';
import { iso, money } from './customer-pricing.js';

const titleApproved = `EXISTS(SELECT 1 FROM audit_logs a WHERE a.aggregate_id=s.id AND a.action='STORE_PRODUCT_UPDATED' AND (a.metadata->'fields') ? 'title')`;

export class CustomerOrderActions {
  constructor(private readonly pool: CustomerPool) {}

  async orders(telegramUserId: string, page = 1, pageSize = 10): Promise<CustomerOrder[]> {
    if (
      !Number.isInteger(page) ||
      page < 1 ||
      page > 10000 ||
      !Number.isInteger(pageSize) ||
      pageSize < 1 ||
      pageSize > 10
    )
      throw new Error('INVALID_ORDER_PAGE');
    return this.ordersWindow(telegramUserId, (page - 1) * pageSize, pageSize);
  }

  async ordersWindow(
    telegramUserId: string,
    offset: number,
    limit: number,
  ): Promise<CustomerOrder[]> {
    if (
      !Number.isInteger(offset) ||
      offset < 0 ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 10
    )
      throw new Error('INVALID_ORDER_PAGE');
    if (!/^[0-9]{1,30}$/.test(telegramUserId)) return [];
    const rows = await this.pool.query(
      `SELECT o.public_code,o.quantity,o.sale_price_snapshot_vnd,o.payment_state,i.status AS intent_status,o.purchase_state,o.fulfillment_state,o.created_at,o.payment_mode,COALESCE(o.product_title_snapshot,CASE WHEN ${titleApproved} THEN s.display_name END) AS display_name FROM orders o JOIN customers c ON c.id=o.customer_id LEFT JOIN store_products s ON s.id=o.store_product_id LEFT JOIN payment_intents i ON i.order_id=o.id AND i.superseded_by IS NULL WHERE c.telegram_user_id=$1 AND (o.owner_telegram_snapshot IS NULL OR o.owner_telegram_snapshot=$1) ORDER BY o.created_at DESC,o.id DESC LIMIT $2 OFFSET $3`,
      [telegramUserId, limit, offset],
    );
    return rows.rows.map((row) => {
      const unit = money(row.sale_price_snapshot_vnd);
      const total = unit === null ? null : BigInt(unit) * BigInt(row.quantity);
      if (total === null || total > BigInt(Number.MAX_SAFE_INTEGER))
        throw new Error('order_amount_out_of_range');
      return {
        publicCode: String(row.public_code),
        productTitle:
          (row.payment_mode === 'TEST' ? '[TEST] ' : '') + String(row.display_name ?? 'Sản phẩm'),
        quantity: Number(row.quantity),
        paymentState: customerOrderPaymentState(String(row.payment_state), row.intent_status),
        purchaseState: String(row.purchase_state),
        fulfillmentState: String(row.fulfillment_state),
        amountVnd: Number(total),
        state: customerOrderState(row),
        createdAt: iso(row.created_at),
      };
    });
  }

  async orderResolution(telegramUserId: string, publicCode: string) {
    if (!/^SS[A-Z0-9]{1,32}$/.test(publicCode) || !/^[0-9]{1,16}$/.test(telegramUserId))
      throw new Error('ORDER_NOT_FOUND');
    const row = (
      await this.pool.query(
        `SELECT o.public_code,o.product_title_snapshot,o.total_snapshot_vnd,o.canceled_at,o.payment_expires_at,o.payment_state,o.purchase_state,o.fulfillment_state,o.refund_state,${customerCancellationColumns},p17_resolution_state(o.payment_state,o.purchase_state,o.fulfillment_state,o.refund_state,r.status) AS order_resolution_state,r.status refund_status,pay.amount_vnd AS captured_amount_vnd
      FROM orders o JOIN customers c ON c.id=o.customer_id LEFT JOIN refund_requests r ON r.order_id=o.id LEFT JOIN payment_intents i ON i.order_id=o.id AND i.superseded_by IS NULL LEFT JOIN payments p ON p.id=i.payment_id LEFT JOIN LATERAL (${verifiedCapturedPaymentSql}) pay ON true
      WHERE o.public_code=$1 AND c.telegram_user_id=$2 AND o.owner_telegram_snapshot=$2`,
        [publicCode, telegramUserId],
      )
    ).rows[0];
    if (!row) throw new Error('ORDER_NOT_FOUND');
    return {
      publicCode: String(row.public_code),
      title: String(row.product_title_snapshot ?? 'Sản phẩm'),
      amountVnd: Number(row.total_snapshot_vnd ?? 0),
      canCancel: canCustomerCancelOrder(row),
      canceledAt: row.canceled_at ? iso(row.canceled_at) : null,
      paymentState: customerOrderPaymentState(String(row.payment_state), row.intent_status),
      purchaseState: String(row.purchase_state),
      fulfillmentState: String(row.fulfillment_state),
      resolutionState: String(row.order_resolution_state),
      refundStatus: row.refund_status ? String(row.refund_status) : null,
      refundConsiderationAmountVnd:
        row.captured_amount_vnd == null ? null : Number(row.captured_amount_vnd),
      canRequestRefund:
        row.payment_state === 'PAID' &&
        row.fulfillment_state !== 'DELIVERED' &&
        row.refund_state === 'NONE' &&
        !row.refund_status &&
        row.captured_amount_vnd != null,
    };
  }

  async requestRefund(telegramUserId: string, publicCode: string) {
    if (!('connect' in this.pool)) throw new Error('REFUND_UNAVAILABLE');
    return requestOrderRefund(this.pool as Pool, telegramUserId, publicCode);
  }
}

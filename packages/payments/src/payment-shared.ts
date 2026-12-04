import type { PaymentStatus } from '@sumistore/contracts';
import { customerCancellationColumns, type CustomerRepositoryOptions } from '@sumistore/customer';
import { PayosWebhookVerificationError } from '@sumistore/payos';
import { loadFulfillmentKeyring } from '@sumistore/security';
import { type AvailabilityResult } from '@sumistore/sumistore';
import { createHash } from 'node:crypto';
import type { QueryResultRow } from 'pg';
export class PaymentError extends Error {
  constructor(
    readonly code: string,
    readonly statusCode = 422,
  ) {
    super(code);
  }
}

export class PaymentWebhookVerificationError extends PaymentError {
  readonly verificationStage: PayosWebhookVerificationError['stage'];
  readonly invalidFields: readonly string[];
  constructor(error: PayosWebhookVerificationError) {
    // Preserve the public rejection contract while keeping safe internal diagnostics.
    super('INVALID_WEBHOOK_SIGNATURE', 400);
    this.verificationStage = error.stage;
    this.invalidFields = error.invalidFields;
  }
}

export type Row = QueryResultRow;

export const hash = (s: string) => createHash('sha256').update(s).digest('hex');

export const canonicalProductReference = (value: string) =>
  /^[0-9a-f-]{36}$/i.test(value) ? value.toLowerCase() : value;

export const paymentIntentStatusSql = `(CASE WHEN i.status='PENDING' AND i.cancellation_state<>'NONE' THEN 'CANCEL_PENDING' ELSE i.status END)`;

export const paymentIntentStatus = (r: Row): PaymentStatus =>
  r.status === 'PENDING' && r.cancellation_state !== 'NONE'
    ? 'CANCEL_PENDING'
    : (r.status as PaymentStatus);

export const websiteCheckoutOwner = (checkoutKey: string) =>
  `web:${hash(checkoutKey).slice(0, 48)}`;

export const select = `SELECT i.*,p.payos_payment_link_id,p.provider_transaction_id,o.public_code,o.store_product_id,o.product_title_snapshot,o.sale_price_snapshot_vnd,o.cost_price_snapshot_vnd,o.total_snapshot_vnd,o.quantity,o.payment_method,o.supplier_id,o.discount_snapshot,o.supplier_purchase_snapshot,o.payment_expires_at,o.owner_telegram_snapshot,o.payment_state,o.purchase_state,o.fulfillment_state,o.refund_state,o.canceled_at,o.cancellation_reason,${customerCancellationColumns} FROM payment_intents i JOIN orders o ON o.id=i.order_id JOIN payments p ON p.id=i.payment_id`;

export const PAYMENT_REVIEW_SQL = `(i.status='PAYMENT_REVIEW' OR EXISTS(SELECT 1 FROM payment_receipt_reviews pr WHERE pr.intent_id=i.id AND pr.resolved_at IS NULL) OR (i.status='FAILED' AND o.refund_state<>'REFUNDED' AND NOT EXISTS(SELECT 1 FROM reconciliation_cases rc WHERE rc.order_id=o.id AND rc.status='RESOLVED')))`;

export const adminSelect = `SELECT i.*,o.public_code,o.sales_channel AS order_sales_channel,o.product_title_snapshot,o.sale_price_snapshot_vnd,o.total_snapshot_vnd,o.quantity,o.payment_expires_at,o.customer_id,o.refund_state,p.payos_order_code,p.payos_payment_link_id,p.provider_transaction_id,p.provider_event_id,p.received_at,c.telegram_user_id,c.telegram_username,c.telegram_first_name,c.telegram_last_name,c.telegram_profile_updated_at,inbox.inbox_exists,inbox.signature_verified,inbox.processed_at AS inbox_processed_at,review_ev.kind AS review_event_kind,(${PAYMENT_REVIEW_SQL}) AS needs_review FROM payment_intents i JOIN orders o ON o.id=i.order_id AND i.superseded_by IS NULL JOIN payments p ON p.id=i.payment_id LEFT JOIN customers c ON c.id=o.customer_id LEFT JOIN LATERAL (SELECT true AS inbox_exists,e.signature_verified,e.processed_at FROM payment_event_inbox e WHERE (p.provider_event_id IS NOT NULL AND e.event_key=p.provider_event_id) OR e.intent_id=i.id ORDER BY e.signature_verified DESC,e.processed_at DESC NULLS LAST,e.received_at DESC LIMIT 1) inbox ON true LEFT JOIN LATERAL (SELECT pe.kind FROM payment_events pe WHERE pe.intent_id=i.id AND (pe.next_status='PAYMENT_REVIEW' OR pe.kind IN ('ADDITIONAL_PAYMENT','REFERENCE_REUSED','AMOUNT_MISMATCH','ASSOCIATION_MISMATCH')) ORDER BY pe.created_at DESC,pe.id DESC LIMIT 1) review_ev ON true`;

export function maskTelegramId(value: string | null): string | null {
  if (!value) return null;
  if (value.length <= 4) return '*'.repeat(value.length);
  return `${value.slice(0, 2)}${'*'.repeat(Math.max(2, value.length - 4))}${value.slice(-2)}`;
}

export function mapAdminCustomer(r: Row, role: 'admin' | 'owner' = 'admin') {
  const idShort = String(r.customer_id).slice(0, 8);
  if (role !== 'owner') {
    return { customerDisplay: `Khách hàng #${idShort}`, customerIdMasked: null };
  }
  const first = r.telegram_first_name == null ? '' : String(r.telegram_first_name).trim();
  const last = r.telegram_last_name == null ? '' : String(r.telegram_last_name).trim();
  const username = r.telegram_username ? String(r.telegram_username) : null;
  const customerDisplay =
    first || last
      ? [first, last].filter(Boolean).join(' ')
      : username
        ? `@${username}`
        : `Khách hàng #${idShort}`;
  return {
    customerDisplay,
    customerIdMasked: maskTelegramId(r.telegram_user_id ? String(r.telegram_user_id) : null),
  };
}

export type PaymentOptions = {
  now?: () => Date;
  enabled: boolean;
  testMode: boolean;
  botTestMode: boolean;
  testUserIds: string[];
  liveEnabled?: boolean;
  mode?: 'TEST' | 'LIVE';
  channel?: 'TELEGRAM_QR' | 'WEBSITE';
  returnUrl?: string;
  cancelUrl?: string;
  salesMaintenance?: boolean;
  customer: CustomerRepositoryOptions;
  ttlSeconds?: number;
  supplierPreflight?: (productToken: string, quantity: number) => Promise<AvailabilityResult>;
  supplierFundingPreflight?: (
    lines: readonly { supplierId: string; quantity: number; costVnd: number }[],
    requestId?: string,
  ) => Promise<void>;
  /** Whether supplier purchasing is enabled for this process at startup. */
  purchaseRuntimeEnabled?: boolean;
  canbosoPurchaseEnabled?: boolean;
  nghienaiPurchaseEnabled?: boolean;
  lehaiPurchaseEnabled?: boolean;
  purchaseInputKeys?: ReturnType<typeof loadFulfillmentKeyring>;
  logger?: PaymentLogger;
  walletTopupEnabled?: boolean;
  walletCheckoutEnabled?: boolean;
  ownsWalletPayments?: boolean;
};

export type PaymentLogger = {
  info?: (fields: Record<string, unknown>, message?: string) => void;
  warn?: (fields: Record<string, unknown>, message?: string) => void;
  error?: (fields: Record<string, unknown>, message?: string) => void;
};

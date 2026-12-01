import type { WalletBalance, WalletTopup, WalletTransaction } from '@sumistore/contracts';
import type { Pool } from 'pg';
import type { PaymentRepository } from './payment-repository.js';
import { PaymentError, type Row } from './payment-shared.js';

export type WalletDb = Pick<PaymentRepository, 'pool'> | Pool;

export function assertWalletCustomer(customerId: string): void {
  if (!/^[0-9a-f-]{36}$/i.test(customerId)) throw new PaymentError('CUSTOMER_NOT_FOUND', 404);
}

export function poolOfWalletDb(db: WalletDb): Pool {
  return 'pool' in db ? db.pool : db;
}

function mapBalance(row: Row, customerId: string): WalletBalance {
  return {
    customerId,
    currency: 'VND',
    availableBalanceVnd: Number(row.available_balance_vnd ?? 0),
    updatedAt: new Date(row.updated_at ?? Date.now()).toISOString(),
  };
}

function mapTransaction(row: Row): WalletTransaction {
  return {
    id: String(row.id),
    direction: row.direction,
    operationType: row.operation_type,
    amountVnd: Number(row.amount_vnd),
    sourceType: row.source_type,
    sourceId: String(row.source_id),
    balanceAfterVnd: Number(row.balance_after_vnd),
    createdAt: new Date(row.created_at).toISOString(),
  };
}

function mapTopup(row: Row): WalletTopup {
  const showPaymentMaterial =
    row.status === 'PENDING' && new Date(row.expires_at).getTime() > Date.now();
  return {
    id: String(row.id),
    amountVnd: Number(row.amount_vnd),
    currency: 'VND',
    status: row.status,
    payosOrderCode: Number(row.payos_order_code),
    ...(showPaymentMaterial && row.checkout_url ? { checkoutUrl: String(row.checkout_url) } : {}),
    ...(showPaymentMaterial && row.qr_payload ? { qrPayload: String(row.qr_payload) } : {}),
    expiresAt: new Date(row.expires_at).toISOString(),
    createdAt: new Date(row.created_at).toISOString(),
  };
}

export async function walletBalance(db: WalletDb, customerId: string) {
  assertWalletCustomer(customerId);
  const row = (
    await poolOfWalletDb(db).query(
      `SELECT customer_id,available_balance_vnd,updated_at FROM customer_wallets WHERE customer_id=$1`,
      [customerId],
    )
  ).rows[0];
  return mapBalance(row ?? { available_balance_vnd: 0, updated_at: new Date() }, customerId);
}

export async function walletTransactions(
  db: WalletDb,
  customerId: string,
  limit = 25,
  cursor?: string,
) {
  assertWalletCustomer(customerId);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100)
    throw new PaymentError('INVALID_LIMIT', 400);
  const position =
    cursor === undefined
      ? null
      : /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}(?:\d{3})?Z)(?:\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}))?$/i.exec(
          cursor,
        );
  const cursorTime = position?.[1];
  if (cursor !== undefined) {
    const timestamp = new Date(cursorTime ?? '');
    if (
      !cursorTime ||
      cursorTime.startsWith('0000-') ||
      !Number.isFinite(timestamp.getTime()) ||
      timestamp.toISOString().slice(0, 23) !== cursorTime.slice(0, 23)
    )
      throw new PaymentError('INVALID_WALLET_CURSOR', 400);
  }
  const rows = (
    await poolOfWalletDb(db).query(
      `SELECT id,direction,operation_type,amount_vnd,source_type,source_id,balance_after_vnd,created_at,
              to_char(created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_time
       FROM wallet_ledger_entries WHERE customer_id=$1
       AND ($2::timestamptz IS NULL OR created_at < $2 OR (created_at=$2 AND id < $3::uuid))
       ORDER BY created_at DESC,id DESC LIMIT $4`,
      [customerId, cursorTime ?? null, position?.[2] ?? null, limit + 1],
    )
  ).rows;
  const items = rows.slice(0, limit).map(mapTransaction);
  const last = rows[limit - 1];
  return {
    items,
    nextCursor: rows.length > limit && last ? `${last.cursor_time}/${last.id}` : null,
  };
}

export async function walletTopups(db: WalletDb, customerId: string, limit = 25) {
  assertWalletCustomer(customerId);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100)
    throw new PaymentError('INVALID_LIMIT', 400);
  const rows = (
    await poolOfWalletDb(db).query(
      `SELECT id,amount_vnd,status,payos_order_code,checkout_url,qr_payload,expires_at,created_at
       FROM wallet_topups WHERE customer_id=$1 ORDER BY created_at DESC,id DESC LIMIT $2`,
      [customerId, limit],
    )
  ).rows;
  return { items: rows.map(mapTopup) };
}

export async function walletPayments(db: WalletDb, customerId: string, limit = 25) {
  assertWalletCustomer(customerId);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100)
    throw new PaymentError('INVALID_LIMIT', 400);
  const rows = (
    await poolOfWalletDb(db).query(
      `SELECT id,public_code,product_title_snapshot,quantity,total_snapshot_vnd,payment_state,purchase_state,fulfillment_state,refund_state,created_at
       FROM orders WHERE customer_id=$1 AND payment_provider='WALLET' ORDER BY created_at DESC,id DESC LIMIT $2`,
      [customerId, limit],
    )
  ).rows;
  return {
    items: rows.map((row) => ({
      orderId: String(row.id),
      publicCode: String(row.public_code),
      title: String(row.product_title_snapshot),
      quantity: Number(row.quantity),
      amountVnd: Number(row.total_snapshot_vnd),
      paymentState: String(row.payment_state),
      purchaseState: String(row.purchase_state),
      fulfillmentState: String(row.fulfillment_state),
      refundState: String(row.refund_state),
      createdAt: new Date(row.created_at).toISOString(),
    })),
  };
}

export async function walletReconciliation(db: WalletDb) {
  const {
    rows: [row],
  } = await poolOfWalletDb(db).query(`
    WITH expected_debits AS (
      SELECT o.id,o.customer_id,o.total_snapshot_vnd,p.amount_vnd AS payment_amount
      FROM orders o LEFT JOIN payments p ON p.order_id=o.id AND p.provider='WALLET'
        AND p.currency='VND' AND p.status='PAID'
      WHERE o.payment_provider='WALLET' AND o.payment_state='PAID'
    ), balances AS (
      SELECT customer_id,sum(CASE WHEN direction='CREDIT' THEN amount_vnd ELSE -amount_vnd END) AS total
      FROM wallet_ledger_entries GROUP BY customer_id
    )
    SELECT statement_timestamp() AS checked_at,
      (SELECT count(*) FROM customer_wallets w LEFT JOIN balances b USING(customer_id)
       WHERE w.available_balance_vnd <> COALESCE(b.total,0)) AS balance_mismatches,
      (SELECT count(*) FROM expected_debits o
       FULL JOIN (SELECT * FROM wallet_ledger_entries WHERE operation_type='WALLET_PAYMENT') l
         ON l.source_id=o.id
       WHERE o.id IS NULL OR l.id IS NULL OR l.customer_id IS DISTINCT FROM o.customer_id
         OR l.amount_vnd IS DISTINCT FROM o.total_snapshot_vnd
         OR l.amount_vnd IS DISTINCT FROM o.payment_amount) AS debit_mismatches,
      (SELECT count(*) FROM (SELECT * FROM wallet_topups WHERE status='PAID_CREDITED') t
       FULL JOIN (SELECT * FROM wallet_ledger_entries WHERE operation_type='TOPUP_CREDIT') l
         ON l.source_id=t.id
       WHERE t.id IS NULL OR l.id IS NULL OR l.customer_id<>t.customer_id OR l.amount_vnd<>t.amount_vnd
         OR NOT EXISTS (SELECT 1 FROM payment_event_inbox e WHERE e.order_code=t.payos_order_code
           AND e.reference=t.payos_reference AND e.link_id=t.payos_payment_link_id
           AND e.mode=t.mode AND e.currency=t.currency AND e.amount=t.amount_vnd
           AND e.result='PAID' AND (e.signature_verified OR e.signed_merchant_fingerprint=t.merchant_fingerprint)))
       AS topup_mismatches,
      (SELECT count(*) FROM wallet_refunds r
       FULL JOIN (SELECT * FROM wallet_ledger_entries WHERE operation_type='WALLET_REFUND') l
         ON l.source_id=r.id AND l.id=r.refund_ledger_id
       LEFT JOIN wallet_ledger_entries d ON d.id=r.original_debit_id
       LEFT JOIN orders o ON o.id=r.order_id
       WHERE r.id IS NULL OR l.id IS NULL OR d.id IS NULL OR o.id IS NULL
         OR d.operation_type<>'WALLET_PAYMENT' OR d.source_id<>r.order_id
         OR r.customer_id<>d.customer_id OR r.customer_id<>l.customer_id
         OR r.amount_vnd<>d.amount_vnd OR r.amount_vnd<>l.amount_vnd
         OR o.refund_state<>'REFUNDED' OR o.purchase_state<>'PURCHASE_FAILED'
         OR o.fulfillment_state<>'NOT_READY') AS refund_mismatches,
      (SELECT count(*) FROM wallet_topups WHERE status='RECONCILIATION_REQUIRED'
         OR (status='PAID_CREDITED' AND reconciliation_reason IS NOT NULL)) AS topups_requiring_review
  `);
  return {
    checkedAt: row.checked_at.toISOString(),
    balanceMismatchCount: Number(row.balance_mismatches),
    debitMismatchCount: Number(row.debit_mismatches),
    topupMismatchCount: Number(row.topup_mismatches),
    refundMismatchCount: Number(row.refund_mismatches),
    topupsRequiringReviewCount: Number(row.topups_requiring_review),
  };
}

async function getWalletTopup(db: WalletDb, customerId: string, id: string) {
  assertWalletCustomer(customerId);
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new PaymentError('TOPUP_NOT_FOUND', 404);
  const row = (
    await poolOfWalletDb(db).query(
      `SELECT id,amount_vnd,status,payos_order_code,checkout_url,qr_payload,expires_at,created_at
       FROM wallet_topups WHERE id=$1 AND customer_id=$2`,
      [id, customerId],
    )
  ).rows[0];
  if (!row) throw new PaymentError('TOPUP_NOT_FOUND', 404);
  return mapTopup(row);
}

export function walletTopup(repo: PaymentRepository, customerId: string, id: string) {
  return getWalletTopup(repo, customerId, id);
}

export function walletTopupStatus(db: WalletDb, customerId: string, id: string) {
  return getWalletTopup(db, customerId, id);
}

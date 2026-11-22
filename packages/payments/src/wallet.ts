import type { WalletBalance, WalletTopup, WalletTransaction } from '@sumistore/contracts';
import { randomBytes, randomUUID } from 'node:crypto';
import { PayosCreateError, payosDescriptionMatches } from '@sumistore/payos';
import type { Pool, PoolClient } from 'pg';
import type { PaymentRepository } from './payment-repository.js';
import { PaymentError, Row } from './payment-shared.js';

const MAX_SAFE_VND = Number.MAX_SAFE_INTEGER;
const DEFAULT_MIN_TOPUP_VND = 10_000;
const DEFAULT_MAX_TOPUP_VND = 10_000_000;

function assertCustomer(customerId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(customerId)) throw new PaymentError('CUSTOMER_NOT_FOUND', 404);
}

type WalletDb = Pick<PaymentRepository, 'pool'> | Pool;
function poolOf(db: WalletDb) {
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
  const showPaymentMaterial = row.status === 'PENDING' && new Date(row.expires_at).getTime() > Date.now();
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
  assertCustomer(customerId);
  const pool = poolOf(db);
  const row = (
    await pool.query(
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
  assertCustomer(customerId);
  const pool = poolOf(db);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100)
    throw new PaymentError('INVALID_LIMIT', 400);
  const position = cursor?.split('/');
  if (position && (
    position.length !== 2 ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/.test(position[0]!) ||
    !Number.isFinite(Date.parse(position[0]!)) ||
    !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(position[1]!)
  )) throw new PaymentError('INVALID_WALLET_CURSOR', 400);
  const rows = (
    await pool.query(
      `SELECT id,direction,operation_type,amount_vnd,source_type,source_id,balance_after_vnd,created_at,
              to_char(created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_time
       FROM wallet_ledger_entries WHERE customer_id=$1
       AND ($2::timestamptz IS NULL OR (created_at,id) < ($2::timestamptz,$3::uuid))
       ORDER BY created_at DESC,id DESC LIMIT $4`,
      [customerId, position?.[0] ?? null, position?.[1] ?? null, limit + 1],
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
  assertCustomer(customerId);
  const pool = poolOf(db);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100)
    throw new PaymentError('INVALID_LIMIT', 400);
  const rows = (
    await pool.query(
      `SELECT id,amount_vnd,status,payos_order_code,checkout_url,qr_payload,expires_at,created_at
       FROM wallet_topups WHERE customer_id=$1 ORDER BY created_at DESC,id DESC LIMIT $2`,
      [customerId, limit],
    )
  ).rows;
  return { items: rows.map(mapTopup) };
}

export async function walletPayments(db: WalletDb, customerId: string, limit = 25) {
  assertCustomer(customerId);
  const pool = poolOf(db);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100)
    throw new PaymentError('INVALID_LIMIT', 400);
  const rows = (
    await pool.query(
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
  const pool = poolOf(db);
  const balanceMismatch = await pool.query(
    `SELECT count(*)::int AS count FROM customer_wallets w
     WHERE w.available_balance_vnd <> COALESCE((
       SELECT sum(CASE WHEN l.direction='CREDIT' THEN l.amount_vnd ELSE -l.amount_vnd END)
       FROM wallet_ledger_entries l WHERE l.customer_id=w.customer_id
     ),0)`,
  );
  const debitMismatch = await pool.query(
    `SELECT count(*)::int AS count FROM wallet_ledger_entries l
     LEFT JOIN orders o ON o.id=l.source_id
     LEFT JOIN payments p ON p.order_id=o.id AND p.provider='WALLET' AND p.status='PAID'
     WHERE l.operation_type='WALLET_PAYMENT' AND (
       o.id IS NULL OR o.payment_provider<>'WALLET' OR o.payment_state<>'PAID' OR
       l.customer_id<>o.customer_id OR l.amount_vnd<>o.total_snapshot_vnd OR
       p.id IS NULL OR p.amount_vnd<>l.amount_vnd OR p.currency<>'VND'
     )`,
  );
  const topupMismatch = await pool.query(
    `SELECT count(*)::int AS count FROM wallet_topups t
     WHERE t.status='PAID_CREDITED' AND NOT EXISTS(
       SELECT 1 FROM wallet_ledger_entries l
       WHERE l.source_type='WALLET_TOPUP' AND l.source_id=t.id AND l.operation_type='TOPUP_CREDIT'
         AND l.customer_id=t.customer_id AND l.amount_vnd=t.amount_vnd
     )`,
  );
  const refundMismatch = await pool.query(
    `SELECT count(*)::int AS count FROM wallet_refunds r
     LEFT JOIN wallet_ledger_entries original ON original.id=r.original_debit_id
     LEFT JOIN wallet_ledger_entries refund ON refund.id=r.refund_ledger_id
     WHERE original.id IS NULL OR refund.id IS NULL OR
       original.operation_type<>'WALLET_PAYMENT' OR original.source_type<>'ORDER' OR
       original.source_id<>r.order_id OR original.customer_id<>r.customer_id OR
       original.amount_vnd<>r.amount_vnd OR refund.operation_type<>'WALLET_REFUND' OR
       refund.source_type<>'WALLET_REFUND' OR refund.customer_id<>r.customer_id OR
       refund.amount_vnd<>r.amount_vnd OR refund.direction<>'CREDIT'`,
  );
  return {
    checkedAt: new Date().toISOString(),
    balanceMismatchCount: Number(balanceMismatch.rows[0]?.count ?? 0),
    debitMismatchCount: Number(debitMismatch.rows[0]?.count ?? 0),
    topupMismatchCount: Number(topupMismatch.rows[0]?.count ?? 0),
    refundMismatchCount: Number(refundMismatch.rows[0]?.count ?? 0),
  };
}

export async function walletTopup(repo: PaymentRepository, customerId: string, id: string) {
  assertCustomer(customerId);
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new PaymentError('TOPUP_NOT_FOUND', 404);
  const row = (
    await repo.pool.query(
      `SELECT id,amount_vnd,status,payos_order_code,checkout_url,qr_payload,expires_at,created_at
       FROM wallet_topups WHERE id=$1 AND customer_id=$2`,
      [id, customerId],
    )
  ).rows[0];
  if (!row) throw new PaymentError('TOPUP_NOT_FOUND', 404);
  return mapTopup(row);
}

export async function walletTopupStatus(db: WalletDb, customerId: string, id: string) {
  assertCustomer(customerId);
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new PaymentError('TOPUP_NOT_FOUND', 404);
  const row = (
    await poolOf(db).query(
      `SELECT id,amount_vnd,status,payos_order_code,checkout_url,qr_payload,expires_at,created_at
     FROM wallet_topups WHERE id=$1 AND customer_id=$2`,
      [id, customerId],
    )
  ).rows[0];
  if (!row) throw new PaymentError('TOPUP_NOT_FOUND', 404);
  return mapTopup(row);
}

export async function createWalletTopup(
  repo: PaymentRepository,
  customerId: string,
  amountVnd: number,
  idempotencyKey: string,
) {
  if (
    !repo.options.walletTopupEnabled ||
    !repo.enabled ||
    !['LIVE', 'TEST'].includes(repo.mode()) ||
    repo.channel() !== 'WEBSITE'
  )
    throw new PaymentError('WALLET_DISABLED', 503);
  assertCustomer(customerId);
  if (
    !Number.isSafeInteger(amountVnd) ||
    amountVnd < DEFAULT_MIN_TOPUP_VND ||
    amountVnd > DEFAULT_MAX_TOPUP_VND
  )
    throw new PaymentError('INVALID_TOPUP_AMOUNT', 422);
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(idempotencyKey))
    throw new PaymentError('INVALID_IDEMPOTENCY_KEY', 400);
  const row = await repo.tx(async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
      `wallet-topup:${customerId.toLowerCase()}`,
    ]);
    const existing = (await c.query(
      'SELECT * FROM wallet_topups WHERE customer_id=$1 AND idempotency_key=$2',
      [customerId, idempotencyKey],
    )).rows[0];
    if (existing) {
      if (Number(existing.amount_vnd) !== amountVnd) throw new PaymentError('CHECKOUT_CONFLICT', 409);
      return existing;
    }
    const recent = (await c.query(
      "SELECT count(*)::int AS count FROM wallet_topups WHERE customer_id=$1 AND created_at>now()-interval '1 minute'",
      [customerId],
    )).rows[0];
    if (Number(recent.count) >= 5) throw new PaymentError('WALLET_TOPUP_RATE_LIMITED', 429);
    await c.query(
      'INSERT INTO customer_wallets(customer_id) VALUES($1) ON CONFLICT(customer_id) DO NOTHING',
      [customerId],
    );
    const merchant = repo.merchantFingerprint();
    const code = (await c.query('SELECT reserve_payos_order_code($1,$2) AS n', [
      merchant, repo.mode(),
    ])).rows[0]!.n;
    return (await c.query(
      `INSERT INTO wallet_topups(customer_id,amount_vnd,idempotency_key,payos_order_code,merchant_fingerprint,description,expires_at,mode)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [
        customerId, amountVnd, idempotencyKey, code, merchant,
        `WT${randomBytes(8).toString('hex').toUpperCase()}`,
        new Date(repo.now().getTime() + Math.min(repo.options.ttlSeconds ?? 900, 900) * 1000),
        repo.mode(),
      ],
    )).rows[0]!;
  });
  // A committed claim is required before POST. A crash after the claim is recovered by GET.
  const claimed = await repo.pool.query(
    `UPDATE wallet_topups SET status='PENDING',reconciliation_reason='PAYOS_CREATE_IN_PROGRESS',
       reconcile_after=clock_timestamp()+interval '30 seconds'
     WHERE id=$1 AND status='CREATED' AND expires_at>$2 RETURNING id`,
    [row.id, repo.now()],
  );
  if (claimed.rowCount) {
    try {
      const result = await repo.provider.create({
        orderCode: Number(row.payos_order_code),
        amount: amountVnd,
        description: row.description,
        returnUrl: repo.options.returnUrl ?? 'https://example.invalid/payment-success',
        cancelUrl: repo.options.cancelUrl ?? 'https://example.invalid/payment-cancel',
        expiredAt: Math.floor(new Date(row.expires_at).getTime() / 1000),
      });
      const link = new URL(result.checkoutUrl);
      if (
        result.orderCode !== Number(row.payos_order_code) ||
        result.amount !== amountVnd ||
        !payosDescriptionMatches(result.description, row.description) ||
        !result.paymentLinkId || result.paymentLinkId.length > 128 ||
        !result.qrCode || Buffer.byteLength(result.qrCode, 'utf8') > 2048 ||
        (repo.mode() === 'LIVE' && /TEST_ONLY|MOCK_NOT_A_PAYMENT/i.test(result.qrCode)) ||
        link.protocol !== 'https:' || link.username || link.password
      ) throw new Error('INVALID_LINK_RESPONSE');
      await repo.pool.query(
        `UPDATE wallet_topups SET payos_payment_link_id=$2,checkout_url=$3,qr_payload=$4,reconciliation_reason=NULL
         WHERE id=$1 AND status='PENDING' AND (payos_payment_link_id IS NULL OR payos_payment_link_id=$2)`,
        [row.id, result.paymentLinkId, result.checkoutUrl, result.qrCode],
      );
      repo.log('info', { event: 'topup_pending' }, 'top-up pending');
    } catch (error) {
      const rejected = error instanceof PayosCreateError && error.diagnostics?.outcome === 'rejected' &&
        error.diagnostics.providerCode !== '231' && !error.diagnostics.isOutcomeAmbiguous;
      await repo.pool.query(
        `UPDATE wallet_topups SET status=$2,reconciliation_reason=$3
         WHERE id=$1 AND status='PENDING' AND payos_payment_link_id IS NULL`,
        [row.id, rejected ? 'FAILED' : 'RECONCILIATION_REQUIRED',
          rejected ? 'PAYOS_CREATE_REJECTED' : 'PAYOS_CREATE_UNKNOWN'],
      );
    }
  }
  return walletTopup(repo, customerId, String(row.id));
}

async function markTopupEvent(c: PoolClient, eventId: string, result: string) {
  await c.query('UPDATE payment_event_inbox SET processed_at=now(),result=$2 WHERE id=$1', [
    eventId,
    result,
  ]);
}

export async function processWalletEvent(repo: PaymentRepository, c: PoolClient, e: Row) {
  const topup = (
    await c.query('SELECT * FROM wallet_topups WHERE payos_order_code=$1 FOR UPDATE', [
      e.order_code,
    ])
  ).rows[0];
  if (!topup) return false;
  const paid = e.remote_status === 'PAID';
  const credited = topup.status === 'PAID_CREDITED';
  let reason: string | null = null;
  if (e.mode !== topup.mode || e.currency !== 'VND') reason = 'ASSOCIATION_MISMATCH';
  else if (
    repo.mode() === 'LIVE' &&
    (!topup.merchant_fingerprint || topup.merchant_fingerprint !== repo.provider.merchantFingerprint)
  )
    reason = 'MERCHANT_MISMATCH';
  else if (topup.payos_payment_link_id && topup.payos_payment_link_id !== e.link_id)
    reason = 'LINK_MISMATCH';
  else if (
    (paid && Number(e.amount) !== Number(topup.amount_vnd)) ||
    (e.source === 'RECONCILE' && e.link_amount != null &&
      Number(e.link_amount) !== Number(topup.amount_vnd))
  )
    reason = 'AMOUNT_MISMATCH';
  else if (
    e.remote_status === 'PAID' &&
    repo.mode() === 'LIVE' &&
    !(
      (e.source === 'WEBHOOK' && e.signature_verified) ||
      (e.source === 'RECONCILE' &&
        e.signed_merchant_fingerprint === repo.provider.merchantFingerprint)
    )
  )
    reason = 'VERIFICATION_REQUIRED';
  else if (
    e.remote_description &&
    !payosDescriptionMatches(String(e.remote_description), String(topup.description))
  )
    reason = 'DESCRIPTION_MISMATCH';
  else if (paid && !topup.payos_payment_link_id && !e.remote_description)
    reason = 'PAYMENT_OWNERSHIP_UNPROVEN';
  else if (paid && credited && topup.payos_reference !== e.reference)
    reason = 'ADDITIONAL_PAYMENT';
  else if (paid && !credited && new Date(topup.expires_at) <= repo.now())
    reason = 'LATE_PAYMENT';
  else if (paid && ['FAILED', 'EXPIRED'].includes(topup.status))
    reason = 'CLOSED_TOPUP_PAYMENT';
  else if (paid && topup.status === 'RECONCILIATION_REQUIRED' &&
    topup.reconciliation_reason !== 'PAYOS_CREATE_UNKNOWN')
    reason = 'CONFLICTING_EVIDENCE';
  else if (e.remote_status === 'PAYMENT_REVIEW' || (!paid && Number(e.amount) !== 0))
    reason = 'PROVIDER_REVIEW';
  if (paid && !credited && !reason) {
    await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
      `payos-reference:${e.reference}`,
    ]);
    const claimed = await c.query(
      `SELECT 1 FROM payments WHERE provider='PAYOS' AND provider_transaction_id=$1
       UNION ALL SELECT 1 FROM wallet_topups WHERE payos_reference=$1 AND id<>$2`,
      [e.reference, topup.id],
    );
    if (claimed.rowCount) reason = 'REFERENCE_REUSED';
  }
  if (reason) {
    await c.query(
      "UPDATE wallet_topups SET status=CASE WHEN status='PAID_CREDITED' THEN status ELSE 'RECONCILIATION_REQUIRED' END,reconciliation_reason=$2 WHERE id=$1",
      [topup.id, reason],
    );
    repo.log('warn', { event: 'wallet_reconcile_required', reason }, 'top-up needs reconciliation');
    await markTopupEvent(c, e.id, reason);
    return true;
  }
  if (e.remote_status === 'PAID' && topup.status !== 'PAID_CREDITED') {
    await c.query(
      'INSERT INTO customer_wallets(customer_id) VALUES($1) ON CONFLICT(customer_id) DO NOTHING',
      [topup.customer_id],
    );
    const wallet = (
      await c.query('SELECT * FROM customer_wallets WHERE customer_id=$1 FOR UPDATE', [
        topup.customer_id,
      ])
    ).rows[0];
    const before = Number(wallet.available_balance_vnd);
    const after = before + Number(topup.amount_vnd);
    if (!Number.isSafeInteger(after) || after > MAX_SAFE_VND) {
      await c.query("UPDATE wallet_topups SET status='RECONCILIATION_REQUIRED',reconciliation_reason='BALANCE_LIMIT' WHERE id=$1", [topup.id]);
      await markTopupEvent(c, e.id, 'BALANCE_LIMIT');
      return true;
    }
    const entry = (
      await c.query(
        `INSERT INTO wallet_ledger_entries(customer_id,direction,operation_type,amount_vnd,source_type,source_id,idempotency_key,balance_before_vnd,balance_after_vnd,metadata)
         VALUES($1,'CREDIT','TOPUP_CREDIT',$2,'WALLET_TOPUP',$3,$4,$5,$6,$7) ON CONFLICT(source_type,source_id,operation_type) DO NOTHING RETURNING id`,
        [
          topup.customer_id,
          topup.amount_vnd,
          topup.id,
          `topup-credit:${topup.id}`,
          before,
          after,
          JSON.stringify({ reference: String(e.reference).slice(0, 128) }),
        ],
      )
    ).rows[0];
    if (entry) {
      await c.query(
        'UPDATE customer_wallets SET available_balance_vnd=$2,version=version+1 WHERE customer_id=$1',
        [topup.customer_id, after],
      );
      await c.query(
        "UPDATE wallet_topups SET status='PAID_CREDITED',payos_reference=$2,payos_payment_link_id=COALESCE(payos_payment_link_id,$3),reconciliation_reason=NULL WHERE id=$1",
        [topup.id, e.reference, e.link_id],
      );
      repo.log('info', { event: 'topup_credit_success' }, 'top-up credited');
    }
  }
  if (['EXPIRED', 'CANCELED'].includes(e.remote_status) && topup.status === 'PENDING')
    await c.query("UPDATE wallet_topups SET status='EXPIRED' WHERE id=$1", [topup.id]);
  await markTopupEvent(c, e.id, e.remote_status);
  return true;
}

export async function processWalletTopup(c: PoolClient, repo: PaymentRepository, e: Row) {
  return processWalletEvent(repo, c, e);
}

export async function expireWalletTopups(repo: PaymentRepository) {
  if (repo.channel() !== 'WEBSITE') return 0;
  const result = await repo.pool.query(
    `UPDATE wallet_topups SET status='EXPIRED',reconciliation_reason='LOCAL_EXPIRY'
     WHERE status IN ('CREATED','PENDING') AND expires_at<=now()`,
  );
  return result.rowCount ?? 0;
}

export async function refundWalletOrder(
  repo: PaymentRepository,
  orderId: string,
  actorSubject: string,
  reason: string,
) {
  if (!/^[0-9a-f-]{36}$/i.test(orderId) || reason.trim().length < 3)
    throw new PaymentError('INVALID_REFUND', 400);
  return repo.tx(async (c) => {
    const order = (
      await c.query(
        'SELECT id,customer_id,total_snapshot_vnd,payment_provider,payment_state,purchase_state,fulfillment_state,refund_state FROM orders WHERE id=$1 FOR UPDATE',
        [orderId],
      )
    ).rows[0];
    if (!order || order.payment_provider !== 'WALLET')
      throw new PaymentError('REFUND_NOT_ELIGIBLE', 422);
    const existing = (await c.query('SELECT * FROM wallet_refunds WHERE order_id=$1', [orderId]))
      .rows[0];
    if (existing) return existing;
    if (
      order.payment_state !== 'PAID' ||
      order.refund_state !== 'NONE' ||
      order.purchase_state !== 'PURCHASE_FAILED' ||
      order.fulfillment_state !== 'NOT_READY'
    )
      throw new PaymentError('REFUND_NOT_ELIGIBLE', 422);
    const debit = (
      await c.query(
        `SELECT l.id,l.amount_vnd FROM wallet_ledger_entries l
         JOIN supplier_purchases s ON s.order_id=l.source_id AND s.state='FAILED'
         WHERE l.source_type='ORDER' AND l.source_id=$1 AND l.operation_type='WALLET_PAYMENT'
           AND l.customer_id=$2 AND l.amount_vnd=$3
           AND NOT EXISTS (SELECT 1 FROM purchase_attempts a WHERE a.supplier_purchase_id=s.id
             AND a.evidence_ciphertext IS NOT NULL)
           AND NOT EXISTS (SELECT 1 FROM fulfillments f WHERE f.order_id=l.source_id)`,
        [orderId, order.customer_id, order.total_snapshot_vnd],
      )
    ).rows[0];
    if (!debit) throw new PaymentError('REFUND_NOT_ELIGIBLE', 422);
    // Preserve the existing order state machine. The database trigger requires
    // an explicit pending transition before the terminal refund state.
    await c.query(
      "UPDATE orders SET refund_state='REFUND_PENDING' WHERE id=$1 AND refund_state='NONE'",
      [orderId],
    );
    const wallet = (
      await c.query('SELECT * FROM customer_wallets WHERE customer_id=$1 FOR UPDATE', [
        order.customer_id,
      ])
    ).rows[0];
    const before = Number(wallet.available_balance_vnd);
    const after = before + Number(debit.amount_vnd);
    if (!Number.isSafeInteger(after) || after > MAX_SAFE_VND)
      throw new PaymentError('WALLET_BALANCE_OVERFLOW', 422);
    const refundId = randomUUID();
    const entry = (
      await c.query(
        `INSERT INTO wallet_ledger_entries(customer_id,direction,operation_type,amount_vnd,source_type,source_id,idempotency_key,balance_before_vnd,balance_after_vnd,metadata) VALUES($1,'CREDIT','WALLET_REFUND',$2,'WALLET_REFUND',$3,$4,$5,$6,$7) RETURNING id`,
        [
          order.customer_id,
          debit.amount_vnd,
          refundId,
          `wallet-refund:${orderId}`,
          before,
          after,
          JSON.stringify({ orderId }),
        ],
      )
    ).rows[0];
    await c.query(
      'UPDATE customer_wallets SET available_balance_vnd=$2,version=version+1 WHERE customer_id=$1',
      [order.customer_id, after],
    );
    const refund = (
      await c.query(
        `INSERT INTO wallet_refunds(id,order_id,customer_id,original_debit_id,refund_ledger_id,amount_vnd,reason,actor_subject) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
        [
          refundId,
          orderId,
          order.customer_id,
          debit.id,
          entry.id,
          debit.amount_vnd,
          reason.trim().slice(0, 500),
          actorSubject,
        ],
      )
    ).rows[0];
    await c.query(
      "UPDATE orders SET refund_state='REFUNDED',order_resolution_state='REFUNDED' WHERE id=$1",
      [orderId],
    );
    return refund;
  });
}

export async function debitWalletForOrder(
  c: PoolClient,
  customerId: string,
  orderId: string,
  amountVnd: number,
) {
  await c.query(
    'INSERT INTO customer_wallets(customer_id) VALUES($1) ON CONFLICT(customer_id) DO NOTHING',
    [customerId],
  );
  const wallet = (
    await c.query(
      'SELECT available_balance_vnd FROM customer_wallets WHERE customer_id=$1 FOR UPDATE',
      [customerId],
    )
  ).rows[0];
  const before = Number(wallet?.available_balance_vnd ?? 0);
  if (before < amountVnd) throw new PaymentError('INSUFFICIENT_BALANCE', 422);
  const after = before - amountVnd;
  const entry = (
    await c.query(
      `INSERT INTO wallet_ledger_entries(customer_id,direction,operation_type,amount_vnd,source_type,source_id,idempotency_key,balance_before_vnd,balance_after_vnd)
       VALUES($1,'DEBIT','WALLET_PAYMENT',$2,'ORDER',$3,$4,$5,$6)
       ON CONFLICT(source_type,source_id,operation_type) DO NOTHING RETURNING id`,
      [customerId, amountVnd, orderId, `wallet-payment:${orderId}`, before, after],
    )
  ).rows[0];
  if (entry)
    await c.query(
      'UPDATE customer_wallets SET available_balance_vnd=$2,version=version+1 WHERE customer_id=$1',
      [customerId, after],
    );
}

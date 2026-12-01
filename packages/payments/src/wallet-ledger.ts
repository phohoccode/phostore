import { isUuidOrderRef, isValidWalletRefundOrderRef } from '@sumistore/contracts';
import { randomBytes, randomUUID } from 'node:crypto';
import { PayosCreateError, payosDescriptionMatches } from '@sumistore/payos';
import type { PoolClient } from 'pg';
import type { PaymentRepository } from './payment-repository.js';
import { PaymentError, type Row } from './payment-shared.js';
import { assertWalletCustomer, walletTopup } from './wallet-read.js';

const MAX_SAFE_VND = Number.MAX_SAFE_INTEGER;
const DEFAULT_MIN_TOPUP_VND = 10_000;
const DEFAULT_MAX_TOPUP_VND = 10_000_000;

async function lockCustomerWalletInTx(c: PoolClient, customerId: string): Promise<number> {
  await c.query(
    'INSERT INTO customer_wallets(customer_id) VALUES($1) ON CONFLICT(customer_id) DO NOTHING',
    [customerId],
  );
  const wallet = (
    await c.query('SELECT available_balance_vnd FROM customer_wallets WHERE customer_id=$1 FOR UPDATE', [
      customerId,
    ])
  ).rows[0];
  return Number(wallet?.available_balance_vnd ?? 0);
}

export async function createWalletTopup(
  repo: PaymentRepository,
  customerId: string,
  amountVnd: number,
  idempotencyKey: string,
  admitNewAttempt?: () => Promise<void>,
) {
  if (
    !repo.options.walletTopupEnabled ||
    !repo.enabled ||
    !['LIVE', 'TEST'].includes(repo.mode()) ||
    !repo.ownsWalletPayments()
  )
    throw new PaymentError('WALLET_DISABLED', 503);
  assertWalletCustomer(customerId);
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
    const existing = (
      await c.query('SELECT * FROM wallet_topups WHERE customer_id=$1 AND idempotency_key=$2', [
        customerId,
        idempotencyKey,
      ])
    ).rows[0];
    if (existing) {
      if (Number(existing.amount_vnd) !== amountVnd) throw new PaymentError('CHECKOUT_CONFLICT', 409);
      return existing;
    }
    if (admitNewAttempt) await admitNewAttempt();
    const recent = (
      await c.query(
        "SELECT count(*)::int AS count FROM wallet_topups WHERE customer_id=$1 AND created_at>now()-interval '1 minute'",
        [customerId],
      )
    ).rows[0];
    if (Number(recent.count) >= 5) throw new PaymentError('WALLET_TOPUP_RATE_LIMITED', 429);
    await c.query(
      'INSERT INTO customer_wallets(customer_id) VALUES($1) ON CONFLICT(customer_id) DO NOTHING',
      [customerId],
    );
    const merchant = repo.merchantFingerprint();
    const code = (
      await c.query('SELECT reserve_payos_order_code($1,$2) AS n', [merchant, repo.mode()])
    ).rows[0]!.n;
    return (
      await c.query(
        `INSERT INTO wallet_topups(customer_id,amount_vnd,idempotency_key,payos_order_code,merchant_fingerprint,description,expires_at,mode)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
        [
          customerId,
          amountVnd,
          idempotencyKey,
          code,
          merchant,
          `WT${randomBytes(8).toString('hex').toUpperCase()}`,
          new Date(repo.now().getTime() + Math.min(repo.options.ttlSeconds ?? 900, 900) * 1000),
          repo.mode(),
        ],
      )
    ).rows[0]!;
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
        !result.paymentLinkId ||
        result.paymentLinkId.length > 128 ||
        !result.qrCode ||
        Buffer.byteLength(result.qrCode, 'utf8') > 2048 ||
        (repo.mode() === 'LIVE' && /TEST_ONLY|MOCK_NOT_A_PAYMENT/i.test(result.qrCode)) ||
        link.protocol !== 'https:' ||
        link.username ||
        link.password
      )
        throw new Error('INVALID_LINK_RESPONSE');
      await repo.pool.query(
        `UPDATE wallet_topups SET payos_payment_link_id=$2,checkout_url=$3,qr_payload=$4,reconciliation_reason=NULL
         WHERE id=$1 AND status='PENDING' AND (payos_payment_link_id IS NULL OR payos_payment_link_id=$2)`,
        [row.id, result.paymentLinkId, result.checkoutUrl, result.qrCode],
      );
      repo.log('info', { event: 'topup_pending' }, 'top-up pending');
    } catch (error) {
      const rejected =
        error instanceof PayosCreateError &&
        error.diagnostics?.outcome === 'rejected' &&
        error.diagnostics.providerCode !== '231' &&
        !error.diagnostics.isOutcomeAmbiguous;
      await repo.pool.query(
        `UPDATE wallet_topups SET status=$2,reconciliation_reason=$3
         WHERE id=$1 AND status='PENDING' AND payos_payment_link_id IS NULL`,
        [
          row.id,
          rejected ? 'FAILED' : 'RECONCILIATION_REQUIRED',
          rejected ? 'PAYOS_CREATE_REJECTED' : 'PAYOS_CREATE_UNKNOWN',
        ],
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
    (e.source === 'RECONCILE' &&
      e.link_amount != null &&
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
  else if (
    paid &&
    topup.status === 'RECONCILIATION_REQUIRED' &&
    topup.reconciliation_reason !== 'PAYOS_CREATE_UNKNOWN'
  )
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
    const before = await lockCustomerWalletInTx(c, String(topup.customer_id));
    const after = before + Number(topup.amount_vnd);
    if (!Number.isSafeInteger(after) || after > MAX_SAFE_VND) {
      await c.query(
        "UPDATE wallet_topups SET status='RECONCILIATION_REQUIRED',reconciliation_reason='BALANCE_LIMIT' WHERE id=$1",
        [topup.id],
      );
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
  if (!repo.ownsWalletPayments()) return 0;
  const result = await repo.pool.query(
    `UPDATE wallet_topups SET status='EXPIRED',reconciliation_reason='LOCAL_EXPIRY'
     WHERE status IN ('CREATED','PENDING') AND expires_at<=now()`,
  );
  return result.rowCount ?? 0;
}

export async function refundWalletOrder(
  repo: PaymentRepository,
  orderRef: string,
  actorSubject: string,
  reason: string,
) {
  if (!repo.ownsWalletPayments()) throw new PaymentError('WALLET_DISABLED', 503);
  const cleanRef = orderRef.trim();
  if (!isValidWalletRefundOrderRef(cleanRef) || reason.trim().length < 3)
    throw new PaymentError('INVALID_REFUND', 400);
  return repo.tx(async (c) => {
    const lookupSql = isUuidOrderRef(cleanRef)
      ? 'SELECT id,customer_id,total_snapshot_vnd,payment_provider,payment_state,purchase_state,fulfillment_state,refund_state FROM orders WHERE id=$1 FOR UPDATE'
      : 'SELECT id,customer_id,total_snapshot_vnd,payment_provider,payment_state,purchase_state,fulfillment_state,refund_state FROM orders WHERE lower(public_code)=lower($1) FOR UPDATE';
    const order = (await c.query(lookupSql, [cleanRef])).rows[0];
    if (!order) throw new PaymentError('ORDER_NOT_FOUND', 404);
    if (order.payment_provider !== 'WALLET')
      throw new PaymentError('REFUND_NOT_ELIGIBLE', 422);
    const orderId = String(order.id);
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
    const before = await lockCustomerWalletInTx(c, String(order.customer_id));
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
      `INSERT INTO audit_logs(action,aggregate_type,aggregate_id,actor_subject,metadata)
       VALUES('WALLET_REFUND','order',$1,$2,$3::jsonb)`,
      [orderId, actorSubject, JSON.stringify({ refundId, reason: reason.trim().slice(0, 500) })],
    );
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
  const before = await lockCustomerWalletInTx(c, customerId);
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

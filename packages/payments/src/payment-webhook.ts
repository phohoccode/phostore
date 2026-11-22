import type { PaymentStatus } from '@sumistore/contracts';
import {
  PayosWebhookVerificationError,
  payosDescriptionMatches,
  type PayosFact,
} from '@sumistore/payos';
import type { PaymentRepository } from './payment-repository.js';
import { PaymentError, PaymentWebhookVerificationError, hash, select } from './payment-shared.js';
import { processWalletTopup } from './wallet.js';
export async function webhook(repo: PaymentRepository, body: unknown) {
  let fact: PayosFact;
  try {
    fact = await repo.provider.verify(body);
  } catch (error) {
    if (error instanceof PayosWebhookVerificationError)
      throw new PaymentWebhookVerificationError(error);
    throw new PaymentError('INVALID_WEBHOOK_SIGNATURE', 400);
  }
  await ingestTrusted(repo, fact, 'WEBHOOK', true);
  return { code: '00', desc: 'success' };
}

export async function ingest(
  repo: PaymentRepository,
  fact: PayosFact,
  source: 'WEBHOOK' | 'RECONCILE',
) {
  return ingestTrusted(repo, fact, source, false);
}

export async function ingestTrusted(
  repo: PaymentRepository,
  fact: PayosFact,
  source: 'WEBHOOK' | 'RECONCILE',
  signatureVerified: boolean,
) {
  if (!repo.enabled || repo.provider.mode !== repo.mode())
    throw new PaymentError('PAYMENT_PROCESSING_DISABLED', 503);
  if (
    !Number.isSafeInteger(fact.orderCode) ||
    fact.orderCode <= 0 ||
    !Number.isSafeInteger(fact.amount) ||
    fact.amount < 0 ||
    (fact.linkAmount !== undefined &&
      (!Number.isSafeInteger(fact.linkAmount) || fact.linkAmount < 0)) ||
    fact.eventKey.length > 128 ||
    !fact.reference ||
    fact.reference.length > 128 ||
    !fact.linkId ||
    fact.linkId.length > 128 ||
    fact.currency.length > 10 ||
    (fact.description !== undefined && fact.description.length > 1000) ||
    !['PAID', 'PENDING', 'EXPIRED', 'CANCELED', 'PAYMENT_REVIEW'].includes(fact.status)
  )
    throw new PaymentError('INVALID_PAYMENT_FACT');
  const requiresWalletProof =
    repo.mode() === 'LIVE' && fact.status === 'PAID' && !signatureVerified;
  const ownsWalletPayments = repo.ownsWalletPayments();
  if (!ownsWalletPayments || requiresWalletProof) {
    const topup = await repo.pool.query('SELECT id FROM wallet_topups WHERE payos_order_code=$1', [
      fact.orderCode,
    ]);
    if (topup.rowCount && !ownsWalletPayments)
      throw new PaymentError('WALLET_EVENT_OWNER_REQUIRED', 503);
    if (requiresWalletProof && (
      !topup.rowCount || source !== 'RECONCILE' ||
      fact.signedMerchantFingerprint !== repo.provider.merchantFingerprint
    )) throw new PaymentError('VERIFIED_PAYMENT_WEBHOOK_REQUIRED', 422);
  }
  // The provider event key is the replay identity. Keep it independent of
  // source (WEBHOOK vs RECONCILE) and payload formatting so a replay cannot
  // create a second capture or job.
  const eventKey = hash(fact.eventKey);
  // Keep only our description tokens or a marker for mismatched provider text.
  const description = fact.description == null ? null
    : /^(?:[A-Za-z0-9]{1,32} )?(?:SS|WT)[A-F0-9]{16}$/.test(fact.description)
      ? fact.description : 'UNRECOGNIZED';
  await repo.pool.query(
    `INSERT INTO payment_event_inbox(event_key,source,order_code,link_id,reference,amount,link_amount,currency,remote_status,mode,signature_verified,remote_description,remote_created_at,signed_merchant_fingerprint)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
       ON CONFLICT(event_key) DO UPDATE SET source=CASE WHEN EXCLUDED.signature_verified THEN 'WEBHOOK' ELSE payment_event_inbox.source END,
         signature_verified=payment_event_inbox.signature_verified OR EXCLUDED.signature_verified`,
    [
      eventKey,
      source,
      fact.orderCode,
      fact.linkId,
      fact.reference,
      fact.amount,
      fact.linkAmount ?? null,
      fact.currency,
      fact.status,
      repo.mode(),
      signatureVerified,
      description,
      fact.createdAt && Number.isFinite(Date.parse(fact.createdAt)) ? fact.createdAt : null,
      fact.signedMerchantFingerprint ?? null,
    ],
  );
  // A bounded drain may leave this event behind a backlog or another consumer.
  // Keep claiming short drain passes until this receipt is durably processed;
  // concurrent webhook deliveries may each hold a different inbox row lock.
  // The loop is deliberately bounded so a broken database still fails closed.
  for (let attempt = 0; attempt < 20; attempt++) {
    await repo.drainInbox();
    const processed = await repo.pool.query(
      'SELECT processed_at FROM payment_event_inbox WHERE event_key=$1',
      [eventKey],
    );
    if (processed.rows[0]?.processed_at) return;
    if (attempt < 19) await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new PaymentError('PAYMENT_PROCESSING_PENDING', 503);
}

export async function drain(repo: PaymentRepository, limit = 100) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 1000)
    throw new PaymentError('INVALID_DRAIN_LIMIT');
  let count = 0;
  for (; count < limit; count++) {
    const processed = await repo.tx(async (c) => {
      const e = (
        await c.query(
          `SELECT e.* FROM payment_event_inbox e WHERE e.processed_at IS NULL AND e.mode=$1
             AND ($2::boolean OR NOT EXISTS (SELECT 1 FROM wallet_topups t WHERE t.payos_order_code=e.order_code))
           ORDER BY e.received_at,e.id FOR UPDATE OF e SKIP LOCKED LIMIT 1`,
          [repo.mode(), repo.ownsWalletPayments()],
        )
      ).rows[0];
      if (!e) return false;
      if (repo.ownsWalletPayments() && await processWalletTopup(c, repo, e)) return true;
      const r = (
        await c.query(`${select} WHERE i.order_code=$1 FOR UPDATE OF i,o,p`, [e.order_code])
      ).rows[0];
      if (!r) {
        await repo.audit(
          c,
          null,
          e.event_key,
          'UNKNOWN_ORDER',
          null,
          'PAYMENT_REVIEW',
          e.reference,
        );
        await c.query(
          "UPDATE payment_event_inbox SET processed_at=now(),result='UNKNOWN_ORDER' WHERE id=$1",
          [e.id],
        );
        return true;
      }
      if (r.superseded_by) {
        // The collided remote link was never owned by this checkout. Retain
        // receipts for investigation without touching the active order/payment.
        await repo.audit(
          c,
          r.id,
          e.event_key,
          'SUPERSEDED_ATTEMPT_WEBHOOK',
          r.status,
          r.status,
          e.reference,
        );
        await c.query(
          "UPDATE payment_event_inbox SET processed_at=now(),result='SUPERSEDED_ATTEMPT',intent_id=$2 WHERE id=$1",
          [e.id, r.id],
        );
        return true;
      }
      let reason: string | null = null;
      if (
        e.mode !== r.mode ||
        (r.mode === 'LIVE' &&
          r.merchant_fingerprint &&
          r.merchant_fingerprint !== repo.provider.merchantFingerprint) ||
        (r.mode === 'LIVE' &&
          e.remote_status === 'PAID' &&
          (!e.signature_verified || e.source !== 'WEBHOOK')) ||
        e.currency !== 'VND' ||
        (r.payos_payment_link_id && e.link_id !== r.payos_payment_link_id)
      )
        reason = 'ASSOCIATION_MISMATCH';
      else if (
        r.mode === 'LIVE' &&
        !r.payos_payment_link_id &&
        !(
          e.source === 'WEBHOOK' &&
          e.signature_verified &&
          r.merchant_fingerprint === repo.provider.merchantFingerprint &&
          e.remote_description &&
          payosDescriptionMatches(e.remote_description, String(r.public_code))
        )
      )
        reason = 'PAYMENT_OWNERSHIP_UNPROVEN';
      else if (e.remote_status === 'PAID' && Number(e.amount) !== Number(r.total_snapshot_vnd))
        reason = 'AMOUNT_MISMATCH';
      else if (
        e.source === 'RECONCILE' &&
        e.link_amount != null &&
        Number(e.link_amount) !== Number(r.total_snapshot_vnd)
      )
        reason = 'AMOUNT_MISMATCH';
      else if (
        e.remote_status === 'PAYMENT_REVIEW' ||
        (['CANCELED', 'EXPIRED'].includes(e.remote_status) && Number(e.amount) !== 0)
      )
        reason = 'PROVIDER_REVIEW';
      else if (
        e.remote_status === 'PAID' &&
        r.status !== 'PAID' &&
        (new Date(r.payment_expires_at) <= repo.now() ||
          ['EXPIRED', 'FAILED', 'PAYMENT_REVIEW'].includes(r.status) ||
          (r.status === 'CANCELED' && !r.cancellation_requested_at))
      )
        reason = 'LATE_OR_CLOSED_PAYMENT';
      if (e.remote_status === 'PAID') {
        await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
          `payos-reference:${e.reference}`,
        ]);
        const claimed = (
          await c.query(
            "SELECT id FROM payments WHERE provider='PAYOS' AND provider_transaction_id=$1",
            [e.reference],
          )
        ).rows[0];
        if (claimed && claimed.id !== r.payment_id) reason = 'REFERENCE_REUSED';
        const walletReceipt = await c.query('SELECT 1 FROM wallet_topups WHERE payos_reference=$1', [e.reference]);
        if (walletReceipt.rowCount) reason = 'REFERENCE_REUSED';
        if (r.status === 'PAID' && r.provider_transaction_id !== e.reference)
          reason = 'ADDITIONAL_PAYMENT';
      }
      let next = r.status as PaymentStatus;
      if (reason) {
        if (r.status !== 'PAID') {
          next = 'PAYMENT_REVIEW';
          await c.query("UPDATE payment_intents SET status='PAYMENT_REVIEW' WHERE id=$1", [r.id]);
          await c.query(
            "UPDATE orders SET payment_state='PAYMENT_RECONCILING' WHERE id=$1 AND payment_state IN ('PENDING_PAYMENT','PAYMENT_CANCELING','PAYMENT_CANCELED','PAYMENT_EXPIRED','PAYMENT_MISMATCH')",
            [r.order_id],
          );
          await c.query("UPDATE payments SET status='RECONCILING' WHERE id=$1 AND status<>'PAID'", [
            r.payment_id,
          ]);
        }
        await repo.notice(c, r.id, 'PAYMENT_REVIEW');
        if (r.status === 'PAID')
          await c.query(
            'INSERT INTO payment_receipt_reviews(event_key,intent_id,reason) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',
            [e.event_key, r.id, reason],
          );
      } else if (e.remote_status === 'PAID' && r.status !== 'PAID') {
        next = 'PAID';
        await c.query(
          "UPDATE payments SET status='PAID',provider_transaction_id=$2,provider_event_id=$3,payos_payment_link_id=COALESCE(payos_payment_link_id,$4),received_at=now() WHERE id=$1",
          [r.payment_id, e.reference, e.event_key, e.link_id],
        );
        await c.query(
          "UPDATE payment_intents SET status='PAID',cancellation_state=CASE WHEN cancellation_state<>'NONE' THEN 'REJECTED' ELSE 'NONE' END,cancellation_lease_until=NULL,cancellation_lease_token=NULL WHERE id=$1",
          [r.id],
        );
        await c.query(
          "UPDATE orders SET payment_state='PAID',canceled_at=NULL,cancellation_reason=NULL WHERE id=$1 AND payment_state IN ('PENDING_PAYMENT','PAYMENT_CANCELING','PAYMENT_CANCELED','PAYMENT_RECONCILING')",
          [r.order_id],
        );
        await c.query(
          'INSERT INTO worker_jobs(kind,aggregate_id,dedupe_key,payload) VALUES(\'PURCHASE\',$1,$2,\'{"source":"payment"}\') ON CONFLICT DO NOTHING',
          [r.order_id, `purchase:${r.order_id}`],
        );
        await repo.notice(c, r.id, 'PAID');
      } else if (
        ['CANCELED', 'EXPIRED'].includes(e.remote_status) &&
        ['PENDING', 'CREATE_PENDING', 'CREATE_UNKNOWN'].includes(r.status)
      ) {
        next = e.remote_status as PaymentStatus;
        await c.query(
          "UPDATE payment_intents SET status=$2,cancellation_state=CASE WHEN $2='CANCELED' THEN 'CONFIRMED' WHEN cancellation_state<>'NONE' THEN 'REJECTED' ELSE 'NONE' END,cancellation_lease_until=NULL,cancellation_lease_token=NULL WHERE id=$1",
          [r.id, next],
        );
        await c.query(
          `UPDATE orders SET payment_state=$2,canceled_at=CASE WHEN $2='PAYMENT_CANCELED' THEN now() ELSE NULL END,
            cancellation_reason=CASE WHEN $2='PAYMENT_CANCELED' THEN $3 ELSE NULL END
            WHERE id=$1 AND payment_state IN ('PENDING_PAYMENT','PAYMENT_CANCELING')`,
          [
            r.order_id,
            next === 'CANCELED' ? 'PAYMENT_CANCELED' : 'PAYMENT_EXPIRED',
            r.cancellation_requested_at ? 'CUSTOMER_REQUEST' : 'PROVIDER_CANCELED',
          ],
        );
        await c.query("UPDATE payments SET status=$2 WHERE id=$1 AND status='PENDING'", [
          r.payment_id,
          next === 'CANCELED' ? 'CANCELLED' : 'EXPIRED',
        ]);
        if (!(next === 'CANCELED' && r.cancellation_requested_at)) await repo.notice(c, r.id, next);
      }
      await repo.audit(
        c,
        r.id,
        e.event_key,
        reason ?? `${e.source}_${e.remote_status}`,
        r.status,
        next,
        e.reference,
      );
      await c.query(
        'UPDATE payment_event_inbox SET processed_at=now(),result=$2,intent_id=$3 WHERE id=$1',
        [e.id, reason ?? next, r.id],
      );
      return true;
    });
    if (!processed) break;
  }
  return count;
}

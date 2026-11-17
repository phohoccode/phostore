import type { PaymentView } from '@sumistore/contracts';
import { customerCancellationPolicy } from '@sumistore/contracts';
import { PayosProviderError, type PayosFact } from '@sumistore/payos';
import { randomUUID } from 'node:crypto';
import { reconcileCreate, remoteBindingMatches } from './payment-provider.js';
import type { PaymentRepository } from './payment-repository.js';
import { PaymentError, Row, select } from './payment-shared.js';
import { status } from './payment-status.js';
import { ingest } from './payment-webhook.js';
export async function cancel(
  repo: PaymentRepository,
  token: string,
  user: string,
): Promise<PaymentView> {
  const before = await repo.owned(token, user);
  if (before.superseded_by) return status(repo, token, user);
  await requestCustomerOrderCancellation(repo, user, String(before.public_code));
  return status(repo, token, user);
}

/** Public codes are locators, never authority. Both immutable owner and current
 * customer binding are checked again inside the transaction on every request. */
export async function requestCustomerOrderCancellation(
  repo: PaymentRepository,
  user: string,
  publicCode: string,
): Promise<{
  outcome: 'CANCELED' | 'PAID' | 'EXPIRED' | 'DENIED' | 'RECONCILE';
}> {
  repo.allow(user);
  if (!/^SS[A-Z0-9]{1,32}$/.test(publicCode)) throw new PaymentError('ORDER_NOT_FOUND', 404);
  const intent = await repo.tx(async (c) => {
    const r = (
      await c.query(
        `${select} WHERE o.public_code=$1 AND o.owner_telegram_snapshot=$2
        AND (i.sales_channel='WEBSITE' OR EXISTS(SELECT 1 FROM customers cu WHERE cu.id=o.customer_id AND cu.telegram_user_id=$2))
        AND i.mode=$3 AND i.sales_channel=$4 AND i.superseded_by IS NULL FOR UPDATE OF i,o,p`,
        [publicCode, user, repo.mode(), repo.channel()],
      )
    ).rows[0];
    if (!r) throw new PaymentError('ORDER_NOT_FOUND', 404);
    const policy = customerCancellationPolicy(r, repo.now());
    if (policy === 'ALLOW') {
      await c.query(
        "UPDATE payment_intents SET cancellation_state='PENDING',cancellation_requested_at=now() WHERE id=$1",
        [r.id],
      );
      await c.query("UPDATE orders SET payment_state='PAYMENT_CANCELING' WHERE id=$1", [
        r.order_id,
      ]);
      await repo.audit(
        c,
        r.id,
        `cancel-request:${r.id}`,
        'CUSTOMER_CANCEL_REQUESTED',
        r.status,
        r.status,
      );
    }
    return {
      id: String(r.id),
      token: String(r.callback_token),
      status: String(r.status),
      policy,
      recover: policy === 'ALLOW' || ['PENDING', 'UNKNOWN'].includes(r.cancellation_state),
    };
  });
  if (intent.recover) await recoverCancellation(repo, intent.id);
  else if (
    intent.policy === 'RECONCILE' &&
    repo.mode() === 'LIVE' &&
    ['CREATE_PENDING', 'CREATE_UNKNOWN'].includes(intent.status)
  )
    await reconcileCreate(repo, intent.token, user);
  const r = (await repo.pool.query(`${select} WHERE i.id=$1`, [intent.id])).rows[0]!;
  return {
    outcome:
      r.status === 'PAID'
        ? 'PAID'
        : r.status === 'CANCELED'
          ? 'CANCELED'
          : r.status === 'EXPIRED'
            ? 'EXPIRED'
            : intent.policy === 'DENY' &&
                !intent.recover &&
                r.status !== 'PAYMENT_REVIEW' &&
                r.payment_state !== 'PAYMENT_RECONCILING'
              ? 'DENIED'
              : 'RECONCILE',
  };
}

/** Durable lease shared by Local/VPS. A retry always GETs the same bound link
 * before considering another cancel; never creates a payment or changes codes. */
export async function recoverCancellation(repo: PaymentRepository, id: string): Promise<void> {
  const lease = randomUUID();
  const claim = await repo.tx(async (c) => {
    const r = (
      await c.query(
        `${select} WHERE i.id=$1 AND i.mode=$2 AND i.sales_channel=$3 FOR UPDATE OF i,o,p`,
        [id, repo.mode(), repo.channel()],
      )
    ).rows[0];
    if (
      !r ||
      !['PENDING', 'UNKNOWN'].includes(r.cancellation_state) ||
      r.status !== 'PENDING' ||
      (r.cancellation_lease_until && new Date(r.cancellation_lease_until) > repo.now())
    )
      return null;
    if (r.cancellation_attempts >= 10) {
      await c.query(
        "UPDATE payment_intents SET cancellation_state='REJECTED',create_outcome='UNKNOWN',cancellation_lease_token=NULL,cancellation_lease_until=NULL WHERE id=$1",
        [id],
      );
      await c.query(
        "UPDATE orders SET payment_state='PAYMENT_RECONCILING' WHERE id=$1 AND payment_state='PAYMENT_CANCELING'",
        [r.order_id],
      );
      await repo.audit(c, id, `cancel-review:${id}`, 'CANCEL_REQUIRES_REVIEW', r.status, r.status);
      return null;
    }
    await c.query(
      'UPDATE payment_intents SET cancellation_lease_token=$2,cancellation_lease_until=$3,cancellation_attempts=cancellation_attempts+1 WHERE id=$1',
      [id, lease, new Date(repo.now().getTime() + 90_000)],
    );
    return r;
  });
  if (!claim) return;
  try {
    let fact = await repo.provider.get(Number(claim.order_code));
    if (!cancellationBindingMatches(repo, claim, fact)) throw new Error('CANCEL_BINDING_UNPROVEN');
    if (fact.status === 'PENDING') {
      // Recheck after GET: an independently processed webhook may already own
      // the order. Do not hold a database transaction during network calls.
      const safe = await repo.tx(async (c) => {
        const r = (await c.query(`${select} WHERE i.id=$1 FOR UPDATE OF i,o,p`, [id])).rows[0]!;
        return (
          r.cancellation_lease_token === lease &&
          r.status === 'PENDING' &&
          r.payment_state === 'PAYMENT_CANCELING' &&
          r.purchase_state === 'NOT_QUEUED' &&
          r.fulfillment_state === 'NOT_READY' &&
          r.refund_state === 'NONE' &&
          r.provider_status === 'PENDING' &&
          !r.provider_transaction_id &&
          !r.cancellation_blocked
        );
      });
      if (!safe) throw new Error('CANCEL_STATE_CHANGED');
      fact = await repo.provider.cancel(Number(claim.order_code));
      if (!cancellationBindingMatches(repo, claim, fact))
        throw new Error('CANCEL_BINDING_UNPROVEN');
    }
    if (fact.status === 'PAID' && repo.mode() === 'LIVE') {
      // GET/cancel cannot authenticate settlement. Keep the signed-webhook
      // path eligible and hide payment instructions until it arrives.
      throw new Error('VERIFIED_PAYMENT_WEBHOOK_REQUIRED');
    }
    if (!['CANCELED', 'EXPIRED', 'PAID'].includes(fact.status))
      throw new Error('CANCEL_NOT_CONFIRMED');
    await ingest(repo, fact, 'RECONCILE');
  } catch (error) {
    const diagnostics = error instanceof PayosProviderError ? error.diagnostics : undefined;
    repo.log(
      'warn',
      {
        service: 'payments',
        event: 'payment.cancel.deferred',
        intentId: id,
        ...(diagnostics
          ? {
              failureCategory: diagnostics.failureCategory,
              providerCode: diagnostics.providerCode,
              httpStatus: diagnostics.httpStatus,
            }
          : {}),
        reconciliationNeeded: true,
      },
      'Cancellation not confirmed',
    );
    // If the provider succeeded but storage failed, this durable request
    // survives. Recovery sees CANCELED on its next GET and commits once.
    await repo.pool
      .query(
        "UPDATE payment_intents SET cancellation_state='UNKNOWN',cancellation_lease_token=NULL,cancellation_lease_until=$3 WHERE id=$1 AND cancellation_lease_token=$2 AND status='PENDING'",
        [id, lease, new Date(repo.now().getTime() + 30_000)],
      )
      .catch(() => {});
  }
}

export function cancellationBindingMatches(repo: PaymentRepository, r: Row, fact: PayosFact) {
  return (
    Number(r.order_code) === fact.orderCode &&
    r.payos_payment_link_id === fact.linkId &&
    (fact.status === 'PAID' || fact.amount === 0) &&
    fact.currency === 'VND' &&
    (repo.mode() === 'LIVE'
      ? remoteBindingMatches(repo, r, fact)
      : fact.linkAmount === undefined || fact.linkAmount === Number(r.total_snapshot_vnd))
  );
}

export async function recoverCancellations(repo: PaymentRepository, limit = 10): Promise<number> {
  if (!Number.isInteger(limit) || limit < 1 || limit > 100)
    throw new PaymentError('INVALID_RECOVERY_LIMIT');
  if (!repo.enabled) return 0;
  const rows = (
    await repo.pool.query(
      `SELECT id FROM payment_intents WHERE mode=$1 AND sales_channel=$2
      AND cancellation_state IN ('PENDING','UNKNOWN') AND status='PENDING'
      AND (cancellation_lease_until IS NULL OR cancellation_lease_until<=$3) ORDER BY updated_at,id LIMIT $4`,
      [repo.mode(), repo.channel(), repo.now(), limit],
    )
  ).rows;
  for (const r of rows) await recoverCancellation(repo, String(r.id));
  return rows.length;
}

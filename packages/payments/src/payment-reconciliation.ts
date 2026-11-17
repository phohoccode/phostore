import type { PaymentView } from '@sumistore/contracts';
import { PayosProviderError, type PayosFact } from '@sumistore/payos';
import { performance } from 'node:perf_hooks';
import { recoverCancellation } from './payment-cancellation.js';
import { reconcileCreate, remoteBindingMatches } from './payment-provider.js';
import type { PaymentRepository } from './payment-repository.js';
import { PaymentError, Row, select } from './payment-shared.js';
import { expireDue, status } from './payment-status.js';
import { ingest } from './payment-webhook.js';
export async function claimStatusCheck(repo: PaymentRepository, r: Row) {
  if (repo.mode() !== 'LIVE' || !['CREATE_PENDING', 'CREATE_UNKNOWN', 'PENDING'].includes(r.status))
    return false;
  const result = await repo.pool.query(
    `UPDATE payment_intents SET status_check_after=$3
      WHERE id=$1 AND status IN ('CREATE_PENDING','CREATE_UNKNOWN','PENDING')
      AND created_at<=$2::timestamptz-interval '15 seconds'
      AND (status_check_after IS NULL OR status_check_after<=$2)
      AND (reconcile_lease_until IS NULL OR reconcile_lease_until<=$2)
      AND (reconcile_after IS NULL OR reconcile_after<=$2) RETURNING id`,
    [r.id, repo.now(), new Date(repo.now().getTime() + 30_000)],
  );
  return Boolean(result.rowCount);
}

export async function recoverPending(repo: PaymentRepository, limit = 20) {
  if (!repo.enabled || repo.mode() !== 'LIVE') return 0;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100)
    throw new PaymentError('INVALID_DRAIN_LIMIT');
  const rows = (
    await repo.pool.query(
      `${select} WHERE i.mode=$1 AND i.sales_channel=$2
      AND i.superseded_by IS NULL AND i.status IN ('CREATE_PENDING','CREATE_UNKNOWN','PENDING')
      AND (i.status_check_after IS NULL OR i.status_check_after<=$3)
      ORDER BY i.status_check_after NULLS FIRST,i.created_at LIMIT $4`,
      [repo.mode(), repo.channel(), repo.now(), limit],
    )
  ).rows;
  let count = 0;
  for (const row of rows) {
    if (!(await claimStatusCheck(repo, row))) continue;
    try {
      await check(repo, String(row.callback_token), String(row.owner_telegram_snapshot));
    } catch {
      repo.log(
        'warn',
        { event: 'payment.recovery.deferred', intentId: row.id },
        'payment recovery deferred',
      );
    }
    count++;
  }
  return count;
}

export async function check(
  repo: PaymentRepository,
  token: string,
  user: string,
): Promise<PaymentView> {
  const r = await repo.owned(token, user);
  if (['PENDING', 'UNKNOWN'].includes(r.cancellation_state)) {
    await recoverCancellation(repo, String(r.id));
    return status(repo, token, user);
  }
  if (repo.mode() === 'LIVE' && ['CREATE_PENDING', 'CREATE_UNKNOWN'].includes(r.status))
    return reconcileCreate(repo, token, user);
  if (['PAID', 'PAYMENT_REVIEW', 'FAILED', 'EXPIRED', 'CANCELED'].includes(r.status))
    return status(repo, token, user);
  const startedAt = performance.now();
  repo.emitPayos('payos.reconcile.started', {
    operation: 'lookup_payment_link',
    orderCode: r.order_code,
    durationMs: 0,
  });
  let fact: PayosFact | undefined;
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      fact = await repo.provider.get(Number(r.order_code));
      break;
    } catch (error) {
      lastError = error;
      if (attempt === 1) {
        const diagnostics = error instanceof PayosProviderError ? error.diagnostics : undefined;
        repo.emitPayos('payos.lookup.failed', {
          operation: 'lookup_payment_link',
          orderCode: r.order_code,
          durationMs: performance.now() - startedAt,
          ...(diagnostics ? { diagnostics } : {}),
          outcome: 'failed',
          reconciliationNeeded: true,
        });
        // A provider NOT_FOUND/business response is a lookup result only. It
        // never proves that another order's create request was absent.
        if (diagnostics?.providerCode === '101' && diagnostics.outcome === 'rejected')
          return status(repo, token, user);
        repo.emitPayos('payos.reconcile.deferred', {
          operation: 'lookup_payment_link',
          orderCode: r.order_code,
          durationMs: performance.now() - startedAt,
          ...(diagnostics ? { diagnostics } : {}),
          outcome: 'unknown',
          reconciliationNeeded: true,
        });
        throw new PaymentError('PROVIDER_STATUS_UNAVAILABLE', 503);
      }
      const diagnostics = error instanceof PayosProviderError ? error.diagnostics : undefined;
      if (diagnostics?.outcome === 'rejected') {
        repo.emitPayos('payos.lookup.failed', {
          operation: 'lookup_payment_link',
          orderCode: r.order_code,
          durationMs: performance.now() - startedAt,
          diagnostics,
          outcome: 'rejected',
          reconciliationNeeded: false,
        });
        if (diagnostics.providerCode === '101') return status(repo, token, user);
        throw new PaymentError('PROVIDER_STATUS_REJECTED', 422);
      }
    }
  }
  if (!fact && lastError) throw new PaymentError('PROVIDER_STATUS_UNAVAILABLE', 503);
  if (fact) {
    repo.emitPayos('payos.get.completed', {
      operation: 'lookup_payment_link',
      orderCode: r.order_code,
      durationMs: performance.now() - startedAt,
      outcome: fact.status === 'PAYMENT_REVIEW' ? 'review' : fact.status.toLowerCase(),
      reconciliationNeeded: repo.mode() === 'LIVE' && fact.status === 'PAID',
    });
  }
  if (fact && repo.mode() === 'LIVE') {
    const current = await repo.owned(token, user);
    if (!remoteBindingMatches(repo, current, fact)) {
      await repo.tx(async (c) =>
        repo.manualReview(
          c,
          await repo.owned(token, user, c, true),
          'PAYMENT_ORDER_CODE_COLLISION',
        ),
      );
      repo.emitPayos('payment.reconcile.result', {
        operation: 'lookup_payment_link',
        orderCode: r.order_code,
        intentId: r.id,
        outcome: 'RECONCILE_REQUIRED',
        reconciliationNeeded: true,
      });
      return status(repo, token, user);
    }
    if (fact.status === 'PAID') {
      // Keep PENDING eligible for a later verified webhook, but suppress all
      // payment instructions and replacement checkouts while receipt is pending.
      await repo.tx(async (c) => {
        const current = await repo.owned(token, user, c, true);
        if (current.status !== 'PENDING') return;
        await c.query("UPDATE payment_intents SET create_outcome='UNKNOWN' WHERE id=$1", [
          current.id,
        ]);
        await repo.audit(
          c,
          current.id,
          `await-webhook:${current.id}`,
          'VERIFIED_PAYMENT_WEBHOOK_REQUIRED',
          current.status,
          current.status,
        );
      });
    }
  }
  if (fact && !(repo.mode() === 'LIVE' && fact.status === 'PAID'))
    await ingest(repo, fact, 'RECONCILE');
  if (fact)
    repo.emitPayos('payment.reconcile.result', {
      operation: 'lookup_payment_link',
      orderCode: r.order_code,
      durationMs: performance.now() - startedAt,
      outcome:
        repo.mode() === 'LIVE' && fact.status === 'PAID'
          ? 'RECONCILE_REQUIRED'
          : fact.status.toLowerCase(),
      reconciliationNeeded: repo.mode() === 'LIVE' && fact.status === 'PAID',
    });
  return status(repo, token, user);
}

export async function websiteStatusForCustomer(
  repo: PaymentRepository,
  token: string,
  customerId: string,
): Promise<PaymentView> {
  if (!repo.publicWebsiteCheckoutEnabled)
    throw new PaymentError('WEBSITE_CHECKOUT_UNAVAILABLE', 503);
  customerId = customerId.toLowerCase();
  if (!/^[A-Za-z0-9_-]{24}$/.test(token) || !/^[0-9a-f-]{36}$/i.test(customerId))
    throw new PaymentError('PAYMENT_NOT_FOUND', 404);
  await expireDue(repo);
  const row = (
    await repo.pool.query(
      `${select} WHERE i.callback_token=$1 AND i.sales_channel='WEBSITE' AND o.customer_id=$2::uuid`,
      [token, customerId],
    )
  ).rows[0];
  if (!row) throw new PaymentError('PAYMENT_NOT_FOUND', 404);
  if (await claimStatusCheck(repo, row))
    return check(repo, token, String(row.owner_telegram_snapshot));
  return repo.view(row);
}

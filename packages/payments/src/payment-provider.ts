import type { PaymentView } from '@sumistore/contracts';
import {
  PayosCreateError,
  PayosProviderError,
  payosDescriptionMatches,
  type PayosFact,
} from '@sumistore/payos';
import { randomBytes, randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import type { PoolClient } from 'pg';
import type { PaymentRepository } from './payment-repository.js';
import { PaymentError, Row, select } from './payment-shared.js';
import { checkoutResult } from './payment-state-machine.js';
import { status } from './payment-status.js';
export async function createReserved(
  repo: PaymentRepository,
  r: Row,
  user: string,
): Promise<PaymentView> {
  if (repo.options.supplierFundingPreflight) {
    try {
      await repo.options.supplierFundingPreflight(
        [
          {
            supplierId: String(r.supplier_id || 'sumistore'),
            quantity: Number(r.quantity),
            costVnd: Number(r.cost_price_snapshot_vnd),
          },
        ],
        repo.requestId(),
      );
    } catch (error) {
      if (
        !(error instanceof PaymentError) ||
        !['SUPPLIER_BALANCE_INSUFFICIENT', 'SUPPLIER_BALANCE_UNAVAILABLE'].includes(error.code)
      )
        throw error;
      const current = await repo.tx(async (c) => {
        const owned = await repo.owned(String(r.callback_token), user, c, true);
        if (owned.status === 'PAID') return owned;
        if (['CREATE_PENDING', 'CREATE_UNKNOWN'].includes(owned.status)) {
          await c.query(
            "UPDATE payment_intents SET status='FAILED',create_outcome='REJECTED',reconcile_lease_until=NULL WHERE id=$1",
            [r.id],
          );
          await c.query("UPDATE payments SET status='EXPIRED' WHERE id=$1 AND status='PENDING'", [
            r.payment_id,
          ]);
          await repo.audit(
            c,
            r.id,
            `funding:${r.id}`,
            `FUNDING_${error.code}`,
            owned.status,
            'FAILED',
          );
        }
        return owned;
      });
      if (current.status === 'PAID') return checkoutResult(repo, current, false);
      throw error;
    }
  }
  let linkCreated = false;
  {
    repo.emitPayos('payment.code.reserved', {
      operation: 'reserve_order_code',
      orderCode: r.order_code,
      intentId: r.id,
      orderId: r.order_id,
      outcome: 'LOCAL_INTENT_CREATED',
    });
    const startedAt = performance.now();
    repo.emitPayos('payos.create.requested', {
      operation: 'create_payment_link',
      orderCode: r.order_code,
      intentId: r.id,
      orderId: r.order_id,
      durationMs: 0,
    });
    try {
      const result = await repo.provider.create({
        orderCode: Number(r.order_code),
        amount: Number(r.total_snapshot_vnd),
        description: String(r.public_code),
        returnUrl: repo.options.returnUrl ?? 'https://example.invalid/payment-return',
        cancelUrl: repo.options.cancelUrl ?? 'https://example.invalid/payment-cancel',
        expiredAt: Math.floor(new Date(r.payment_expires_at).getTime() / 1000),
      });
      if (
        result.orderCode !== Number(r.order_code) ||
        result.amount !== Number(r.total_snapshot_vnd) ||
        (repo.mode() === 'LIVE'
          ? !payosDescriptionMatches(result.description, String(r.public_code))
          : result.description !== String(r.public_code)) ||
        (repo.mode() === 'TEST' && !result.qrCode.startsWith('TEST_ONLY|')) ||
        (repo.mode() === 'LIVE' && /TEST_ONLY|MOCK_NOT_A_PAYMENT/i.test(result.qrCode)) ||
        !result.qrCode ||
        Buffer.byteLength(result.qrCode, 'utf8') > 2048 ||
        !result.paymentLinkId ||
        result.paymentLinkId.length > 128
      )
        throw new Error('INVALID_LINK_RESPONSE');
      const linkUrl = new URL(result.checkoutUrl);
      if (
        (repo.mode() === 'TEST' && linkUrl.origin !== 'https://example.invalid') ||
        linkUrl.protocol !== 'https:' ||
        linkUrl.username ||
        linkUrl.password
      )
        throw new Error('INVALID_LINK_URL');
      await repo.tx(async (c) => {
        const current = await repo.owned(String(r.callback_token), user, c, true);
        // A signed webhook can arrive before create returns. Preserve captured state and association.
        if (current.payos_payment_link_id && current.payos_payment_link_id !== result.paymentLinkId)
          throw new Error('LINK_ID_MISMATCH');
        await c.query('UPDATE payments SET payos_payment_link_id=$2 WHERE id=$1', [
          r.payment_id,
          result.paymentLinkId,
        ]);
        await c.query(
          "UPDATE payment_intents SET qr_payload=$2,checkout_url=$3,transfer_description=$4,create_outcome='LINK_CREATED',reconcile_lease_until=NULL,status=CASE WHEN status IN ('CREATE_PENDING','CREATE_UNKNOWN') THEN 'PENDING' ELSE status END WHERE id=$1",
          [r.id, result.qrCode, result.checkoutUrl, result.description],
        );
        await repo.audit(
          c,
          r.id,
          `link:${r.id}`,
          'LINK_CREATED',
          current.status,
          ['CREATE_PENDING', 'CREATE_UNKNOWN'].includes(current.status)
            ? 'PENDING'
            : current.status,
        );
      });
      repo.emitPayos('payos.create.response_received', {
        operation: 'create_payment_link',
        orderCode: r.order_code,
        durationMs: performance.now() - startedAt,
        outcome: 'PAYOS_LINK_CREATED',
        reconciliationNeeded: false,
      });
      linkCreated = true;
    } catch (error) {
      const reason = error instanceof PayosCreateError ? error.stage : 'VALIDATION_OR_STORAGE';
      const diagnostics =
        error instanceof PayosCreateError
          ? error.diagnostics
          : error instanceof PayosProviderError
            ? error.diagnostics
            : {
                failureCategory: 'PROVIDER_SDK_ERROR' as const,
                providerCode: null,
                providerDescSafe: null,
                httpStatus: null,
                networkCauseCode: null,
                phase: 'request' as const,
                outcome: 'unknown' as const,
                reconciliationNeeded: true,
                isOutcomeAmbiguous: true,
                sdkErrorName: null,
              };
      repo.emitPayos('payos.create.failed', {
        operation: 'create_payment_link',
        orderCode: r.order_code,
        durationMs: performance.now() - startedAt,
        ...(diagnostics ? { diagnostics } : {}),
        outcome:
          diagnostics.providerCode === '231'
            ? 'PAYOS_ALREADY_EXISTS'
            : diagnostics.isOutcomeAmbiguous
              ? 'PAYMENT_UNKNOWN'
              : 'FAILED',
        reconciliationNeeded:
          diagnostics.providerCode === '231' || diagnostics.reconciliationNeeded,
      });
      // Ambiguous create result remains durable. Never retry POST on a second click.
      await repo.tx(async (c) => {
        const current = await repo.owned(String(r.callback_token), user, c, true);
        const definitiveRejection =
          diagnostics.providerCode !== '231' &&
          diagnostics.outcome === 'rejected' &&
          !diagnostics.isOutcomeAmbiguous;
        const nextStatus =
          definitiveRejection && ['CREATE_PENDING', 'CREATE_UNKNOWN'].includes(current.status)
            ? 'FAILED'
            : current.status === 'CREATE_PENDING'
              ? 'CREATE_UNKNOWN'
              : current.status;
        if (definitiveRejection && ['CREATE_PENDING', 'CREATE_UNKNOWN'].includes(current.status))
          await c.query(
            "UPDATE payment_intents SET status='FAILED',create_outcome='REJECTED',reconcile_lease_until=NULL WHERE id=$1 AND status IN ('CREATE_PENDING','CREATE_UNKNOWN')",
            [r.id],
          );
        else if (current.status === 'CREATE_PENDING')
          await c.query(
            "UPDATE payment_intents SET status='CREATE_UNKNOWN',create_outcome='UNKNOWN' WHERE id=$1 AND status='CREATE_PENDING'",
            [r.id],
          );
        else if (current.status === 'CREATE_UNKNOWN')
          await repo.audit(
            c,
            r.id,
            `unknown:${r.id}`,
            'CREATE_UNKNOWN',
            'CREATE_UNKNOWN',
            'CREATE_UNKNOWN',
          );
        await repo.audit(
          c,
          r.id,
          `create-failure:${r.id}`,
          `CREATE_FAILURE_${reason}`,
          current.status,
          nextStatus,
        );
        if (!definitiveRejection && current.status !== 'PAID')
          await c.query(
            'UPDATE payment_intents SET create_outcome=$2,reconcile_lease_until=NULL WHERE id=$1',
            [r.id, diagnostics.providerCode === '231' ? 'ALREADY_EXISTS' : 'UNKNOWN'],
          );
      });
      if (
        repo.mode() === 'LIVE' &&
        (diagnostics.providerCode === '231' || diagnostics.isOutcomeAmbiguous)
      ) {
        const reconciled = await reconcileCreate(repo, String(r.callback_token), user);
        return checkoutResult(repo, reconciled, false);
      }
    }
  }
  return checkoutResult(repo, await status(repo, String(r.callback_token), user), linkCreated);
}

export function remoteBindingMatches(repo: PaymentRepository, r: Row, fact: PayosFact) {
  return (
    Number(r.order_code) === fact.orderCode &&
    fact.currency === 'VND' &&
    fact.linkAmount === Number(r.total_snapshot_vnd) &&
    Boolean(r.payos_payment_link_id) &&
    r.payos_payment_link_id === fact.linkId &&
    (!r.merchant_fingerprint || r.merchant_fingerprint === repo.provider.merchantFingerprint)
  );
}

export function collisionCanBeReissued(repo: PaymentRepository, r: Row, fact: PayosFact) {
  const remoteTime = Date.parse(String(fact.createdAt));
  const reservedTime = new Date(r.created_at).getTime();
  const remoteOrder = fact.description?.match(/^(?:[A-Za-z0-9]{1,32} )?(SS[A-F0-9]{16})$/)?.[1];
  return (
    r.status === 'CREATE_UNKNOWN' &&
    !r.superseded_by &&
    r.create_outcome === 'ALREADY_EXISTS' &&
    r.attempt_no < 3 &&
    r.payment_state === 'PENDING_PAYMENT' &&
    r.purchase_state === 'NOT_QUEUED' &&
    r.fulfillment_state === 'NOT_READY' &&
    r.refund_state === 'NONE' &&
    r.cancellation_state === 'NONE' &&
    new Date(r.payment_expires_at) > repo.now() &&
    fact.orderCode === Number(r.order_code) &&
    fact.currency === 'VND' &&
    fact.signedMerchantFingerprint === repo.merchantFingerprint() &&
    r.merchant_fingerprint === fact.signedMerchantFingerprint &&
    ['EXPIRED', 'CANCELED'].includes(fact.status) &&
    fact.amount === 0 &&
    fact.transactionCount === 0 &&
    Number.isFinite(remoteTime) &&
    remoteTime > 0 &&
    remoteTime < reservedTime - 24 * 60 * 60 * 1000 &&
    reservedTime <= repo.now().getTime() + 60_000 &&
    Boolean(remoteOrder) &&
    remoteOrder !== r.public_code &&
    Boolean(fact.linkId) &&
    !r.payos_payment_link_id &&
    !r.qr_payload &&
    !r.checkout_url
  );
}

/** Called under the original intent/order lock. Commit replacement before POST. */
export async function reserveReplacement(
  repo: PaymentRepository,
  c: PoolClient,
  current: Row,
  fact: PayosFact,
): Promise<Row> {
  const id = randomUUID();
  const code = (
    await c.query('SELECT reserve_payos_order_code($1,$2) AS n', [
      repo.merchantFingerprint(),
      repo.mode(),
    ])
  ).rows[0]!.n;
  await c.query(
    "UPDATE payment_intents SET status='FAILED',create_outcome='REJECTED',superseded_by=$2,reconcile_lease_until=NULL WHERE id=$1",
    [current.id, id],
  );
  await c.query("UPDATE payments SET status='EXPIRED' WHERE id=$1 AND status='PENDING'", [
    current.payment_id,
  ]);
  const payment = (
    await c.query(
      "INSERT INTO payments(order_id,provider,payos_order_code,amount_vnd,currency,status) VALUES($1,'PAYOS',$2,$3,'VND','PENDING') RETURNING id",
      [current.order_id, code, current.total_snapshot_vnd],
    )
  ).rows[0]!;
  await c.query(
    `INSERT INTO payment_intents(id,order_id,payment_id,idempotency_key,callback_token,product_token,mode,sales_channel,order_code,merchant_fingerprint,create_outcome,reconcile_lease_until,attempt_no,supersedes_intent_id)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'RESERVED',$11,$12,$13)`,
    [
      id,
      current.order_id,
      payment.id,
      current.idempotency_key,
      randomBytes(18).toString('base64url'),
      current.product_token,
      repo.mode(),
      repo.channel(),
      code,
      repo.merchantFingerprint(),
      new Date(repo.now().getTime() + 60_000),
      current.attempt_no + 1,
      current.id,
    ],
  );
  await repo.audit(
    c,
    current.id,
    `collision:${current.id}`,
    'HISTORICAL_231_COLLISION',
    current.status,
    'FAILED',
    JSON.stringify([fact.linkId, fact.createdAt, fact.description, fact.status]),
  );
  await repo.audit(c, id, `create:${id}`, 'CREATE_RESERVED', null, 'CREATE_PENDING');
  return (await c.query(`${select} WHERE i.id=$1`, [id])).rows[0]!;
}

/** One GET per durable claim, at most three attempts across all processes.
 * A remote orderCode/amount match alone is deliberately insufficient. */
export async function reconcileCreate(
  repo: PaymentRepository,
  token: string,
  user: string,
): Promise<PaymentView> {
  const claim = await repo.tx(async (c) => {
    const r = await repo.owned(token, user, c, true);
    if (['PAID', 'PAYMENT_REVIEW', 'FAILED', 'CANCELED', 'EXPIRED'].includes(r.status)) return null;
    if (r.reconcile_lease_until && new Date(r.reconcile_lease_until) > repo.now()) return null;
    if (r.reconcile_after && new Date(r.reconcile_after) > repo.now()) return null;
    if (r.reconcile_attempts >= 3) {
      await repo.manualReview(c, r, 'NEEDS_MANUAL_RECONCILIATION');
      return null;
    }
    const attempt = Number(r.reconcile_attempts) + 1;
    await c.query(
      "UPDATE payment_intents SET status=CASE WHEN status='CREATE_PENDING' THEN 'CREATE_UNKNOWN' ELSE status END,reconcile_attempts=$2,reconcile_lease_until=$3 WHERE id=$1",
      [r.id, attempt, new Date(repo.now().getTime() + 60_000)],
    );
    return { r, attempt };
  });
  if (!claim) return status(repo, token, user);
  const { r, attempt } = claim;
  const startedAt = performance.now();
  let fact: PayosFact;
  try {
    fact = await repo.provider.get(Number(r.order_code));
    repo.emitPayos('payos.get.completed', {
      operation: 'lookup_payment_link',
      orderCode: r.order_code,
      intentId: r.id,
      orderId: r.order_id,
      durationMs: performance.now() - startedAt,
      outcome: fact.status,
      reconciliationNeeded: true,
    });
  } catch (error) {
    const diagnostics = error instanceof PayosProviderError ? error.diagnostics : undefined;
    repo.emitPayos('payos.get.completed', {
      operation: 'lookup_payment_link',
      orderCode: r.order_code,
      intentId: r.id,
      durationMs: performance.now() - startedAt,
      ...(diagnostics ? { diagnostics } : {}),
      outcome: 'PAYMENT_UNKNOWN',
      reconciliationNeeded: true,
    });
    await repo.tx(async (c) => {
      const current = await repo.owned(token, user, c, true);
      if (current.status === 'PAID' || current.reconcile_attempts !== attempt) return;
      // 101 after 231 can be eventual consistency. 401 is not retryable;
      // timeouts, 429 and malformed responses consume the same bounded budget.
      if (attempt >= 3 || diagnostics?.httpStatus === 401 || diagnostics?.httpStatus === 403)
        await repo.manualReview(c, current, 'NEEDS_MANUAL_RECONCILIATION');
      else
        await c.query(
          'UPDATE payment_intents SET reconcile_lease_until=NULL,reconcile_after=$2 WHERE id=$1',
          [r.id, new Date(repo.now().getTime() + [1000, 5000, 30000][attempt - 1]!)],
        );
      await repo.audit(
        c,
        r.id,
        `recheck:${r.id}:${attempt}`,
        'RECONCILE_DEFERRED',
        current.status,
        attempt >= 3 ? 'PAYMENT_REVIEW' : current.status,
      );
    });
    repo.emitPayos('payment.reconcile.result', {
      operation: 'lookup_payment_link',
      orderCode: r.order_code,
      intentId: r.id,
      outcome: 'RECONCILE_REQUIRED',
      reconciliationNeeded: true,
    });
    return status(repo, token, user);
  }
  let outcome = 'RECONCILE_REQUIRED';
  let replacement: Row | undefined;
  await repo.tx(async (c) => {
    const current = await repo.owned(token, user, c, true);
    if (current.status === 'PAID') {
      outcome = 'VERIFIED_PAYMENT_RECORDED';
      return;
    }
    if (
      current.reconcile_attempts !== attempt ||
      current.superseded_by ||
      current.status !== 'CREATE_UNKNOWN'
    )
      return;
    if (!remoteBindingMatches(repo, current, fact)) {
      if (collisionCanBeReissued(repo, current, fact)) {
        replacement = await reserveReplacement(repo, c, current, fact);
        outcome = 'PAYOS_COLLISION_RECOVERED';
        return;
      }
      await repo.manualReview(
        c,
        current,
        current.create_outcome === 'ALREADY_EXISTS'
          ? 'PAYMENT_ORDER_CODE_COLLISION'
          : 'PAYMENT_OWNERSHIP_UNPROVEN',
      );
      return;
    }
    if (
      fact.status === 'PENDING' &&
      current.qr_payload &&
      current.checkout_url &&
      new Date(current.payment_expires_at) > repo.now() &&
      current.status === 'CREATE_UNKNOWN'
    ) {
      await c.query(
        "UPDATE payment_intents SET status='PENDING',create_outcome='LINK_CREATED',reconcile_lease_until=NULL,reconcile_after=NULL WHERE id=$1",
        [r.id],
      );
      await repo.audit(c, r.id, `recovered:${r.id}`, 'LINK_RECONCILED', current.status, 'PENDING');
      outcome = 'PAYOS_LINK_REUSED';
    } else {
      // GET has no guaranteed checkoutUrl/QR. A paid GET is signed but cannot
      // substitute for the verified webhook required by fulfillment.
      await repo.manualReview(
        c,
        current,
        fact.status === 'PAID'
          ? 'VERIFIED_PAYMENT_WEBHOOK_REQUIRED'
          : fact.status === 'PENDING'
            ? 'PAYMENT_QR_RECOVERY_REQUIRED'
            : 'PROVIDER_REVIEW',
      );
    }
  });
  if (replacement) {
    const view = await createReserved(repo, replacement, user);
    repo.emitPayos('payos.collision.recovered', {
      operation: 'reissue_payment_link',
      intentId: replacement.id,
      orderId: replacement.order_id,
      outcome: view.status === 'PENDING' ? 'PAYOS_COLLISION_RECOVERED' : 'RECONCILIATION_REQUIRED',
      reconciliationNeeded: view.status !== 'PENDING',
    });
    return {
      ...view,
      checkoutOutcome:
        view.status === 'PENDING' ? ('PAYOS_COLLISION_RECOVERED' as const) : 'RECONCILE_REQUIRED',
    };
  }
  repo.emitPayos('payment.reconcile.result', {
    operation: 'lookup_payment_link',
    orderCode: r.order_code,
    intentId: r.id,
    outcome,
    reconciliationNeeded: outcome === 'RECONCILE_REQUIRED',
  });
  return status(repo, token, user);
}

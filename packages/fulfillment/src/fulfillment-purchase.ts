import type { PoolClient } from 'pg';
import { formatDelivery, type DeliveryPart } from './delivery.js';
import type { ClaimedJob } from '@sumistore/database';
import type { Claim, Row } from './fulfillment-types.js';
import type { FulfillmentRepository } from './fulfillment-repository.js';
import { digest, FulfillmentError } from './read.js';
import { randomUUID } from 'node:crypto';
import { CustomerRepository } from '@sumistore/customer';
import { encryptUtf8 } from '@sumistore/security';
import { SupplierError, supplierErrorCode, type PurchaseInput } from '@sumistore/sumistore';

/** Eligibility requires a verified payment receipt, not merely a PAID state. */
async function canStartPurchase(
  repo: FulfillmentRepository,
  c: PoolClient,
  orderId: string,
): Promise<Row> {
  const authJoin =
    repo.options.mode === 'TEST'
      ? `JOIN synthetic_purchase_authorizations a ON a.order_id=o.id AND a.fixture_tag='P05_SYNTHETIC_V1'`
      : '';
  const r = (
    await c.query(
      `SELECT o.*,so.product_type AS supplier_product_type,so.metadata AS supplier_product_metadata,i.product_token,i.status intent_status,i.order_code,i.mode intent_mode,p.id payment_id,p.amount_vnd,p.status provider_status,p.currency,p.provider_transaction_id,p.provider_event_id,p.payos_payment_link_id,c.telegram_user_id FROM orders o LEFT JOIN supplier_offers so ON so.id=o.supplier_offer_id JOIN payment_intents i ON i.order_id=o.id AND i.superseded_by IS NULL JOIN payments p ON p.id=i.payment_id AND p.order_id=o.id JOIN customers c ON c.id=o.customer_id ${authJoin} WHERE o.id=$1 FOR UPDATE OF o,i,p`,
      [orderId],
    )
  ).rows[0];
  if (
    !r ||
    r.payment_mode !== repo.options.mode ||
    (repo.options.mode === 'TEST'
      ? r.sales_channel !== 'TELEGRAM_QR'
      : !['TELEGRAM_QR', 'WEBSITE'].includes(r.sales_channel)) ||
    r.payment_currency !== 'VND' ||
    r.payment_state !== 'PAID' ||
    r.intent_status !== 'PAID' ||
    r.provider_status !== 'PAID' ||
    r.currency !== 'VND' ||
    r.refund_state !== 'NONE' ||
    r.purchase_state !== 'NOT_QUEUED' ||
    (r.sales_channel === 'WEBSITE'
      ? r.owner_telegram_snapshot !== `web:${digest(String(r.customer_id)).slice(0, 48)}`
      : r.owner_telegram_snapshot !== r.telegram_user_id) ||
    (repo.options.mode === 'TEST' &&
      !repo.options.testOwnerIds!.includes(r.owner_telegram_snapshot)) ||
    String(r.amount_vnd) !== String(r.total_snapshot_vnd) ||
    r.quantity < 1 ||
    r.quantity > 100 ||
    r.intent_mode !== repo.options.mode
  )
    throw new FulfillmentError('PURCHASE_INELIGIBLE');
  if (
    (r.sales_channel === 'WEBSITE'
      ? !/^web:[a-f0-9]{48}$/.test(r.owner_telegram_snapshot)
      : !/^[1-9][0-9]{0,15}$/.test(r.owner_telegram_snapshot)) ||
    !/^[A-Za-z0-9_-]{1,200}$/.test(r.supplier_product_snapshot ?? '') ||
    !Number.isSafeInteger(Number(r.cost_price_snapshot_vnd)) ||
    Number(r.cost_price_snapshot_vnd) <= 0 ||
    !Number.isSafeInteger(Number(r.cost_price_snapshot_vnd) * r.quantity)
  )
    throw new FulfillmentError('INVALID_PURCHASE_SNAPSHOT');
  if (
    repo.options.mode === 'LIVE' &&
    !(
      await c.query(
        `SELECT 1 FROM fulfillment_runtime_control WHERE singleton AND ($2::timestamptz>=cutover_at OR EXISTS(SELECT 1 FROM fulfillment_backlog_authorizations WHERE order_id=$1)) AND NOT EXISTS(SELECT 1 FROM synthetic_purchase_authorizations WHERE order_id=$1)`,
        [orderId, r.created_at],
      )
    ).rowCount
  )
    throw new FulfillmentError('BACKLOG_NOT_AUTHORIZED');
  const receipt = (
    await c.query(
      `SELECT e.id FROM payment_event_inbox e JOIN payment_events a ON a.event_key=e.event_key AND a.kind='WEBHOOK_PAID' AND a.reference_hash=$5 WHERE e.event_key=$1 AND e.source='WEBHOOK' AND e.signature_verified=true AND e.remote_status='PAID' AND e.result='PAID' AND e.processed_at IS NOT NULL AND e.order_code=$2 AND e.link_id=$3 AND e.reference=$4 AND e.amount=$6 AND e.currency='VND' AND e.mode=$7`,
      [
        r.provider_event_id,
        r.order_code,
        r.payos_payment_link_id,
        r.provider_transaction_id,
        digest(String(r.provider_transaction_id)),
        r.total_snapshot_vnd,
        repo.options.mode,
      ],
    )
  ).rows[0];
  if (!receipt) throw new FulfillmentError('VERIFIED_PAYMENT_RECEIPT_REQUIRED');
  if (
    (
      await c.query(
        "SELECT 1 FROM payment_notifications n JOIN payment_intents i ON i.id=n.intent_id WHERE i.order_id=$1 AND n.status='PAYMENT_REVIEW' UNION ALL SELECT 1 FROM supplier_purchases WHERE order_id=$1",
        [orderId],
      )
    ).rowCount
  )
    throw new FulfillmentError('PRIOR_OR_UNRESOLVED_PURCHASE');
  const snapshot =
    repo.options.mode === 'TEST'
      ? await new CustomerRepository(c, repo.options.customer).checkoutSnapshot(r.product_token)
      : null;
  if (
    repo.options.mode === 'TEST' &&
    (!snapshot ||
      snapshot.supplierProductId !== r.supplier_product_snapshot ||
      snapshot.title !== r.product_title_snapshot ||
      snapshot.version !== r.product_version_snapshot ||
      String(snapshot.unitPriceVnd) !== String(r.sale_price_snapshot_vnd) ||
      String(snapshot.costVnd) !== String(r.cost_price_snapshot_vnd) ||
      snapshot.costVnd <= 0)
  )
    throw new FulfillmentError('PRODUCT_GUARD_CHANGED');
  repo.providerFor(r.supplier_id);
  const purchasePolicy = repo.purchasePolicyFor(r.supplier_id);
  if (!purchasePolicy.purchaseEnabled)
    throw new FulfillmentError('SUPPLIER_PURCHASE_POLICY_UNDECLARED');
  const supplier = (await c.query('SELECT status FROM suppliers WHERE id=$1', [r.supplier_id]))
    .rows[0];
  if (supplier?.status !== 'ENABLED') throw new FulfillmentError('SUPPLIER_DISABLED');
  if (r.supplier_id === 'vuavia') {
    const gate = (
      await c.query(
        `SELECT 1 FROM vuavia_purchase_control pc
      JOIN supplier_offers f ON f.id=$1 AND f.supplier_id='vuavia' AND f.external_product_id=$2
      WHERE pc.singleton AND pc.enabled AND pc.currency_verified AND f.enabled
        AND f.price_currency='VND' AND COALESCE(f.metadata->>'deliveryType','') IN ('AUTO','MANUAL')`,
        [r.supplier_offer_id, r.supplier_product_snapshot],
      )
    ).rowCount;
    if (
      !gate ||
      (purchasePolicy.requiresApproval &&
        (r.supplier_purchase_snapshot?.approved !== true ||
          r.supplier_purchase_snapshot?.currency !== 'VND'))
    )
      throw new FulfillmentError(
        purchasePolicy.purchaseDisabledReason ?? 'SUPPLIER_PURCHASE_DISABLED',
      );
  }
  if (r.supplier_id === 'canboso') {
    const control = (await c.query('SELECT enabled FROM canboso_purchase_control WHERE singleton'))
      .rows[0];
    const terms = r.supplier_purchase_snapshot;
    if (
      !control?.enabled ||
      terms?.approved !== true ||
      terms?.currency !== 'VND' ||
      (terms?.version !== 2 &&
        (terms?.productType !== 'account' ||
          Object.entries(terms?.purchaseRequirements ?? {}).some(
            ([name, value]) =>
              ['customerEmail', 'customerAccounts', 'slotMonths'].includes(name) && value === true,
          )))
    )
      throw new FulfillmentError('CANBOSO_INPUT_UI_NOT_READY');
    if (terms?.version === 2) {
      if (
        r.supplier_product_snapshot === 'slot_chatgpt_business' ||
        terms.purchaseRequirements?.slotMonths
      )
        throw new FulfillmentError('CANBOSO_VARIANT_PRICE_UNVERIFIED');
      repo.snapshotInputs(r);
    }
    const offer = (
      await c.query(
        "SELECT enabled FROM supplier_offers WHERE id=$1 AND supplier_id='canboso' AND external_product_id=$2",
        [r.supplier_offer_id, r.supplier_product_snapshot],
      )
    ).rows[0];
    if (!offer?.enabled) throw new FulfillmentError('SUPPLIER_OFFER_DISABLED');
  }
  return r;
}

export async function claimPurchase(
  repo: FulfillmentRepository,
  job?: ClaimedJob,
): Promise<Claim | null> {
  await repo.context();
  return repo.tx(async (c) => {
    // A runner already owns this exact lease. Wait for transient row locks;
    // skipping it would let the runner mistake a no-op handler for success.
    // Standalone queue scans still skip jobs owned by other claimants.
    const j = (
      await c.query(
        `SELECT j.* FROM worker_jobs j ${repo.options.mode === 'TEST' ? "JOIN synthetic_purchase_authorizations a ON a.order_id=j.aggregate_id AND a.fixture_tag='P05_SYNTHETIC_V1'" : "JOIN orders eligible ON eligible.id=j.aggregate_id AND eligible.payment_mode='LIVE' AND (eligible.created_at>=(SELECT cutover_at FROM fulfillment_runtime_control WHERE singleton) OR EXISTS(SELECT 1 FROM fulfillment_backlog_authorizations WHERE order_id=eligible.id))"} WHERE j.kind='PURCHASE' AND ${job ? "j.id=$1 AND j.state='RUNNING' AND j.lease_token=$2 AND j.lease_expires_at>now()" : "j.state='QUEUED' AND j.next_run_at<=now()"} ORDER BY j.created_at,j.id FOR UPDATE OF j ${job ? '' : 'SKIP LOCKED'} LIMIT 1`,
        job ? [job.id, job.leaseToken] : [],
      )
    ).rows[0];
    if (!j) return null;
    let o: Row;
    try {
      o = await canStartPurchase(repo, c, j.aggregate_id);
    } catch (e) {
      const reason =
        e instanceof FulfillmentError
          ? e.code
          : e instanceof SupplierError
            ? `SUPPLIER_${e.code.toUpperCase()}`
            : 'ELIGIBILITY_ERROR';
      await c.query(
        "UPDATE worker_jobs SET state='FAILED',last_error_code=$2,locked_by=NULL,lease_token=NULL,lease_expires_at=NULL WHERE id=$1",
        [j.id, reason],
      );
      await repo.review(c, j.aggregate_id, null, reason);
      await repo.audit(c, j.aggregate_id, null, 'ELIGIBILITY_REJECTED', null, null, reason);
      return null;
    }
    const ref = `${repo.options.mode === 'LIVE' ? 'SS' : 'P05'}_${String(o.id).replaceAll('-', '')}`,
      token = job?.leaseToken ?? randomUUID(),
      policy = repo.purchasePolicyFor(o.supplier_id),
      // A durable key is generated once before the first POST. It is never
      // regenerated on an ambiguous outcome and never treated as vendor dedupe.
      idempotencyKey = policy.supportsDurableIdempotencyKey
        ? `cb_${randomUUID().replaceAll('-', '')}`
        : null;
    const requirements =
      o.supplier_id === 'canboso' ? o.supplier_purchase_snapshot?.purchaseRequirements : undefined;
    const input: PurchaseInput = {
      productId: o.supplier_product_snapshot,
      quantity: o.quantity,
      partnerRef: ref,
      unitCostVnd: Number(o.cost_price_snapshot_vnd),
      ...(o.supplier_id === 'canboso' && o.supplier_purchase_snapshot?.productType
        ? { productType: String(o.supplier_purchase_snapshot.productType) }
        : {}),
      ...(requirements && typeof requirements === 'object'
        ? { purchaseRequirements: requirements }
        : {}),
      ...(idempotencyKey ? { idempotencyKey } : {}),
      ...(o.supplier_id === 'canboso' ? repo.snapshotInputs(o) : {}),
    };
    const requestFingerprint =
      o.supplier_id === 'canboso'
        ? repo.inputFingerprint(input, o.supplier_purchase_snapshot)
        : digest(
            JSON.stringify({
              supplierId: o.supplier_id,
              productId: o.supplier_product_snapshot,
              quantity: o.quantity,
              partnerRef: ref,
              unitCostVnd: Number(o.cost_price_snapshot_vnd),
            }),
          );
    const p = (
      await c.query(
        `INSERT INTO supplier_purchases(order_id,supplier_product_id,partner_ref,state,quantity,mode,product_title_snapshot,unit_price_snapshot_vnd,total_estimate_vnd,customer_owner_snapshot,attempt_count,lease_generation,lease_token,lease_expires_at,started_at,supplier_id,operation_key,idempotency_key,request_fingerprint) VALUES($1,$2,$3,'QUEUED',$4,$5,$6,$7,$8,$9,1,1,$10,now()+make_interval(secs=>$11),now(),$12,$13,$14,$15) RETURNING id`,
        [
          o.id,
          o.supplier_product_snapshot,
          ref,
          o.quantity,
          repo.options.mode,
          o.product_title_snapshot,
          o.cost_price_snapshot_vnd,
          Number(o.cost_price_snapshot_vnd) * o.quantity,
          o.owner_telegram_snapshot,
          token,
          repo.options.leaseSeconds ?? 60,
          o.supplier_id,
          `purchase:${o.id}`,
          idempotencyKey,
          requestFingerprint,
        ],
      )
    ).rows[0]!;
    if (policy.supportsDurableIdempotencyKey) {
      const sealed = encryptUtf8(
        JSON.stringify({
          productId: input.productId,
          quantity: input.quantity,
          ...(input.productType ? { productType: input.productType } : {}),
          ...(input.customerEmail ? { customerEmail: input.customerEmail } : {}),
          ...(input.customerAccounts ? { customerAccounts: input.customerAccounts } : {}),
          ...(input.slotMonths ? { slotMonths: input.slotMonths } : {}),
        }),
        repo.options.keyring[repo.options.currentKeyVersion]!,
        repo.options.currentKeyVersion,
        `${o.id}:${o.owner_telegram_snapshot}`,
      );
      await c.query(
        'UPDATE supplier_purchases SET input_ciphertext=$2,input_nonce=$3,input_auth_tag=$4,input_key_version=$5 WHERE id=$1',
        [
          p.id,
          Buffer.from(sealed.ciphertext, 'base64'),
          Buffer.from(sealed.nonce, 'base64'),
          Buffer.from(sealed.authTag, 'base64'),
          sealed.keyVersion,
        ],
      );
    }
    await c.query("UPDATE orders SET purchase_state='QUEUED' WHERE id=$1", [o.id]);
    await c.query("UPDATE orders SET purchase_state='PURCHASING' WHERE id=$1", [o.id]);
    await c.query("UPDATE supplier_purchases SET state='PURCHASING' WHERE id=$1", [p.id]);
    const attempt = (
      await c.query(
        "INSERT INTO purchase_attempts(supplier_purchase_id,attempt_no,outcome,request_fingerprint) VALUES($1,1,'STARTED',$2) RETURNING id",
        [p.id, requestFingerprint],
      )
    ).rows[0]!;
    if (!job)
      await c.query(
        "UPDATE worker_jobs SET state='RUNNING',locked_by=$4,lease_token=$2,lease_expires_at=now()+make_interval(secs=>$3),attempts=attempts+1,payload=jsonb_build_object('phase',$5::text) WHERE id=$1",
        [j.id, token, repo.options.leaseSeconds ?? 60, 'P05_TEST_WORKER', repo.phase],
      );
    else
      await c.query(
        "UPDATE worker_jobs SET payload=jsonb_build_object('phase',$2::text) WHERE id=$1",
        [j.id, repo.phase],
      );
    await repo.audit(c, o.id, p.id, 'PURCHASE_STARTED', 'QUEUED', 'PURCHASING');
    return {
      supplierId: o.supplier_id,
      jobId: j.id,
      token,
      orderId: o.id,
      purchaseId: p.id,
      attemptId: attempt.id,
      input,
      ownerId: o.owner_telegram_snapshot,
      publicCode: o.public_code,
      title: o.product_title_snapshot,
      channel: repo.deliveryChannel(o.sales_channel),
    };
  });
}

export async function processPurchase(repo: FulfillmentRepository, claim: Claim) {
  await repo.context();
  const policy = repo.purchasePolicyFor(claim.supplierId);
  if (!policy.purchaseEnabled) throw new FulfillmentError('SUPPLIER_PURCHASE_POLICY_UNDECLARED');
  const provider = repo.providerFor(claim.supplierId);
  // Check lease before the external boundary; durable STARTED means any crash is ambiguous.
  await repo.tx(async (c) => {
    await repo.locked(c, claim);
    // Resolve the provider before opening the external boundary and keep the
    // declared policy alongside the claim for all subsequent outcome handling.
    const supplier = (await c.query('SELECT status FROM suppliers WHERE id=$1', [claim.supplierId]))
      .rows[0];
    if (supplier?.status !== 'ENABLED') throw new FulfillmentError('SUPPLIER_DISABLED');
    if (
      (
        await c.query(
          "UPDATE purchase_attempts SET dispatch_started_at=now() WHERE id=$1 AND outcome='STARTED' AND dispatch_started_at IS NULL",
          [claim.attemptId],
        )
      ).rowCount !== 1
    )
      throw new FulfillmentError('PURCHASE_ALREADY_DISPATCHED');
  });
  let response;
  try {
    response = await provider.purchase(claim.input);
  } catch {
    response = { kind: 'AMBIGUOUS' as const, httpStatus: null, reason: 'TRANSPORT_UNKNOWN' };
  }
  // A supplier payment/pending order is never a customer delivery confirmation.
  let result =
    response.kind === 'PENDING'
      ? { ...response, kind: 'AMBIGUOUS' as const, reason: 'SUPPLIER_PENDING' }
      : response;
  console.info(
    JSON.stringify({
      service: 'fulfillment',
      event: 'supplier.purchase.result',
      supplier_id: claim.supplierId,
      order_id: claim.orderId,
      purchase_intent_id: claim.purchaseId,
      correlation_id: claim.attemptId,
      outcome: response.kind,
    }),
  );
  // Persist evidence before presentation/dedupe can fail. This is not PURCHASED.
  // A database outage at this point remains uncertain and is never re-POSTed.
  if (repo.options.mode === 'LIVE') {
    const evidence = result.kind === 'CONFIRMED' ? result : result.evidence;
    if (evidence !== undefined)
      await repo.tx(async (c) => {
        await repo.locked(c, claim);
        const sealed = encryptUtf8(
          JSON.stringify(evidence),
          repo.options.keyring[repo.options.currentKeyVersion]!,
          repo.options.currentKeyVersion,
          `${claim.orderId}:${claim.ownerId}`,
        );
        await c.query(
          `UPDATE purchase_attempts SET evidence_ciphertext=$2,evidence_nonce=$3,evidence_auth_tag=$4,evidence_key_version=$5,
              http_status=$6,response_metadata=response_metadata || jsonb_build_object('evidenceFormat',$7::text) WHERE id=$1`,
          [
            claim.attemptId,
            Buffer.from(sealed.ciphertext, 'base64'),
            Buffer.from(sealed.nonce, 'base64'),
            Buffer.from(sealed.authTag, 'base64'),
            sealed.keyVersion,
            result.httpStatus,
            result.kind === 'CONFIRMED' ? 'CANONICAL_V1' : 'PROVIDER_RESPONSE',
          ],
        );
        if (
          policy.requiresReconciliation &&
          provider.lookupOrder &&
          'supplierOrderCode' in response &&
          response.supplierOrderCode
        )
          await c.query(
            `UPDATE supplier_purchases SET supplier_order_code=$2,
            supplier_poll_enabled=$3,supplier_next_poll_at=CASE WHEN $3 THEN clock_timestamp()+interval '30 seconds' ELSE NULL END
            WHERE id=$1`,
            [claim.purchaseId, response.supplierOrderCode, response.kind === 'PENDING'],
          );
      });
  }
  // No SQL transaction is open during purchase(). A failed commit is recovered as ambiguous.
  if (repo.options.mode === 'LIVE' && result.kind === 'CONFIRMED') {
    const order = (await repo.pool.query('SELECT * FROM orders WHERE id=$1', [claim.orderId]))
      .rows[0]!;
    try {
      repo.liveParts(order, result.items, false);
    } catch {
      result = {
        kind: 'AMBIGUOUS',
        httpStatus: result.httpStatus,
        reason: 'DELIVERY_PACKAGING_INVALID',
      };
    }
  }
  const outcome = result;
  await repo.tx(async (c) => {
    const result = outcome;
    await repo.locked(c, claim);
    const s = (
      await c.query('SELECT * FROM supplier_purchases WHERE id=$1 AND lease_token=$2 FOR UPDATE', [
        claim.purchaseId,
        claim.token,
      ])
    ).rows[0];
    if (!s || s.state !== 'PURCHASING') throw new FulfillmentError('STALE_LEASE');
    const confirmed = result.kind === 'CONFIRMED';
    const next = confirmed
      ? 'PURCHASED'
      : result.kind === 'DEFINITIVE_FAILURE'
        ? 'FAILED'
        : 'RECONCILING';
    const reason = confirmed ? null : result.reason;
    if (confirmed) {
      const o = (await c.query('SELECT * FROM orders WHERE id=$1 FOR UPDATE', [claim.orderId]))
        .rows[0]!;
      if (o.payment_state !== 'PAID' || o.refund_state !== 'NONE')
        throw new FulfillmentError('PAYMENT_CHANGED_AFTER_PURCHASE');
      // Validate the final presentation before persisting or dispatching a secret.
      if (repo.options.mode === 'LIVE') {
        // Keyed fingerprints, not plaintext or dictionary-attackable hashes.
        for (const fingerprint of repo.entitlementFingerprints(result.items)) {
          const inserted = await c.query(
            'INSERT INTO fulfillment_entitlement_claims(fingerprint,order_id) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING order_id',
            [fingerprint, claim.orderId],
          );
          if (!inserted.rowCount) throw new FulfillmentError('DUPLICATE_ENTITLEMENT');
        }
      }
      const parts: DeliveryPart[] =
        repo.options.mode === 'LIVE'
          ? repo.liveParts(o, result.items, false)
          : [{ text: formatDelivery(claim.publicCode, claim.title, result.items) }];
      const sealed = encryptUtf8(
        JSON.stringify(result.items),
        repo.options.keyring[repo.options.currentKeyVersion]!,
        repo.options.currentKeyVersion,
        `${claim.orderId}:${claim.ownerId}`,
      );
      const fulfillment = (
        await c.query(
          'INSERT INTO fulfillments(order_id,ciphertext,nonce,auth_tag,key_version,owner_telegram_snapshot,supplier_order_code_private) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id',
          [
            claim.orderId,
            Buffer.from(sealed.ciphertext, 'base64'),
            Buffer.from(sealed.nonce, 'base64'),
            Buffer.from(sealed.authTag, 'base64'),
            sealed.keyVersion,
            claim.ownerId,
            result.supplierOrderCode,
          ],
        )
      ).rows[0]!;
      if (repo.options.mode === 'LIVE') {
        for (let index = 0; index < parts.length; index++)
          await c.query(
            'INSERT INTO fulfillment_delivery_parts(fulfillment_id,part_no,part_kind) VALUES($1,$2,$3)',
            [fulfillment.id, index + 1, parts[index]!.kind ?? 'LEGACY'],
          );
      }
      await c.query(
        "INSERT INTO worker_jobs(kind,aggregate_id,dedupe_key,payload) VALUES('DELIVERY',$1,$2,jsonb_build_object('phase',$3::text)) ON CONFLICT DO NOTHING",
        [claim.orderId, `delivery:${claim.orderId}`, repo.phase],
      );
    }
    await c.query(
      'UPDATE supplier_purchases SET state=$2,supplier_order_code=$3,last_error_code=$4,finished_at=now(),lease_token=NULL,lease_expires_at=NULL WHERE id=$1',
      [
        claim.purchaseId,
        next,
        'supplierOrderCode' in response ? (response.supplierOrderCode ?? null) : null,
        reason,
      ],
    );
    await c.query('UPDATE orders SET purchase_state=$2 WHERE id=$1', [
      claim.orderId,
      next === 'FAILED' ? 'PURCHASE_FAILED' : next,
    ]);
    if (
      policy.requiresReconciliation &&
      provider.lookupOrder &&
      response.kind === 'PENDING' &&
      response.supplierOrderCode
    )
      await c.query(
        `UPDATE supplier_purchases SET supplier_poll_enabled=true,
        supplier_next_poll_at=clock_timestamp()+interval '30 seconds' WHERE id=$1`,
        [claim.purchaseId],
      );
    await c.query(
      'UPDATE purchase_attempts SET outcome=$2,normalized_outcome=$3,http_status=$4,supplier_order_code=$5,finished_at=now(),response_metadata=response_metadata || $6::jsonb WHERE id=$1',
      [
        claim.attemptId,
        confirmed ? 'COMPLETED' : next === 'FAILED' ? 'FAILED' : 'UNKNOWN',
        response.kind === 'PENDING' ? 'PENDING' : result.kind,
        result.httpStatus,
        confirmed ? result.supplierOrderCode : null,
        JSON.stringify({
          kind: response.kind,
          reason,
          ...(!confirmed ? { errorCode: supplierErrorCode(result.httpStatus ?? 0, reason!) } : {}),
          ...(response.kind === 'PENDING' ? { supplierPayment: response.supplierPayment } : {}),
        }),
      ],
    );
    if (!confirmed) await repo.review(c, claim.orderId, claim.purchaseId, reason!);
    await repo.audit(
      c,
      claim.orderId,
      claim.purchaseId,
      'PURCHASE_RESULT',
      'PURCHASING',
      next,
      reason,
      confirmed ? result.supplierOrderCode : undefined,
    );
    await repo.finishJob(
      c,
      claim,
      next === 'RECONCILING' ? 'RECONCILING' : next === 'FAILED' ? 'FAILED' : 'SUCCEEDED',
      reason,
    );
  });
}

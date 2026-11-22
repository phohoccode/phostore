import type { FulfillmentRepository } from './fulfillment-repository.js';
import { digest, FulfillmentError } from './read.js';
import { encryptUtf8, decryptUtf8 } from '@sumistore/security';
import { normalizeCanonicalPurchase, type PurchaseInput } from '@sumistore/sumistore';
import { walletPaymentEvidenceSql } from './wallet-payment-evidence.js';

function recoveryOwnerMatches(row: Record<string, unknown>) {
  return row.sales_channel === 'WEBSITE'
    ? row.owner_telegram_snapshot === `web:${digest(String(row.customer_id)).slice(0, 48)}`
    : row.owner_telegram_snapshot === row.telegram_user_id;
}

/** Read-only supplier lookup; escrow evidence before recovering without a new purchase POST. */
export async function reconcilePurchaseHistory(
  repo: FulfillmentRepository,
  orderId: string,
  actor: string,
  dryRun = true,
) {
  await repo.context();
  if (
    repo.options.mode !== 'LIVE' ||
    !/^[a-f0-9-]{36}$/i.test(orderId) ||
    !actor ||
    actor.length > 200
  )
    throw new FulfillmentError('HISTORY_RECOVERY_INVALID');
  const row = (
    await repo.pool.query(
      `SELECT j.id AS job_id,j.payload,s.id AS purchase_id,s.order_id,s.supplier_id,s.supplier_product_id,s.partner_ref,s.quantity,s.unit_price_snapshot_vnd,s.customer_owner_snapshot,s.state AS purchase_state,a.id AS attempt_id,a.dispatch_started_at,o.public_code,o.product_title_snapshot,o.owner_telegram_snapshot,o.sales_channel,o.customer_id,s.supplier_order_code,o.payment_state,o.refund_state,c.telegram_user_id
         FROM worker_jobs j
         JOIN supplier_purchases s ON s.order_id=j.aggregate_id
         JOIN purchase_attempts a ON a.supplier_purchase_id=s.id AND a.outcome='UNKNOWN'
         JOIN orders o ON o.id=s.order_id
         JOIN customers c ON c.id=o.customer_id
         WHERE j.kind='PURCHASE' AND j.state='RECONCILING' AND j.payload->>'phase'=$1
           AND s.state='RECONCILING' AND s.mode='LIVE' AND o.payment_mode='LIVE'
           AND o.id=$2 AND j.attempts=1 AND s.attempt_count=1 AND a.attempt_no=1
           AND a.dispatch_started_at IS NOT NULL
           AND NOT EXISTS(SELECT 1 FROM purchase_attempts other WHERE other.supplier_purchase_id=s.id AND other.id<>a.id)
           AND NOT EXISTS(SELECT 1 FROM fulfillments f WHERE f.order_id=o.id)
           AND NOT EXISTS(SELECT 1 FROM worker_jobs d WHERE d.aggregate_id=o.id AND d.kind='DELIVERY')
           AND NOT EXISTS(SELECT 1 FROM synthetic_purchase_authorizations x WHERE x.order_id=o.id)
           AND o.purchase_state='RECONCILING' AND o.fulfillment_state='NOT_READY'
           AND o.payment_currency='VND' AND o.owner_telegram_snapshot=s.customer_owner_snapshot
           AND s.supplier_id=o.supplier_id AND s.supplier_product_id=o.supplier_product_snapshot
           AND s.quantity=o.quantity AND s.unit_price_snapshot_vnd=o.cost_price_snapshot_vnd
           AND s.product_title_snapshot=o.product_title_snapshot
           AND EXISTS(
             SELECT 1 FROM payment_intents i JOIN payments p ON p.id=i.payment_id AND p.order_id=i.order_id
             LEFT JOIN payment_event_inbox e ON e.event_key=p.provider_event_id
             LEFT JOIN payment_events audit ON audit.intent_id=i.id AND audit.event_key=e.event_key AND audit.kind='WEBHOOK_PAID'
               AND audit.reference_hash=encode(sha256(convert_to(p.provider_transaction_id,'UTF8')),'hex')
             WHERE i.order_id=o.id AND i.mode='LIVE' AND i.status='PAID' AND p.status='PAID'
               AND p.currency='VND' AND p.amount_vnd=o.total_snapshot_vnd
               AND ((${walletPaymentEvidenceSql}) OR (audit.id IS NOT NULL
               AND e.source='WEBHOOK' AND e.signature_verified AND e.remote_status='PAID'
               AND e.result='PAID' AND e.processed_at IS NOT NULL AND e.mode='LIVE'
               AND e.currency='VND' AND e.amount=o.total_snapshot_vnd AND e.order_code=i.order_code
               AND e.link_id=p.payos_payment_link_id AND e.reference=p.provider_transaction_id))
           )
         LIMIT 1`,
      [repo.phase, orderId],
    )
  ).rows[0];
  if (!row) throw new FulfillmentError('HISTORY_RECOVERY_UNAVAILABLE');
  if (
    row.payment_state !== 'PAID' ||
    row.refund_state !== 'NONE' ||
    row.owner_telegram_snapshot !== row.customer_owner_snapshot ||
    !recoveryOwnerMatches(row)
  )
    throw new FulfillmentError('HISTORY_RECOVERY_INELIGIBLE');
  const input: PurchaseInput = {
    productId: row.supplier_product_id,
    quantity: Number(row.quantity),
    partnerRef: row.partner_ref,
    unitCostVnd: Number(row.unit_price_snapshot_vnd),
  };
  const historical = await repo.providerFor(row.supplier_id).findHistoricalPurchase(input);
  if (historical.kind === 'NOT_SUPPORTED')
    throw new FulfillmentError('HISTORY_LOOKUP_UNSUPPORTED', 409);
  if (historical.kind === 'NOT_FOUND') throw new FulfillmentError('HISTORY_NOT_FOUND', 409);
  if (historical.kind !== 'CONFIRMED') throw new FulfillmentError('HISTORY_NOT_CONFIRMED', 409);
  const parts = repo.liveParts(row, historical.items, false);
  const summary = {
    ready: true,
    publicCode: row.public_code as string,
    quantity: historical.items.length,
    parts: parts.length,
    attachments: parts.filter((p) => p.document).length,
    supplierPosts: 0,
    reconciled: false,
    source: 'SUPPLIER_HISTORY' as const,
  };
  if (dryRun) return summary;
  await repo.tx(async (c) => {
    const locked = (
      await c.query(
        `SELECT s.id purchase_id,a.id attempt_id,o.owner_telegram_snapshot
           FROM supplier_purchases s JOIN purchase_attempts a ON a.supplier_purchase_id=s.id AND a.outcome='UNKNOWN'
           JOIN orders o ON o.id=s.order_id
           WHERE s.order_id=$1 AND s.state='RECONCILING' AND o.purchase_state='RECONCILING'
           FOR UPDATE OF s,a,o`,
        [orderId],
      )
    ).rows[0];
    if (!locked || locked.owner_telegram_snapshot !== row.owner_telegram_snapshot)
      throw new FulfillmentError('HISTORY_RECOVERY_UNAVAILABLE');
    const sealed = encryptUtf8(
      JSON.stringify({
        kind: 'CONFIRMED',
        httpStatus: historical.httpStatus,
        supplierOrderCode: historical.supplierOrderCode,
        items: historical.items,
      }),
      repo.options.keyring[repo.options.currentKeyVersion]!,
      repo.options.currentKeyVersion,
      `${orderId}:${row.owner_telegram_snapshot}`,
    );
    await c.query(
      `UPDATE purchase_attempts SET evidence_ciphertext=$2,evidence_nonce=$3,evidence_auth_tag=$4,evidence_key_version=$5,http_status=$6,response_metadata=jsonb_build_object('evidenceFormat','CANONICAL_V1','source','SUPPLIER_HISTORY') WHERE id=$1 AND evidence_ciphertext IS NULL`,
      [
        locked.attempt_id,
        Buffer.from(sealed.ciphertext, 'base64'),
        Buffer.from(sealed.nonce, 'base64'),
        Buffer.from(sealed.authTag, 'base64'),
        sealed.keyVersion,
        historical.httpStatus,
      ],
    );
  });
  const recovered = await reconcilePurchaseEvidence(repo, orderId, actor, false);
  return { ...recovered, source: 'SUPPLIER_HISTORY' as const };
}

/** Reconcile encrypted evidence under the original identity and duplicate-entitlement fences. */
export async function reconcilePurchaseEvidence(
  repo: FulfillmentRepository,
  orderId: string,
  actor: string,
  dryRun = true,
) {
  await repo.context();
  if (
    repo.options.mode !== 'LIVE' ||
    !/^[a-f0-9-]{36}$/i.test(orderId) ||
    !actor ||
    actor.length > 200
  )
    throw new FulfillmentError('EVIDENCE_RECOVERY_INVALID');
  return repo.tx(async (c) => {
    const rows = (
      await c.query(
        `SELECT j.id AS job_id,j.payload,s.id AS purchase_id,s.order_id,s.supplier_id,s.supplier_product_id,s.partner_ref,s.quantity,s.unit_price_snapshot_vnd,s.customer_owner_snapshot,s.state AS purchase_state,s.mode,a.id AS attempt_id,a.http_status,a.response_metadata,a.evidence_ciphertext,a.evidence_nonce,a.evidence_auth_tag,a.evidence_key_version,o.public_code,o.product_title_snapshot,o.owner_telegram_snapshot,o.sales_channel,o.customer_id,s.supplier_order_code,o.payment_state,o.refund_state,c.telegram_user_id
           FROM worker_jobs j
           JOIN supplier_purchases s ON s.order_id=j.aggregate_id
           JOIN purchase_attempts a ON a.supplier_purchase_id=s.id AND a.outcome='UNKNOWN'
           JOIN orders o ON o.id=s.order_id
           JOIN customers c ON c.id=o.customer_id
           WHERE j.kind='PURCHASE' AND j.state='RECONCILING' AND j.payload->>'phase'=$1
             AND s.state='RECONCILING' AND s.mode='LIVE' AND o.payment_mode='LIVE' AND a.evidence_ciphertext IS NOT NULL
             AND o.id=$2 AND j.attempts=1 AND s.attempt_count=1 AND a.attempt_no=1
             AND a.dispatch_started_at IS NOT NULL
             AND NOT EXISTS(SELECT 1 FROM purchase_attempts other WHERE other.supplier_purchase_id=s.id AND other.id<>a.id)
             AND NOT EXISTS(SELECT 1 FROM fulfillments f WHERE f.order_id=o.id)
             AND NOT EXISTS(SELECT 1 FROM worker_jobs d WHERE d.aggregate_id=o.id AND d.kind='DELIVERY')
             AND NOT EXISTS(SELECT 1 FROM synthetic_purchase_authorizations x WHERE x.order_id=o.id)
             AND o.purchase_state='RECONCILING'
             AND o.fulfillment_state='NOT_READY' AND o.payment_currency='VND'
             AND s.supplier_id=o.supplier_id AND s.supplier_product_id=o.supplier_product_snapshot AND s.quantity=o.quantity
             AND s.unit_price_snapshot_vnd=o.cost_price_snapshot_vnd
             AND s.product_title_snapshot=o.product_title_snapshot
             AND EXISTS(
               SELECT 1 FROM payment_intents i JOIN payments p ON p.id=i.payment_id AND p.order_id=i.order_id
               LEFT JOIN payment_event_inbox e ON e.event_key=p.provider_event_id
               LEFT JOIN payment_events audit ON audit.intent_id=i.id AND audit.event_key=e.event_key AND audit.kind='WEBHOOK_PAID'
                 AND audit.reference_hash=encode(sha256(convert_to(p.provider_transaction_id,'UTF8')),'hex')
               WHERE i.order_id=o.id AND i.mode='LIVE' AND i.status='PAID' AND p.status='PAID'
                 AND p.currency='VND' AND p.amount_vnd=o.total_snapshot_vnd
                 AND ((${walletPaymentEvidenceSql}) OR (audit.id IS NOT NULL
                 AND e.source='WEBHOOK' AND e.signature_verified AND e.remote_status='PAID'
                 AND e.result='PAID' AND e.processed_at IS NOT NULL AND e.mode='LIVE'
                 AND e.currency='VND' AND e.amount=o.total_snapshot_vnd AND e.order_code=i.order_code
                 AND e.link_id=p.payos_payment_link_id AND e.reference=p.provider_transaction_id))
             )
           FOR UPDATE OF j,s,a,o NOWAIT`,
        [repo.phase, orderId],
      )
    ).rows;
    if (rows.length !== 1) throw new FulfillmentError('EVIDENCE_RECOVERY_UNAVAILABLE');
    for (const row of rows) {
      if (
        row.payment_state !== 'PAID' ||
        row.refund_state !== 'NONE' ||
        row.owner_telegram_snapshot !== row.customer_owner_snapshot ||
        !recoveryOwnerMatches(row) ||
        !row.evidence_key_version ||
        !repo.options.keyring[row.evidence_key_version]
      )
        throw new FulfillmentError('EVIDENCE_RECOVERY_INELIGIBLE');
      let body: unknown;
      try {
        const key = repo.options.keyring[row.evidence_key_version];
        if (!key) throw new FulfillmentError('ENCRYPTION_KEY_UNAVAILABLE');
        body = JSON.parse(
          decryptUtf8(
            {
              ciphertext: row.evidence_ciphertext.toString('base64'),
              nonce: row.evidence_nonce.toString('base64'),
              authTag: row.evidence_auth_tag.toString('base64'),
              keyVersion: row.evidence_key_version,
            },
            key,
            `${row.order_id}:${row.owner_telegram_snapshot}`,
          ),
        );
      } catch {
        throw new FulfillmentError('EVIDENCE_RECOVERY_INVALID');
      }
      const input: PurchaseInput = {
        productId: row.supplier_product_id,
        quantity: Number(row.quantity),
        partnerRef: row.partner_ref,
        unitCostVnd: Number(row.unit_price_snapshot_vnd),
      };
      const result =
        // This marker is written by our escrow transaction, never supplied by
        // the provider body. Legacy canonical escrow has an internal packaging
        // rejection reason. Untrusted bodies cannot impersonate normalized evidence.
        row.response_metadata?.evidenceFormat === 'CANONICAL_V1' ||
        (row.response_metadata?.reason === 'DELIVERY_PACKAGING_INVALID' &&
          typeof body === 'object' &&
          body !== null &&
          (body as { kind?: unknown }).kind === 'CONFIRMED')
          ? normalizeCanonicalPurchase(input, body)
          : (repo
              .providerFor(row.supplier_id)
              .normalizeEvidence?.(input, Number(row.http_status), body) ?? {
              kind: 'AMBIGUOUS' as const,
              httpStatus: null,
              reason: 'EVIDENCE_PARSER_UNSUPPORTED',
            });
      if (result.kind !== 'CONFIRMED' || result.httpStatus !== Number(row.http_status))
        throw new FulfillmentError('EVIDENCE_NOT_CONFIRMED');
      if (
        (repo.purchaseAdapterFor(row.supplier_id).evidenceReference === 'REQUIRED' ||
          row.supplier_order_code != null) &&
        row.supplier_order_code !== result.supplierOrderCode
      )
        throw new FulfillmentError('SUPPLIER_REFERENCE_MISMATCH');
      const parts = repo.liveParts(
        (await c.query('SELECT * FROM orders WHERE id=$1', [row.order_id])).rows[0]!,
        result.items,
        false,
      );
      const fingerprints = repo.entitlementFingerprints(result.items);
      if (
        (
          await c.query(
            'SELECT 1 FROM fulfillment_entitlement_claims WHERE fingerprint=ANY($1::text[]) LIMIT 1',
            [fingerprints],
          )
        ).rowCount
      )
        throw new FulfillmentError('DUPLICATE_ENTITLEMENT');
      const summary = {
        ready: true,
        publicCode: row.public_code as string,
        quantity: result.items.length,
        parts: parts.length,
        attachments: parts.filter((p) => p.document).length,
        supplierPosts: 0,
        reconciled: !dryRun,
      };
      if (dryRun) return summary;
      const inserted = await c.query(
        `INSERT INTO fulfillment_entitlement_claims(fingerprint,order_id)
         SELECT fingerprint,$2 FROM unnest($1::text[]) AS x(fingerprint)
         ON CONFLICT DO NOTHING RETURNING fingerprint`,
        [fingerprints, row.order_id],
      );
      if (inserted.rowCount !== fingerprints.length)
        throw new FulfillmentError('DUPLICATE_ENTITLEMENT');
      const sealed = encryptUtf8(
        JSON.stringify(result.items),
        repo.options.keyring[repo.options.currentKeyVersion]!,
        repo.options.currentKeyVersion,
        `${row.order_id}:${row.owner_telegram_snapshot}`,
      );
      const fulfillment = (
        await c.query(
          'INSERT INTO fulfillments(order_id,ciphertext,nonce,auth_tag,key_version,owner_telegram_snapshot,supplier_order_code_private) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id',
          [
            row.order_id,
            Buffer.from(sealed.ciphertext, 'base64'),
            Buffer.from(sealed.nonce, 'base64'),
            Buffer.from(sealed.authTag, 'base64'),
            sealed.keyVersion,
            row.owner_telegram_snapshot,
            result.supplierOrderCode,
          ],
        )
      ).rows[0]!;
      await c.query(
        `INSERT INTO fulfillment_delivery_parts(fulfillment_id,part_no,part_kind)
         SELECT $1,part_no,part_kind FROM unnest($2::integer[],$3::text[]) AS x(part_no,part_kind)`,
        [
          fulfillment.id,
          parts.map((_, index) => index + 1),
          parts.map((part) => part.kind ?? 'LEGACY'),
        ],
      );
      await c.query(
        "INSERT INTO worker_jobs(kind,aggregate_id,dedupe_key,payload) VALUES('DELIVERY',$1,$2,jsonb_build_object('phase',$3::text)) ON CONFLICT DO NOTHING",
        [row.order_id, `delivery:${row.order_id}`, repo.phase],
      );
      await c.query(
        "UPDATE supplier_purchases SET state='PURCHASED',supplier_order_code=$2,last_error_code=NULL,finished_at=now(),lease_token=NULL,lease_expires_at=NULL WHERE id=$1",
        [row.purchase_id, result.supplierOrderCode],
      );
      await c.query("UPDATE orders SET purchase_state='PURCHASED' WHERE id=$1", [row.order_id]);
      await c.query(
        "UPDATE purchase_attempts SET outcome='COMPLETED',normalized_outcome='CONFIRMED',supplier_order_code=$2,finished_at=now(),response_metadata='{}'::jsonb WHERE id=$1",
        [row.attempt_id, result.supplierOrderCode],
      );
      await c.query(
        "UPDATE worker_jobs SET state='SUCCEEDED',last_error_code=NULL,locked_by=NULL,lease_token=NULL,lease_expires_at=NULL,next_run_at=now() WHERE id=$1",
        [row.job_id],
      );
      await c.query(
        "UPDATE reconciliation_cases SET status='RESOLVED',updated_at=now(),action_audit=jsonb_build_object('action','RECONCILED_ENCRYPTED_EVIDENCE','actor',$2::text) WHERE order_id=$1",
        [row.order_id, actor],
      );
      await c.query(
        "INSERT INTO audit_logs(action,aggregate_type,aggregate_id,metadata) VALUES('FULFILLMENT_RECONCILE_EVIDENCE','order',$1,jsonb_build_object('actor',$2::text))",
        [row.order_id, actor],
      );
      await repo.audit(
        c,
        row.order_id,
        row.purchase_id,
        'PURCHASE_RECONCILED',
        'RECONCILING',
        'PURCHASED',
      );
      return summary;
    }
    throw new FulfillmentError('EVIDENCE_RECOVERY_UNAVAILABLE');
  });
}

export async function recover(repo: FulfillmentRepository) {
  await repo.context();
  return repo.tx(async (c) => {
    const rows = (
      await c.query(
        "SELECT j.* FROM worker_jobs j WHERE j.payload->>'phase'=$1 AND j.state='RUNNING' AND j.lease_expires_at<=now() ORDER BY j.id FOR UPDATE OF j SKIP LOCKED LIMIT 100",
        [repo.phase],
      )
    ).rows;
    const aggregateIds = [
      ...new Set(
        rows
          .map((row) => row.aggregate_id)
          .filter((orderId): orderId is string => typeof orderId === 'string'),
      ),
    ];
    const purchases = aggregateIds.length
      ? (
          await c.query(
            'SELECT * FROM supplier_purchases WHERE order_id=ANY($1::uuid[]) ORDER BY order_id FOR UPDATE',
            [aggregateIds],
          )
        ).rows
      : [];
    const purchasesByOrder = new Map(
      purchases.map((purchase) => [String(purchase.order_id), purchase]),
    );
    const reviews: { orderId: string; purchaseId: string | null; reason: string }[] = [];
    const audits: {
      orderId: string;
      purchaseId: string | null;
      kind: string;
      previous: string | null;
      next: string | null;
      reason: string;
    }[] = [];
    for (const j of rows) {
      const purchaseRow = purchasesByOrder.get(String(j.aggregate_id));
      const purchaseId = purchaseRow?.id ? String(purchaseRow.id) : null;
      if (!purchaseId) {
        if (repo.options.mode === 'LIVE') {
          await c.query(
            "UPDATE worker_jobs SET state='RECONCILING',locked_by=NULL,lease_token=NULL,lease_expires_at=NULL,last_error_code='PURCHASE_CLAIM_LOST' WHERE id=$1",
            [j.id],
          );
          reviews.push({
            orderId: String(j.aggregate_id),
            purchaseId: null,
            reason: 'PURCHASE_CLAIM_LOST',
          });
          audits.push({
            orderId: String(j.aggregate_id),
            purchaseId: null,
            kind: 'LEASE_RECOVERY',
            previous: null,
            next: 'RECONCILING',
            reason: 'PURCHASE_CLAIM_LOST',
          });
        }
        continue;
      }
      const purchase = j.kind === 'PURCHASE',
        reason = purchase ? 'PURCHASE_LEASE_LOST' : 'DELIVERY_SEND_UNCERTAIN';
      if (purchase) {
        await c.query(
          "UPDATE supplier_purchases SET state='RECONCILING',last_error_code=$2,lease_token=NULL,lease_expires_at=NULL WHERE id=$1 AND state='PURCHASING'",
          [purchaseId, reason],
        );
        await c.query(
          "UPDATE orders SET purchase_state='RECONCILING' WHERE id=$1 AND purchase_state='PURCHASING'",
          [j.aggregate_id],
        );
        await c.query(
          "UPDATE purchase_attempts SET outcome='UNKNOWN',normalized_outcome='AMBIGUOUS',finished_at=now() WHERE supplier_purchase_id=$1 AND outcome='STARTED'",
          [purchaseId],
        );
      } else {
        if (repo.options.mode === 'LIVE')
          await c.query(
            "UPDATE fulfillment_delivery_parts SET state='SEND_UNKNOWN',last_error_code=$2 WHERE fulfillment_id IN (SELECT id FROM fulfillments WHERE order_id=$1) AND state='SENDING'",
            [j.aggregate_id, reason],
          );
        await c.query(
          "UPDATE orders SET fulfillment_state='DELIVERY_UNCERTAIN' WHERE id=$1 AND fulfillment_state='DELIVERING'",
          [j.aggregate_id],
        );
        await c.query(
          "UPDATE fulfillments SET state='DELIVERY_FAILED' WHERE order_id=$1 AND state='DELIVERING'",
          [j.aggregate_id],
        );
        await c.query(
          "UPDATE delivery_attempts SET outcome='UNCERTAIN',error_code=$2 WHERE fulfillment_id IN (SELECT id FROM fulfillments WHERE order_id=$1) AND outcome='STARTED'",
          [j.aggregate_id, reason],
        );
      }
      await c.query(
        "UPDATE worker_jobs SET state='RECONCILING',locked_by=NULL,lease_token=NULL,lease_expires_at=NULL,last_error_code=$2 WHERE id=$1",
        [j.id, reason],
      );
      reviews.push({ orderId: String(j.aggregate_id), purchaseId, reason });
      audits.push({
        orderId: String(j.aggregate_id),
        purchaseId,
        kind: 'LEASE_RECOVERY',
        previous: purchase ? 'PURCHASING' : 'DELIVERING',
        next: purchase ? 'RECONCILING' : 'DELIVERY_UNCERTAIN',
        reason,
      });
    }
    await repo.reviewBatch(c, [...new Map(reviews.map((row) => [row.orderId, row])).values()]);
    await repo.auditBatch(c, audits);
    return rows.length;
  });
}

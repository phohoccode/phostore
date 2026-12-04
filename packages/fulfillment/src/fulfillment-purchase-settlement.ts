import { formatDelivery, type DeliveryPart } from './delivery.js';
import { encryptUtf8 } from '@sumistore/security';
import { supplierErrorCode } from '@sumistore/sumistore';
import { FulfillmentError } from './read.js';
import type {
  PartnerPurchaseProvider,
  PurchaseResult,
  SupplierPurchasePolicy,
} from '@sumistore/sumistore';
import type { FulfillmentRepository } from './fulfillment-repository.js';
import type { Claim } from './fulfillment-types.js';

/** Payment recheck, entitlement storage, purchase state and delivery job commit atomically. */
export async function settlePurchase(
  repo: FulfillmentRepository,
  claim: Claim,
  policy: SupplierPurchasePolicy,
  provider: PartnerPurchaseProvider,
  response: PurchaseResult,
  result: Exclude<PurchaseResult, { kind: 'PENDING' }>,
) {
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
        const fingerprints = repo.entitlementFingerprints(result.items);
        const inserted = await c.query(
          `INSERT INTO fulfillment_entitlement_claims(fingerprint,order_id)
           SELECT fingerprint,$2 FROM unnest($1::text[]) AS x(fingerprint)
           ON CONFLICT DO NOTHING RETURNING fingerprint`,
          [fingerprints, claim.orderId],
        );
        if (inserted.rowCount !== fingerprints.length)
          throw new FulfillmentError('DUPLICATE_ENTITLEMENT');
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
        await c.query(
          `INSERT INTO fulfillment_delivery_parts(fulfillment_id,part_no,part_kind)
           SELECT $1,part_no,part_kind FROM unnest($2::integer[],$3::text[]) AS x(part_no,part_kind)`,
          [
            fulfillment.id,
            parts.map((_, index) => index + 1),
            parts.map((part) => part.kind ?? 'LEGACY'),
          ],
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
        supplier_next_poll_at=clock_timestamp()+CASE WHEN supplier_id='lehai' THEN interval '5 seconds' ELSE interval '30 seconds' END WHERE id=$1`,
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

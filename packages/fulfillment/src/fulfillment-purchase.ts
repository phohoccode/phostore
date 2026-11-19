import type { ClaimedJob } from '@sumistore/database';
import { randomUUID } from 'node:crypto';
import type { Claim, Row } from './fulfillment-types.js';
import type { FulfillmentRepository } from './fulfillment-repository.js';
import { SupplierError, type PurchaseInput } from '@sumistore/sumistore';
import { encryptUtf8 } from '@sumistore/security';
import { FulfillmentError } from './read.js';
import { canStartPurchase } from './fulfillment-purchase-eligibility.js';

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
    const adapter = repo.purchaseAdapterFor(o.supplier_id);
    const fields = adapter.inputFields({ repo, order: o, policy });
    const input: PurchaseInput = {
      ...fields,
      productId: o.supplier_product_snapshot,
      quantity: o.quantity,
      partnerRef: ref,
      unitCostVnd: Number(o.cost_price_snapshot_vnd),
      ...(idempotencyKey ? { idempotencyKey } : {}),
    };
    const requestFingerprint = adapter.fingerprint(input, o, repo);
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

import { encryptUtf8 } from '@sumistore/security';
import type { FulfillmentRepository } from './fulfillment-repository.js';
import { reconcilePurchaseEvidence } from './fulfillment-recovery.js';

/** Bounded exact-reference GET polling. Never acquires/requeues a PURCHASE dispatch. */
export async function pollPendingSupplierOrders(repo: FulfillmentRepository) {
  await repo.context();
  if (repo.options.mode !== 'LIVE') return 0;
  await repo.pool
    .query(`UPDATE supplier_purchases SET supplier_poll_enabled=false,last_error_code=CASE WHEN supplier_id='vuavia' THEN 'VUAVIA_POLL_EXHAUSTED' ELSE 'SUPPLIER_POLL_EXHAUSTED' END
    WHERE state='RECONCILING' AND supplier_poll_enabled AND supplier_poll_count>=20`);
  const due = (
    await repo.pool.query(`SELECT id FROM supplier_purchases WHERE
    state='RECONCILING' AND supplier_poll_enabled AND supplier_order_code IS NOT NULL
    AND supplier_poll_count<20 AND supplier_next_poll_at<=clock_timestamp()
    ORDER BY supplier_next_poll_at,id LIMIT 5`)
  ).rows;
  let processed = 0;
  for (const candidate of due) {
    const c = await repo.pool.connect();
    let locked = false;
    try {
      locked =
        (
          await c.query(
            'SELECT pg_try_advisory_lock(73100062,hashtext(current_schema()||$1)) locked',
            [candidate.id],
          )
        ).rows[0]?.locked === true;
      if (!locked) continue;
      const row = (
        await c.query(
          `UPDATE supplier_purchases SET supplier_poll_count=supplier_poll_count+1,
        supplier_next_poll_at=clock_timestamp()+make_interval(secs=>CASE WHEN supplier_id='lehai' THEN LEAST(60,5*power(2,LEAST(supplier_poll_count,4)))::integer ELSE LEAST(300,30*power(2,LEAST(supplier_poll_count,4)))::integer END)
        WHERE id=$1 AND state='RECONCILING' AND supplier_poll_enabled AND supplier_poll_count<20
          AND supplier_next_poll_at<=clock_timestamp() RETURNING *`,
          [candidate.id],
        )
      ).rows[0];
      if (!row) continue;
      processed++;
      const stop = async (reason: string) => {
        await repo.tx(async (tx) => {
          await tx.query(
            `UPDATE supplier_purchases SET supplier_poll_enabled=false,last_error_code=$2 WHERE id=$1 AND state='RECONCILING'`,
            [row.id, reason],
          );
          await repo.review(tx, row.order_id, row.id, reason);
          await repo.audit(
            tx,
            row.order_id,
            row.id,
            'RECONCILIATION_REQUIRED',
            'RECONCILING',
            'RECONCILING',
            reason,
          );
        });
      };
      const sourceReason = (generic: string, legacy: string) =>
        row.supplier_id === 'vuavia' ? legacy : generic;
      try {
        const provider = repo.providerFor(row.supplier_id);
        if (!provider.lookupOrder) {
          await stop(sourceReason('SUPPLIER_LOOKUP_UNSUPPORTED', 'VUAVIA_LOOKUP_UNSUPPORTED'));
          continue;
        }
        const result = await provider.lookupOrder(
          {
            productId: row.supplier_product_id,
            quantity: row.quantity,
            unitCostVnd: Number(row.unit_price_snapshot_vnd),
            partnerRef: row.partner_ref,
          },
          row.supplier_order_code,
        );
        if (result.kind === 'CONFIRMED' && result.supplierOrderCode === row.supplier_order_code) {
          const sealed = encryptUtf8(
            JSON.stringify(result),
            repo.options.keyring[repo.options.currentKeyVersion]!,
            repo.options.currentKeyVersion,
            `${row.order_id}:${row.customer_owner_snapshot}`,
          );
          await c.query(
            `UPDATE purchase_attempts SET evidence_ciphertext=$2,evidence_nonce=$3,evidence_auth_tag=$4,
            evidence_key_version=$5,http_status=$6,response_metadata=response_metadata||'{"evidenceFormat":"CANONICAL_V1","source":"SUPPLIER_REFERENCE_GET"}'::jsonb
            WHERE supplier_purchase_id=$1 AND outcome='UNKNOWN'`,
            [
              row.id,
              Buffer.from(sealed.ciphertext, 'base64'),
              Buffer.from(sealed.nonce, 'base64'),
              Buffer.from(sealed.authTag, 'base64'),
              sealed.keyVersion,
              result.httpStatus,
            ],
          );
          await reconcilePurchaseEvidence(
            repo,
            row.order_id,
            row.supplier_id === 'vuavia' ? 'system:vuavia-poller' : `system:${row.supplier_id}-poller`,
            false,
          );
          await c.query('UPDATE supplier_purchases SET supplier_poll_enabled=false WHERE id=$1', [
            row.id,
          ]);
        } else if (
          result.kind !== 'PENDING' ||
          result.supplierOrderCode !== row.supplier_order_code
        ) {
          await stop(
            result.kind === 'CONFIRMED'
              ? sourceReason('SUPPLIER_REFERENCE_MISMATCH', 'VUAVIA_REFERENCE_MISMATCH')
              : result.reason,
          );
        } else if (row.supplier_poll_count >= 20)
          await stop(sourceReason('SUPPLIER_PENDING_TOO_LONG', 'VUAVIA_PENDING_TOO_LONG'));
      } catch {
        if (row.supplier_poll_count >= 20)
          await stop(sourceReason('SUPPLIER_POLL_EXHAUSTED', 'VUAVIA_POLL_EXHAUSTED'));
      }
    } finally {
      let discard = false;
      if (locked) {
        try {
          discard =
            (
              await c.query(
                'SELECT pg_advisory_unlock(73100062,hashtext(current_schema()||$1)) unlocked',
                [candidate.id],
              )
            ).rows[0]?.unlocked !== true;
        } catch {
          discard = true;
        }
      }
      c.release(discard);
    }
  }
  return processed;
}

import type { ReadExecutor } from '../../common/database/database.service.js';
import { FulfillmentV2Error } from '../../common/filters/http-errors.js';

type Balance = { amount: unknown; checked_at: Date | string | null; failed: boolean };
export type FundingPolicy = { maxAgeSeconds: number; bufferVnd: number; credentialFingerprint?: string | null };
function vnd(value: unknown): bigint {
  if ((typeof value !== 'number' && typeof value !== 'string') || !/^\d+$/.test(String(value)))
    throw new FulfillmentV2Error('SUPPLIER_FUNDING_UNAVAILABLE');
  const amount = BigInt(value);
  if (amount < 0n || amount > BigInt(Number.MAX_SAFE_INTEGER))
    throw new FulfillmentV2Error('SUPPLIER_FUNDING_UNAVAILABLE');
  return amount;
}

/** Atomic, supplier-scoped local budget. No provider I/O under the database lock. */
export async function assertFunding(
  db: ReadExecutor,
  supplierId: string,
  amountVnd: number,
  policy: FundingPolicy,
  reservedPurchaseId?: string,
): Promise<string> {
  const cost = vnd(amountVnd);
  if (cost <= 0n) throw new FulfillmentV2Error('SUPPLIER_FUNDING_UNAVAILABLE');
  await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
    'v2-funding:' + supplierId,
  ]);
  let snapshot: Balance | undefined;
  if (['sumistore', 'canboso', 'vuavia'].includes(supplierId)) {
    snapshot = (
      await db.query<Balance>(
        `WITH wallet AS (
           SELECT s.amount_vnd::text AS amount,s.checked_at
           FROM supplier_balance_snapshots s
           LEFT JOIN api_v2_wallet_snapshot_bindings b ON b.snapshot_id=s.id
           WHERE s.source=upper($1) AND ($2::text IS NULL OR b.credential_fingerprint=$2)
           UNION ALL
           SELECT CASE WHEN data->'money'->>'currency'='VND' THEN data->'money'->>'amount'
                       WHEN $1='canboso' THEN data->>'balanceVnd' END,fetched_at
           FROM supplier_read_state WHERE supplier_id=$1 AND endpoint='balance' AND $2::text IS NULL
         ), failures AS (
           SELECT completed_at AS at FROM catalog_sync_runs
           WHERE kind='BALANCE' AND status='FAILED' AND (supplier_id=$1 OR ($1='sumistore' AND supplier_id IS NULL))
           UNION ALL
           SELECT last_attempt_at FROM supplier_read_state
           WHERE supplier_id=$1 AND endpoint='balance' AND error_code IS NOT NULL
         )
         SELECT amount,checked_at,EXISTS(SELECT 1 FROM failures WHERE at>=wallet.checked_at) AS failed
         FROM wallet WHERE checked_at IS NOT NULL ORDER BY checked_at DESC LIMIT 1`,
        [supplierId, policy.credentialFingerprint ?? null],
      )
    ).rows[0];
  } else {
    throw new FulfillmentV2Error('SUPPLIER_FUNDING_UNAVAILABLE');
  }
  // Use the database clock just as the snapshots do; do not accept a future balance.
  const now = (await db.query<{ now: Date }>('SELECT clock_timestamp() AS now')).rows[0]!.now;
  const checkedAt = snapshot?.checked_at ? new Date(snapshot.checked_at).getTime() : NaN;
  const age = new Date(now).getTime() - checkedAt;
  if (
    !snapshot ||
    snapshot.failed ||
    !Number.isFinite(age) ||
    age < 0 ||
    age > policy.maxAgeSeconds * 1000
  )
    throw new FulfillmentV2Error('SUPPLIER_FUNDING_UNAVAILABLE');
  const amount = vnd(snapshot.amount);
  const held = (
    await db.query<{ amount: string }>(
      `SELECT COALESCE(sum(r.amount_vnd),0)::text AS amount
       FROM api_v2_supplier_funding_reservations r
       WHERE r.supplier_id=$1 AND r.purchase_id IS DISTINCT FROM $4::uuid
         AND (r.state='RESERVED' OR (r.state='SETTLED' AND NOT EXISTS (
         SELECT 1 FROM api_v2_supplier_wallet_coverage c
         JOIN api_v2_supplier_purchases p ON p.id=c.purchase_id
         JOIN api_v2_wallet_snapshot_bindings b ON b.snapshot_id=c.snapshot_id
         JOIN supplier_balance_snapshots s ON s.id=b.snapshot_id AND s.source=upper(r.supplier_id)
         WHERE c.purchase_id=r.purchase_id AND p.provider_reference_hash=c.provider_reference_hash
           AND s.checked_at BETWEEN r.updated_at AND $2::timestamptz
           AND ($3::text IS NULL OR b.credential_fingerprint=$3)
       )))`,
      [supplierId, snapshot.checked_at, policy.credentialFingerprint ?? null, reservedPurchaseId ?? null],
    )
  ).rows[0]!.amount;
  if (amount - BigInt(held) - vnd(policy.bufferVnd) < cost)
    throw new FulfillmentV2Error('SUPPLIER_FUNDING_UNAVAILABLE');
  return new Date(checkedAt).toISOString();
}

export async function reserveFunding(
  db: ReadExecutor,
  purchaseId: string,
  supplierId: string,
  amountVnd: number,
  checkedAt: string,
) {
  await db.query(
    `INSERT INTO api_v2_supplier_funding_reservations(purchase_id,supplier_id,amount_vnd,balance_checked_at)
    VALUES($1,$2,$3,$4)`,
    [purchaseId, supplierId, amountVnd, checkedAt],
  );
}

/** Unknown/failed/pending results retain the hold; relay FAILED alone is not a no-debit proof. */
export async function settleFunding(db: ReadExecutor, purchaseId: string) {
  await db.query(
    `UPDATE api_v2_supplier_funding_reservations SET state='SETTLED',updated_at=now()
    WHERE purchase_id=$1 AND state='RESERVED'`,
    [purchaseId],
  );
}

export async function releaseUndispatchedFunding(db: ReadExecutor, purchaseId: string) {
  await db.query(
    `UPDATE api_v2_supplier_funding_reservations r SET state='RELEASED',updated_at=now()
     WHERE r.purchase_id=$1 AND r.state='RESERVED' AND NOT EXISTS(
       SELECT 1 FROM api_v2_purchase_dispatch_fences f WHERE f.purchase_id=r.purchase_id
     )`,
    [purchaseId],
  );
}

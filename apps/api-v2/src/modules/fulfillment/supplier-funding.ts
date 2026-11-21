import type { ReadExecutor } from '../../common/database/database.service.js';
import { FulfillmentV2Error } from '../../common/filters/http-errors.js';

type Balance = { amount: unknown; checked_at: Date | string | null; failed: boolean };
export type FundingPolicy = { maxAgeSeconds: number; bufferVnd: number };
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
): Promise<string> {
  const cost = vnd(amountVnd);
  if (cost <= 0n) throw new FulfillmentV2Error('SUPPLIER_FUNDING_UNAVAILABLE');
  await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
    'v2-funding:' + supplierId,
  ]);
  let snapshot: Balance | undefined;
  if (supplierId === 'sumistore') {
    snapshot = (
      await db.query<Balance>(`SELECT s.amount_vnd AS amount,s.checked_at,
      COALESCE((SELECT status='FAILED' FROM catalog_sync_runs
        WHERE kind='BALANCE' AND (supplier_id='sumistore' OR supplier_id IS NULL)
        ORDER BY started_at DESC,id DESC LIMIT 1),false) AS failed
      FROM supplier_balance_snapshots s WHERE source='SUMISTORE'
      ORDER BY checked_at DESC,id DESC LIMIT 1`)
    ).rows[0];
  } else if (supplierId === 'canboso' || supplierId === 'vuavia') {
    snapshot = (
      await db.query<Balance>(
        `SELECT CASE
        WHEN data->'money'->>'currency'='VND' THEN data->'money'->>'amount'
        WHEN $1='canboso' THEN data->>'balanceVnd' END AS amount,
      fetched_at AS checked_at,(error_code IS NOT NULL) AS failed
      FROM supplier_read_state WHERE supplier_id=$1 AND endpoint='balance'`,
        [supplierId],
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
      `SELECT COALESCE(sum(amount_vnd),0)::text AS amount
    FROM api_v2_supplier_funding_reservations WHERE supplier_id=$1 AND state IN ('RESERVED','SETTLED')`,
      [supplierId],
    )
  ).rows[0]!.amount;
  // SETTLED remains committed spend: refreshing a wallet alone does not prove
  // which supplier debits it includes. Releasing it requires a later audited checkpoint design.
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

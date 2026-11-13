import type { Pool } from 'pg';

export type JobKind = 'PURCHASE' | 'DELIVERY' | 'RECONCILIATION' | 'CATALOG_SYNC';
export type JobState = 'QUEUED' | 'RUNNING' | 'SUCCEEDED' | 'FAILED' | 'RECONCILING';
export type ClaimedJob = {
  id: string;
  kind: JobKind;
  aggregateId: string | null;
  dedupeKey: string | null;
  attempts: number;
  leaseExpiresAt: Date;
  lockedBy: string;
  leaseToken: string;
  payload: Record<string, unknown>;
};
export type JobLease = Pick<ClaimedJob, 'id' | 'lockedBy' | 'leaseToken'>;

function positive(value: number): void {
  if (!Number.isInteger(value) || value <= 0)
    throw new Error('lease duration must be a positive integer');
}
export async function enqueueJob(
  pool: Pool,
  input: {
    kind: JobKind;
    aggregateId?: string;
    dedupeKey?: string;
    payload?: Record<string, unknown>;
    runAt?: Date;
  },
): Promise<{ id: string; inserted: boolean }> {
  const row = await pool.query<{ id: string; inserted: boolean }>(
    `INSERT INTO worker_jobs(kind,aggregate_id,dedupe_key,payload,next_run_at) VALUES($1,$2,$3,$4,COALESCE($5,now())) ON CONFLICT(kind,dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING RETURNING id,true AS inserted`,
    [
      input.kind,
      input.aggregateId ?? null,
      input.dedupeKey ?? null,
      input.payload ?? {},
      input.runAt ?? null,
    ],
  );
  if (row.rows[0]) return row.rows[0];
  const existing = await pool.query<{ id: string }>(
    `SELECT id FROM worker_jobs WHERE kind=$1 AND dedupe_key=$2`,
    [input.kind, input.dedupeKey],
  );
  if (!existing.rows[0]) throw new Error('job dedupe conflict but existing row was not found');
  return { id: existing.rows[0].id, inserted: false };
}

export async function claimJob(
  pool: Pool,
  workerId: string,
  kinds: JobKind[],
  leaseSeconds = 60,
  liveFulfillmentOnly = false,
): Promise<ClaimedJob | null> {
  positive(leaseSeconds);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await client.query<ClaimedJob>(
      `WITH candidate AS (SELECT id FROM worker_jobs WHERE kind=ANY($1::text[]) AND ${liveFulfillmentOnly ? "(kind NOT IN ('PURCHASE','DELIVERY') OR (kind='DELIVERY' AND payload->>'phase'='P08_LIVE') OR (kind='PURCHASE' AND EXISTS(SELECT 1 FROM orders o WHERE o.id=aggregate_id AND o.payment_mode='LIVE' AND (o.created_at>=(SELECT cutover_at FROM fulfillment_runtime_control WHERE singleton) OR EXISTS(SELECT 1 FROM fulfillment_backlog_authorizations a WHERE a.order_id=o.id)))))" : 'true'} AND (state='QUEUED' OR (state='RECONCILING' AND kind='RECONCILIATION')) AND next_run_at<=now() AND (lease_expires_at IS NULL OR lease_expires_at<now()) ORDER BY next_run_at,id FOR UPDATE SKIP LOCKED LIMIT 1) UPDATE worker_jobs j SET state='RUNNING',locked_by=$2,lease_token=gen_random_uuid(),lease_expires_at=now()+make_interval(secs=>$3),attempts=j.attempts+1,payload=CASE WHEN j.kind IN ('PURCHASE','DELIVERY') AND COALESCE($4,false) THEN jsonb_build_object('phase','P08_LIVE') ELSE j.payload END,updated_at=now() FROM candidate WHERE j.id=candidate.id RETURNING j.id,j.kind,j.aggregate_id AS "aggregateId",j.dedupe_key AS "dedupeKey",j.attempts,j.lease_expires_at AS "leaseExpiresAt",j.locked_by AS "lockedBy",j.lease_token AS "leaseToken",j.payload`,
      [kinds, workerId, leaseSeconds, liveFulfillmentOnly],
    );
    await client.query('COMMIT');
    return result.rows[0] ?? null;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function heartbeat(pool: Pool, lease: JobLease, leaseSeconds = 60): Promise<boolean> {
  positive(leaseSeconds);
  const r = await pool.query(
    `UPDATE worker_jobs SET lease_expires_at=now()+make_interval(secs=>$4),updated_at=now() WHERE id=$1 AND locked_by=$2 AND lease_token=$3 AND state='RUNNING' AND lease_expires_at>now()`,
    [lease.id, lease.lockedBy, lease.leaseToken, leaseSeconds],
  );
  return r.rowCount === 1;
}
export async function completeJob(pool: Pool, lease: JobLease): Promise<boolean> {
  const r = await pool.query(
    `UPDATE worker_jobs SET state='SUCCEEDED',locked_by=NULL,lease_token=NULL,lease_expires_at=NULL,last_error_code=NULL,updated_at=now() WHERE id=$1 AND locked_by=$2 AND lease_token=$3 AND state='RUNNING' AND lease_expires_at>now()`,
    [lease.id, lease.lockedBy, lease.leaseToken],
  );
  return r.rowCount === 1;
}
export async function failJob(
  pool: Pool,
  lease: JobLease,
  errorCode: string,
  retryAt?: Date,
): Promise<boolean> {
  const r = await pool.query(
    `UPDATE worker_jobs SET state=CASE WHEN kind='PURCHASE' THEN 'RECONCILING' WHEN $4::timestamptz IS NULL THEN 'FAILED' ELSE 'QUEUED' END,locked_by=NULL,lease_token=NULL,lease_expires_at=NULL,last_error_code=$5,next_run_at=COALESCE($4::timestamptz,now()),updated_at=now() WHERE id=$1 AND locked_by=$2 AND lease_token=$3 AND state='RUNNING' AND lease_expires_at>now()`,
    [lease.id, lease.lockedBy, lease.leaseToken, retryAt ?? null, errorCode],
  );
  return r.rowCount === 1;
}
export async function markReconciliation(
  pool: Pool,
  lease: JobLease,
  errorCode: string,
): Promise<boolean> {
  const r = await pool.query(
    `UPDATE worker_jobs SET state='RECONCILING',locked_by=NULL,lease_token=NULL,lease_expires_at=NULL,last_error_code=$4,updated_at=now() WHERE id=$1 AND locked_by=$2 AND lease_token=$3 AND state='RUNNING' AND lease_expires_at>now()`,
    [lease.id, lease.lockedBy, lease.leaseToken, errorCode],
  );
  return r.rowCount === 1;
}
export async function recoverExpiredJobs(pool: Pool): Promise<number> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const r = await client.query<{ kind: JobKind; aggregate_id: string | null }>(
      `UPDATE worker_jobs SET state=CASE WHEN kind='PURCHASE' THEN 'RECONCILING' ELSE 'QUEUED' END,locked_by=NULL,lease_token=NULL,lease_expires_at=NULL,last_error_code=CASE WHEN kind='PURCHASE' THEN 'LEASE_EXPIRED_RECONCILE' ELSE 'LEASE_EXPIRED_REQUEUE' END,next_run_at=now(),updated_at=now() WHERE state='RUNNING' AND lease_expires_at<now() AND COALESCE(payload->>'phase','') NOT IN ('P05_TEST','P08_LIVE') RETURNING kind,aggregate_id`,
    );
    const purchaseOrderIds = [
      ...new Set(
        r.rows
          .filter((row) => row.kind === 'PURCHASE' && row.aggregate_id)
          .map((row) => row.aggregate_id as string),
      ),
    ];
    // Recovery can release many leases at once. Keep the state transitions
    // transactional, but update each affected table in one statement instead
    // of issuing two queries per expired purchase.
    if (purchaseOrderIds.length) {
      await client.query(
        "UPDATE supplier_purchases SET state='RECONCILING',last_error_code='LEASE_EXPIRED_RECONCILE',updated_at=now() WHERE order_id=ANY($1::uuid[]) AND state='PURCHASING'",
        [purchaseOrderIds],
      );
      await client.query(
        "UPDATE orders SET purchase_state='RECONCILING',updated_at=now() WHERE id=ANY($1::uuid[]) AND purchase_state='PURCHASING'",
        [purchaseOrderIds],
      );
    }
    await client.query('COMMIT');
    return r.rowCount ?? 0;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
export function retryBackoffMs(attempt: number, base = 1000, maximum = 60000): number {
  if (!Number.isInteger(attempt) || attempt < 0)
    throw new Error('attempt must be a nonnegative integer');
  return Math.min(maximum, base * 2 ** Math.min(attempt, 30));
}

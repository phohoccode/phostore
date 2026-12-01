import type { Pool, PoolClient } from 'pg';
import { SupplierReadError } from './supplier-read-state-store.js';

export async function refreshFreshSnapshotOrFallback<
  T extends { is_stale: boolean; fetched_at: string | Date | null },
>(options: {
  refresh: () => Promise<T>;
  snapshot: () => Promise<T>;
  cooldownCodes: readonly string[];
}): Promise<T> {
  try {
    return await options.refresh();
  } catch (error) {
    // The scheduler may have just refreshed: reuse only its successful, fresh snapshot.
    if (!(error instanceof SupplierReadError) || !options.cooldownCodes.includes(error.code))
      throw error;
    const snapshot = await options.snapshot();
    if (
      snapshot.is_stale ||
      !snapshot.fetched_at ||
      new Date(snapshot.fetched_at).getTime() > Date.now() + 5000
    )
      throw error;
    return snapshot;
  }
}

export async function querySupplierOfferCounts(
  c: PoolClient,
  supplierId: string,
  eligibleSql: string,
) {
  const row = (
    await c.query(
      `SELECT count(*) FILTER(WHERE ${eligibleSql})::int eligible,
              count(*) FILTER(WHERE o.enabled)::int enabled,
              count(*) FILTER(WHERE ${eligibleSql} AND p.sellable)::int published
       FROM supplier_offers o
       LEFT JOIN store_products p ON p.id=o.store_product_id
       WHERE o.supplier_id=$1`,
      [supplierId],
    )
  ).rows[0];
  return {
    eligibleOfferCount: Number(row?.eligible ?? 0),
    enabledOfferCount: Number(row?.enabled ?? 0),
    publishedEligibleCount: Number(row?.published ?? 0),
  };
}

export async function disableSupplierSalesInTx(options: {
  pool: Pool;
  supplierId: string;
  lockKey: number;
  controlTable: string;
  auditAction: string;
  actor: string;
  nullAggregateId?: boolean;
}): Promise<void> {
  const c = await options.pool.connect();
  try {
    await c.query('BEGIN');
    await c.query("SET LOCAL lock_timeout='3s'");
    await c.query('SELECT pg_advisory_xact_lock($1, hashtext(current_schema()))', [options.lockKey]);
    await c.query('SELECT id FROM suppliers WHERE id=$1 FOR UPDATE', [options.supplierId]);
    await c.query(`SELECT singleton FROM ${options.controlTable} WHERE singleton FOR UPDATE`);
    await c.query('UPDATE supplier_offers SET enabled=false,updated_at=now() WHERE supplier_id=$1', [
      options.supplierId,
    ]);
    await c.query(`UPDATE ${options.controlTable} SET enabled=false WHERE singleton`);
    await c.query("UPDATE suppliers SET status='DISABLED',updated_at=now() WHERE id=$1", [
      options.supplierId,
    ]);
    await c.query(
      options.nullAggregateId
        ? `INSERT INTO audit_logs(action,aggregate_type,aggregate_id,actor_subject,metadata)
           VALUES($1,'supplier',NULL,$2,'{}'::jsonb)`
        : `INSERT INTO audit_logs(action,aggregate_type,actor_subject,metadata)
           VALUES($1,'supplier',$2,'{}'::jsonb)`,
      [options.auditAction, options.actor],
    );
    await c.query('COMMIT');
  } catch (error) {
    await c.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    c.release();
  }
}

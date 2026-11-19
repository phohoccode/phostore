import type { Pool } from 'pg';
import { randomUUID } from 'node:crypto';

/** Shared DB traffic buckets/leases with per-instance opportunistic cleanup scheduling. */
export class PublicCatalogTraffic {
  private rateCleanupAfter = 0;
  constructor(private readonly pool: Pick<Pool, 'query'>) {}
  /** Shared anonymous traffic bucket; keeps rate limiting effective across API instances. */
  async claim(ip: string): Promise<string | null> {
    const now = Date.now();
    const result = await this.pool.query(
      `INSERT INTO public_catalog_rate_limits(bucket_start,client_ip,request_count)
       VALUES(date_trunc('minute',clock_timestamp()),$1,1)
       ON CONFLICT(bucket_start,client_ip)
       DO UPDATE SET request_count=public_catalog_rate_limits.request_count+1
       WHERE public_catalog_rate_limits.request_count < 600
       RETURNING request_count`,
      [ip],
    );
    // Opportunistic cleanup keeps the shared table bounded without a background job.
    if (now >= this.rateCleanupAfter) {
      this.rateCleanupAfter = now + 60_000;
      await this.pool.query(
        `DELETE FROM public_catalog_rate_limits WHERE bucket_start < clock_timestamp()-interval '2 minutes'`,
      );
    }
    if (!result.rows[0]) return null;
    const token = randomUUID();
    const lease = await this.pool.query(
      `UPDATE public_catalog_request_slots SET lease_token=$1,leased_until=clock_timestamp()+interval '30 seconds'
       WHERE slot_id=(SELECT slot_id FROM public_catalog_request_slots
         WHERE leased_until IS NULL OR leased_until <= clock_timestamp()
         ORDER BY slot_id FOR UPDATE SKIP LOCKED LIMIT 1)
       RETURNING slot_id`,
      [token],
    );
    return lease.rowCount ? token : null;
  }
  async release(token: string): Promise<void> {
    await this.pool.query(
      `UPDATE public_catalog_request_slots SET lease_token=NULL,leased_until=NULL WHERE lease_token=$1`,
      [token],
    );
  }
}

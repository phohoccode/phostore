import { randomUUID } from 'node:crypto';
import {
  HttpException,
  Inject,
  Injectable,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { createRuntimePool } from '@sumistore/database/pool';
import { API_V2_CONFIG, type ApiV2Config } from '../../common/config/config.js';

export class CatalogTrafficError extends HttpException {
  constructor(
    readonly safeCode: 'CATALOG_RATE_LIMITED' | 'CATALOG_RATE_LIMIT_UNAVAILABLE',
    status: 429 | 503,
  ) {
    super(safeCode, status);
  }
}

export type CatalogTrafficLease = { token: string; shared: boolean };

/** Native public-catalog admission control matching V1's local and shared limits. */
@Injectable()
export class CatalogTrafficService implements OnApplicationShutdown {
  private readonly pool: ReturnType<typeof createRuntimePool> | undefined;
  private readonly windows = new Map<string, { at: number; count: number }>();
  private inFlight = 0;
  private cleanupAfter = 0;

  constructor(@Inject(API_V2_CONFIG) config: ApiV2Config) {
    if (!config.API_V2_CATALOG_DATABASE_URL) return;
    const url = new URL(config.API_V2_CATALOG_DATABASE_URL);
    url.searchParams.set('application_name', 'phostore-api-v2-catalog-traffic');
    this.pool = createRuntimePool(
      { DATABASE_URL: url.toString(), APP_ENV: config.APP_ENV },
      {
        max: 2,
        connectionTimeoutMillis: config.API_V2_DB_TIMEOUT_MS,
        query_timeout: config.API_V2_DB_TIMEOUT_MS,
        statement_timeout: config.API_V2_DB_TIMEOUT_MS,
        idleTimeoutMillis: 5000,
        allowExitOnIdle: true,
      },
    );
    this.pool.on('error', () => undefined);
  }

  async claim(ip: string): Promise<CatalogTrafficLease> {
    const now = Date.now();
    for (const [key, window] of this.windows)
      if (now - window.at >= 60_000) this.windows.delete(key);
    const window = this.windows.get(ip) ?? { at: now, count: 0 };
    if (window.count >= 600 || (!this.windows.has(ip) && this.windows.size >= 4096) || this.inFlight >= 16)
      throw new CatalogTrafficError('CATALOG_RATE_LIMITED', 429);
    window.count++;
    this.windows.set(ip, window);
    this.inFlight++;
    if (!this.pool) return { token: randomUUID(), shared: false };

    try {
      const result = await this.pool.query(
        `INSERT INTO public_catalog_rate_limits(bucket_start,client_ip,request_count)
         VALUES(date_trunc('minute',clock_timestamp()),$1,1)
         ON CONFLICT(bucket_start,client_ip)
         DO UPDATE SET request_count=public_catalog_rate_limits.request_count+1
         WHERE public_catalog_rate_limits.request_count < 600
         RETURNING request_count`,
        [ip],
      );
      if (now >= this.cleanupAfter) {
        this.cleanupAfter = now + 60_000;
        await this.pool.query(
          `DELETE FROM public_catalog_rate_limits
           WHERE bucket_start < clock_timestamp()-interval '2 minutes'`,
        );
      }
      if (!result.rows[0]) throw new CatalogTrafficError('CATALOG_RATE_LIMITED', 429);
      const token = randomUUID();
      const lease = await this.pool.query(
        `UPDATE public_catalog_request_slots
         SET lease_token=$1,leased_until=clock_timestamp()+interval '30 seconds'
         WHERE slot_id=(SELECT slot_id FROM public_catalog_request_slots
           WHERE leased_until IS NULL OR leased_until <= clock_timestamp()
           ORDER BY slot_id FOR UPDATE SKIP LOCKED LIMIT 1)
         RETURNING slot_id`,
        [token],
      );
      if (!lease.rowCount) throw new CatalogTrafficError('CATALOG_RATE_LIMITED', 429);
      return { token, shared: true };
    } catch (error) {
      this.inFlight--;
      if (error instanceof CatalogTrafficError) throw error;
      throw new CatalogTrafficError('CATALOG_RATE_LIMIT_UNAVAILABLE', 503);
    }
  }

  async release(lease: CatalogTrafficLease): Promise<void> {
    try {
      if (lease.shared && this.pool)
        await this.pool.query(
          `UPDATE public_catalog_request_slots
           SET lease_token=NULL,leased_until=NULL WHERE lease_token=$1`,
          [lease.token],
        );
    } catch {
      // Expiry is the safety net when a response closes during a DB failure.
    } finally {
      this.inFlight = Math.max(0, this.inFlight - 1);
    }
  }

  async onApplicationShutdown() {
    await this.pool?.end();
  }
}

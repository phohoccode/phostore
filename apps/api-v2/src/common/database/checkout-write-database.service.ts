import {
  HttpException,
  Inject,
  Injectable,
  ServiceUnavailableException,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { createRuntimePool } from '@sumistore/database/pool';
import type { PoolClient, QueryResultRow } from 'pg';
import { API_V2_CONFIG, type ApiV2Config } from '../config/config.js';
import { CheckoutError } from '../filters/http-errors.js';
import type { ReadExecutor } from './database.service.js';

export const checkoutInsertColumns = [
  'id',
  'customer_id',
  'request_hash',
  'payload_hash',
  'store_product_id',
  'product_title_snapshot',
  'product_version_snapshot',
  'quantity',
  'unit_price_vnd',
  'total_vnd',
  'supplier_binding_snapshot',
  'quote_expires_at',
  'discount_snapshot',
  'owner_telegram_snapshot',
  'delivery_metadata_snapshot',
];
const inserts = {
  api_v2_checkout_intents: checkoutInsertColumns,
  api_v2_checkout_purchase_inputs: ['intent_id', 'sealed'],
  api_v2_checkout_stock_reservations: ['intent_id', 'store_product_id', 'quantity', 'expires_at'],
  api_v2_checkout_discount_rate_limits: ['customer_id', 'bucket_start', 'request_count'],
  audit_logs: ['actor_subject', 'action', 'aggregate_type', 'aggregate_id', 'metadata'],
};

/** Credential can only insert V2 intents/audits; it cannot write V1 orders or payments. */
@Injectable()
export class CheckoutWriteDatabaseService implements OnApplicationShutdown {
  private readonly pool: ReturnType<typeof createRuntimePool> | undefined;
  private active = 0;
  private closing = false;
  constructor(@Inject(API_V2_CONFIG) config: ApiV2Config) {
    if (!config.API_V2_CHECKOUT_ENABLED || !config.API_V2_CHECKOUT_DATABASE_URL) return;
    const url = new URL(config.API_V2_CHECKOUT_DATABASE_URL);
    url.searchParams.set(
      'options',
      `${url.searchParams.get('options') ?? ''} -c default_transaction_read_only=on -c lock_timeout=${Math.min(1000, config.API_V2_DB_TIMEOUT_MS)}`.trim(),
    );
    url.searchParams.set('application_name', 'phostore-api-v2-checkout');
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
  async transaction<T>(
    task: (db: ReadExecutor) => Promise<T>,
    isolation: 'SERIALIZABLE' | 'READ COMMITTED' = 'SERIALIZABLE',
  ): Promise<T> {
    if (!this.pool) throw new CheckoutError('CHECKOUT_DISABLED');
    if (this.closing || this.active >= 4) throw new ServiceUnavailableException();
    this.active++;
    let client: PoolClient | undefined;
    let discard = false;
    try {
      client = await this.pool.connect();
      await client.query(isolation === 'SERIALIZABLE'
        ? 'BEGIN ISOLATION LEVEL SERIALIZABLE READ WRITE'
        : 'BEGIN ISOLATION LEVEL READ COMMITTED READ WRITE');
      const permission = await client.query(
        `SELECT NOT (r.rolsuper OR r.rolbypassrls)
        AND NOT has_schema_privilege(current_user,current_schema(),'CREATE')
        AND NOT EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
          WHERE n.nspname=current_schema() AND c.relkind IN ('r','p','v','m') AND (
            has_table_privilege(current_user,c.oid,'DELETE') OR has_table_privilege(current_user,c.oid,'TRUNCATE') OR
            EXISTS(SELECT 1 FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped AND (
              (has_column_privilege(current_user,c.oid,a.attnum,'INSERT') AND NOT COALESCE(($1::jsonb->c.relname) ? a.attname,false)) OR
              (has_column_privilege(current_user,c.oid,a.attnum,'UPDATE') AND NOT(
                (c.relname='store_products' AND a.attname='version') OR
                (c.relname='api_v2_checkout_discount_rate_limits' AND a.attname IN ('bucket_start','request_count'))
              ))
            ))
          )) AS allowed FROM pg_roles r WHERE r.rolname=current_user`,
        [JSON.stringify(inserts)],
      );
      if (permission.rows[0]?.allowed !== true) throw new ServiceUnavailableException();
      const result = await task({
        query: <R extends QueryResultRow>(sql: string, values: readonly unknown[] = []) =>
          client!.query<R>(sql, [...values]),
      });
      await client.query('COMMIT');
      return result;
    } catch (error) {
      if (client)
        try {
          await client.query('ROLLBACK');
        } catch {
          discard = true;
        }
      if (error instanceof HttpException) throw error;
      const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
      if (['40001', '40P01', '23505', '55P03'].includes(String(code)))
        throw new CheckoutError('CHECKOUT_RETRY_REQUIRED');
      throw new ServiceUnavailableException();
    } finally {
      client?.release(discard);
      this.active--;
    }
  }
  async onApplicationShutdown() {
    this.closing = true;
    await this.pool?.end();
  }
}

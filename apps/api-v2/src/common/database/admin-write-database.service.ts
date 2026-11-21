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
import { AdminMutationError } from '../filters/http-errors.js';
import type { ReadExecutor } from './database.service.js';

const insertGrants = {
  audit_logs: [
    'admin_user_id',
    'action',
    'aggregate_type',
    'aggregate_id',
    'actor_subject',
    'metadata',
  ],
  settings: ['key', 'value', 'updated_by', 'updated_at'],
  discount_codes: [
    'id',
    'code',
    'discount_type',
    'discount_value',
    'max_discount_vnd',
    'min_order_vnd',
    'starts_at',
    'expires_at',
    'is_active',
    'visibility',
    'scope',
    'total_usage_limit',
    'per_customer_limit',
    'created_by',
    'updated_by',
  ],
  discount_code_scopes: ['code_id', 'product_id', 'category_id'],
  refund_requests: ['order_id', 'owner_telegram_snapshot', 'amount_vnd', 'currency'],
  refund_request_events: ['refund_request_id', 'order_id', 'action', 'actor_subject', 'metadata'],
  recovery_notifications: ['order_id', 'event', 'reason_code'],
};
const updateGrants = {
  store_products: [
    'display_name',
    'display_description',
    'sale_price_vnd',
    'version',
    'overrides_updated_at',
    'updated_at',
  ],
  settings: ['value', 'updated_by', 'updated_at'],
  discount_codes: [
    'code',
    'discount_type',
    'discount_value',
    'max_discount_vnd',
    'min_order_vnd',
    'starts_at',
    'expires_at',
    'is_active',
    'visibility',
    'scope',
    'total_usage_limit',
    'per_customer_limit',
    'revision',
    'updated_by',
    'updated_at',
  ],
  orders: ['order_resolution_state'],
};

/** Separate opt-in credential; no write grants to orders, suppliers, jobs or audit history. */
@Injectable()
export class AdminWriteDatabaseService implements OnApplicationShutdown {
  private readonly pool: ReturnType<typeof createRuntimePool> | undefined;
  private closing = false;
  private active = 0;
  constructor(@Inject(API_V2_CONFIG) config: ApiV2Config) {
    if (!config.API_V2_ADMIN_WRITES_ENABLED || !config.API_V2_ADMIN_WRITE_DATABASE_URL) return;
    const url = new URL(config.API_V2_ADMIN_WRITE_DATABASE_URL);
    url.searchParams.set(
      'options',
      `${url.searchParams.get('options') ?? ''} -c default_transaction_read_only=on -c application_name=phostore-api-v2-admin-write -c lock_timeout=${Math.min(1000, config.API_V2_DB_TIMEOUT_MS)}`.trim(),
    );
    url.searchParams.set('application_name', 'phostore-api-v2-admin-write');
    this.pool = createRuntimePool(
      { DATABASE_URL: url.toString(), APP_ENV: config.APP_ENV },
      {
        max: 1,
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
    task: (executor: ReadExecutor) => Promise<T>,
    isolation: 'READ COMMITTED' | 'SERIALIZABLE' = 'READ COMMITTED',
  ): Promise<T> {
    if (!this.pool) throw new AdminMutationError('ADMIN_WRITES_DISABLED');
    if (this.closing || this.active >= 2) throw new ServiceUnavailableException();
    this.active++;
    let client: PoolClient | undefined;
    let discard = false;
    try {
      client = await this.pool.connect();
      await client.query(`BEGIN ISOLATION LEVEL ${isolation} READ WRITE`);
      const permission = await client.query(
        `SELECT NOT (r.rolsuper OR r.rolbypassrls)
        AND NOT EXISTS (
          SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
          WHERE n.nspname=current_schema() AND c.relkind IN ('r','p','v','m') AND (
            has_table_privilege(current_user,c.oid,'TRUNCATE') OR
            (has_table_privilege(current_user,c.oid,'DELETE') AND c.relname<>'discount_code_scopes') OR EXISTS (
              SELECT 1 FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped AND (
                (has_column_privilege(current_user,c.oid,a.attnum,'UPDATE') AND NOT COALESCE(($1::jsonb->c.relname) ? a.attname,false)) OR
                (has_column_privilege(current_user,c.oid,a.attnum,'INSERT') AND NOT COALESCE(($2::jsonb->c.relname) ? a.attname,false))
              )
            )
          )
        ) AS allowed FROM pg_roles r WHERE r.rolname=current_user`,
        [JSON.stringify(updateGrants), JSON.stringify(insertGrants)],
      );
      if (permission.rows[0]?.allowed !== true) throw new ServiceUnavailableException();
      const result = await task({
        query: <R extends QueryResultRow>(sql: string, values: readonly unknown[] = []) =>
          client!.query<R>(sql, [...values]),
      });
      await client.query('COMMIT');
      return result;
    } catch (error) {
      if (client) {
        try {
          await client.query('ROLLBACK');
        } catch {
          discard = true;
        }
      }
      if (error instanceof HttpException) throw error;
      const state = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
      if (state === '23505') throw new AdminMutationError('RESOURCE_CONFLICT');
      if (state === '23503') throw new AdminMutationError('INVALID_REFERENCE');
      if (state === '40001' || state === '40P01') throw new AdminMutationError('REVISION_CONFLICT');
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

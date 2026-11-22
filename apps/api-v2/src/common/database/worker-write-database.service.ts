import {
  Inject,
  Injectable,
  ServiceUnavailableException,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { createRuntimePool } from '@sumistore/database/pool';
import type { PoolClient, QueryResultRow } from 'pg';
import { API_V2_CONFIG, type ApiV2Config } from '../config/config.js';
import { FulfillmentV2Error } from '../filters/http-errors.js';
import type { ReadExecutor } from './database.service.js';

export const workerInsertGrants = {
  api_v2_telegram_delivery_parts: ['purchase_id', 'delivery_id', 'recipient', 'part_no', 'part_kind', 'part_hash'],
  audit_logs: ['action', 'aggregate_type', 'aggregate_id', 'actor_subject', 'metadata'],
  api_v2_recovery_notifications: ['aggregate_type', 'aggregate_id', 'customer_id', 'recipient', 'event'],
  api_v2_worker_jobs: ['kind', 'dedupe_key', 'max_attempts', 'payload'],
  api_v2_worker_dead_letters: ['job_id', 'kind', 'payload', 'reason', 'attempts'],
  api_v2_worker_reconciliation: ['aggregate_type', 'aggregate_id', 'reason'],
};
export const workerUpdateGrants = {
  recovery_notifications: [
    'state', 'attempts', 'next_attempt_at', 'sent_at', 'last_error_code', 'lease_token',
    'lease_expires_at', 'recipient_telegram_snapshot', 'dispatch_started_at', 'telegram_message_id',
  ],
  api_v2_telegram_delivery_parts: [
    'state', 'attempts', 'available_at', 'lease_token', 'lease_until',
    'dispatch_started_at', 'telegram_message_id', 'last_error', 'updated_at',
  ],
  api_v2_supplier_purchases: ['updated_at'],
  api_v2_payments: ['updated_at'],
  api_v2_recovery_notifications: [
    'state', 'attempts', 'available_at', 'lease_token', 'lease_until', 'dispatch_started_at',
    'telegram_message_id', 'last_error', 'updated_at',
  ],
  api_v2_worker_leases: [
    'owner',
    'worker_id',
    'fencing_token',
    'lease_until',
    'heartbeat_at',
    'updated_at',
  ],
  api_v2_worker_jobs: [
    'status',
    'attempts',
    'available_at',
    'lease_owner',
    'fencing_token',
    'lease_until',
    'last_error',
    'updated_at',
  ],
  api_v2_worker_reconciliation: [
    'state',
    'attempt_count',
    'next_attempt_at',
    'last_error',
    'updated_at',
  ],
};

/** Separate role/pool for V2 worker state. It is never opened while the worker flag is off. */
@Injectable()
export class WorkerWriteDatabaseService implements OnApplicationShutdown {
  private readonly pool: ReturnType<typeof createRuntimePool> | undefined;
  private active = 0;
  private closing = false;

  constructor(@Inject(API_V2_CONFIG) config: ApiV2Config) {
    if (!config.API_V2_WORKER_ENABLED || !config.API_V2_WORKER_DATABASE_URL) return;
    const url = new URL(config.API_V2_WORKER_DATABASE_URL);
    url.searchParams.set('application_name', 'phostore-api-v2-worker');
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

  async transaction<T>(task: (db: ReadExecutor) => Promise<T>): Promise<T> {
    if (!this.pool) throw new FulfillmentV2Error('FULFILLMENT_DISABLED');
    if (this.closing || this.active >= 4) throw new ServiceUnavailableException();
    this.active++;
    let client: PoolClient | undefined;
    let discard = false;
    try {
      client = await this.pool.connect();
      await client.query('BEGIN ISOLATION LEVEL READ COMMITTED READ WRITE');
      const permission = await client.query(
        `SELECT NOT(r.rolsuper OR r.rolbypassrls) AND NOT has_schema_privilege(current_user,current_schema(),'CREATE')
         AND has_table_privilege(current_user,'api_v2_worker_leases','SELECT,UPDATE')
         AND has_table_privilege(current_user,'api_v2_worker_jobs','SELECT,INSERT,UPDATE')
         AND has_table_privilege(current_user,'api_v2_worker_dead_letters','SELECT,INSERT')
         AND has_table_privilege(current_user,'api_v2_worker_reconciliation','SELECT,INSERT,UPDATE') AS allowed
         FROM pg_roles r WHERE r.rolname=current_user`,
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
      if (error instanceof ServiceUnavailableException || error instanceof FulfillmentV2Error)
        throw error;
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

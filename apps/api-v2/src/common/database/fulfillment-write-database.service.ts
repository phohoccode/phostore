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
import { FulfillmentV2Error } from '../filters/http-errors.js';
import type { ReadExecutor } from './database.service.js';

export const fulfillmentInsertGrants = {
  api_v2_entitlement_claims: ['fingerprint', 'purchase_id'],
  fulfillment_entitlement_claims: ['fingerprint', 'order_id'],
  fulfillments: ['order_id', 'ciphertext', 'nonce', 'auth_tag', 'key_version',
    'owner_telegram_snapshot', 'supplier_order_code_private'],
  fulfillment_delivery_parts: ['fulfillment_id', 'part_no', 'part_kind'],
  delivery_attempts: ['fulfillment_id', 'channel', 'attempt_no', 'outcome', 'delivery_part', 'dispatch_started_at'],
  worker_jobs: ['kind', 'aggregate_id', 'dedupe_key', 'payload'],
  purchase_events: ['order_id', 'supplier_purchase_id', 'event_key', 'kind', 'previous_state',
    'next_state', 'reason_code', 'delivery_attempt_id'],
  reconciliation_cases: ['order_id', 'supplier_purchase_id', 'reason_code', 'evidence_hash'],
  api_v2_delivery_retry_requests: ['purchase_id', 'channel', 'requested_by', 'dedupe_key'],
  api_v2_website_deliveries: ['purchase_id', 'delivery_id', 'state', 'acknowledgement_ids', 'last_error'],
  api_v2_supplier_funding_reservations: [
    'purchase_id',
    'supplier_id',
    'amount_vnd',
    'balance_checked_at',
  ],
  api_v2_supplier_purchases: [
    'id',
    'payment_id',
    'checkout_intent_id',
    'customer_id',
    'supplier_id',
    'operation_key',
    'quantity',
    'unit_cost_vnd',
    'total_cost_vnd',
    'source_snapshot',
    'dispatch_token',
    'dispatched_at',
  ],
  api_v2_purchase_dispatch_fences: ['purchase_id', 'dispatch_token', 'mode', 'credential_fingerprint'],
  api_v2_fulfillment_inbox: [
    'event_key',
    'payload_hash',
    'raw_body_hash',
    'purchase_id',
    'supplier_id',
    'dispatch_token',
    'result',
    'quantity',
    'unit_cost_vnd',
    'currency',
    'provider_reference_hash',
    'provider_reference_sealed',
    'delivery_hash',
    'delivery_count',
    'ciphertext',
    'nonce',
    'auth_tag',
    'key_version',
  ],
  api_v2_fulfillment_outbox: ['id', 'purchase_id', 'dedupe_key', 'kind'],
  api_v2_fulfillment_reviews: ['event_key', 'purchase_id', 'reason'],
  api_v2_delivery_records: [
    'id',
    'purchase_id',
    'event_key',
    'delivery_hash',
    'delivery_count',
    'ciphertext',
    'nonce',
    'auth_tag',
    'key_version',
  ],
  audit_logs: ['actor_subject', 'action', 'aggregate_type', 'aggregate_id', 'metadata'],
};
export const fulfillmentUpdateGrants = {
  api_v2_worker_leases: ['updated_at'],
  api_v2_website_deliveries: ['state', 'acknowledgement_ids', 'last_error', 'updated_at'],
  supplier_read_quota: ['blocked_until', 'next_request_at'],
  api_v2_telegram_delivery_parts: ['state', 'available_at', 'last_error', 'updated_at'],
  api_v2_delivery_retry_requests: ['dispatch_state', 'notification_hash', 'notified_at'],
  api_v2_supplier_funding_reservations: ['state', 'updated_at'],
  api_v2_supplier_purchases: [
    'state',
    'needs_review',
    'dispatch_token',
    'dispatched_at',
    'confirmed_event_key',
    'provider_reference_hash',
    'poll_attempts',
    'poll_after',
    'poll_enabled',
    'updated_at',
  ],
  api_v2_fulfillment_inbox: ['processed_at', 'outcome'],
  // Needed only for PostgreSQL FOR SHARE. No payment status/amount writes.
  api_v2_payments: ['updated_at'],
  store_products: ['version'],
  // Historical artifact read locks serialize with refund and delivery decisions.
  orders: ['updated_at', 'purchase_state', 'fulfillment_state'],
  fulfillments: ['updated_at', 'state'],
  fulfillment_delivery_parts: ['state', 'attempts', 'dispatch_started_at', 'message_id', 'last_error_code'],
  delivery_attempts: ['outcome', 'error_code', 'telegram_message_id'],
  supplier_purchases: ['state', 'supplier_order_code', 'last_error_code', 'finished_at', 'lease_token', 'lease_expires_at'],
  purchase_attempts: ['outcome', 'normalized_outcome', 'supplier_order_code', 'finished_at'],
  worker_jobs: ['state', 'last_error_code', 'locked_by', 'lease_token', 'lease_expires_at', 'next_run_at', 'attempts'],
  reconciliation_cases: ['status', 'updated_at', 'action_audit', 'reason_code'],
};
/** The fulfillment writer can mutate only the allowed fulfillment columns. */
@Injectable()
export class FulfillmentWriteDatabaseService implements OnApplicationShutdown {
  private readonly pool: ReturnType<typeof createRuntimePool> | undefined;
  private active = 0;
  private closing = false;
  constructor(@Inject(API_V2_CONFIG) config: ApiV2Config) {
    if (!config.API_V2_FULFILLMENT_ENABLED || !config.API_V2_FULFILLMENT_DATABASE_URL) return;
    const url = new URL(config.API_V2_FULFILLMENT_DATABASE_URL);
    url.searchParams.set(
      'options',
      `${url.searchParams.get('options') ?? ''} -c default_transaction_read_only=on -c lock_timeout=${Math.min(1000, config.API_V2_DB_TIMEOUT_MS)}`.trim(),
    );
    url.searchParams.set('application_name', 'phostore-api-v2-fulfillment');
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
    let client: PoolClient | undefined,
      discard = false;
    try {
      client = await this.pool.connect();
      await client.query('BEGIN ISOLATION LEVEL READ COMMITTED READ WRITE');
      const p = await client.query(
        `SELECT NOT(r.rolsuper OR r.rolbypassrls) AND NOT has_schema_privilege(current_user,current_schema(),'CREATE')
        AND NOT EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
        WHERE n.nspname=current_schema() AND c.relkind IN ('r','p','v','m') AND (
          has_table_privilege(current_user,c.oid,'DELETE') OR has_table_privilege(current_user,c.oid,'TRUNCATE') OR
          EXISTS(SELECT 1 FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped AND (
            (has_column_privilege(current_user,c.oid,a.attnum,'INSERT') AND NOT COALESCE(($1::jsonb->c.relname)?a.attname,false)) OR
            (has_column_privilege(current_user,c.oid,a.attnum,'UPDATE') AND NOT COALESCE(($2::jsonb->c.relname)?a.attname,false))
          )))) AS allowed FROM pg_roles r WHERE r.rolname=current_user`,
        [JSON.stringify(fulfillmentInsertGrants), JSON.stringify(fulfillmentUpdateGrants)],
      );
      if (p.rows[0]?.allowed !== true) throw new ServiceUnavailableException();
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
      if (['40001', '40P01', '55P03', '23505'].includes(String(code)))
        throw new FulfillmentV2Error('PURCHASE_RETRY_REQUIRED');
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

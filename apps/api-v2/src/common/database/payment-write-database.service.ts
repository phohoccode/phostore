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
import { PaymentV2Error } from '../filters/http-errors.js';
import type { ReadExecutor } from './database.service.js';

export const paymentInsertGrants = {
  api_v2_website_checkout_tokens: ['payment_id', 'token'],
  api_v2_refund_requests: ['payment_id', 'customer_id', 'amount_vnd'],
  api_v2_refund_events: ['refund_request_id', 'payment_id', 'action', 'actor_subject', 'metadata'],
  api_v2_checkout_discount_reservations: ['intent_id', 'code_id', 'customer_id', 'snapshot'],
  api_v2_payments: [
    'id',
    'checkout_intent_id',
    'customer_id',
    'amount_vnd',
    'merchant_fingerprint',
    'order_code',
    'description',
    'expires_at',
    'mode',
  ],
  api_v2_payment_inbox: [
    'event_key',
    'merchant_fingerprint',
    'raw_body_hash',
    'order_code',
    'link_id',
    'receipt_hash',
    'amount_vnd',
    'currency',
    'remote_status',
    'description',
  ],
  api_v2_payment_reviews: ['event_key', 'payment_id', 'reason'],
  api_v2_payment_outbox: ['id', 'payment_id', 'dedupe_key', 'kind'],
  api_v2_payment_dispatches: ['payment_id', 'operation', 'dispatch_token'],
  api_v2_payment_instructions: ['payment_id', 'qr_payload', 'checkout_url'],
  audit_logs: ['actor_subject', 'action', 'aggregate_type', 'aggregate_id', 'metadata'],
};
export const paymentUpdateGrants = {
  api_v2_worker_leases: ['updated_at'],
  api_v2_refund_requests: [
    'status', 'revision', 'evidence_reference', 'evidence_hash', 'rejection_reason',
    'manual_refund_amount_vnd', 'manual_refund_method', 'manual_refund_transferred_at',
    'manual_refund_notes', 'manual_refund_confirmed', 'updated_at',
  ],
  discount_codes: ['revision'],
  api_v2_checkout_stock_reservations: ['expires_at', 'released_at'],
  api_v2_checkout_discount_reservations: ['state', 'updated_at'],
  api_v2_payment_dispatches: ['state', 'completed_at', 'last_error', 'lookup_attempts', 'lookup_after'],
  store_products: ['version'],
  api_v2_payments: [
    'status',
    'provider_link_id',
    'receipt_hash',
    'needs_review',
    'cancellation_state',
    'cancellation_requested_at',
    'cancellation_reason',
    'updated_at',
  ],
  api_v2_payment_inbox: ['processed_at', 'payment_id', 'result'],
};

/** The payment writer cannot change V1 payment state or approve V2 ownership. */
@Injectable()
export class PaymentWriteDatabaseService implements OnApplicationShutdown {
  private readonly pool: ReturnType<typeof createRuntimePool> | undefined;
  private active = 0;
  private closing = false;
  constructor(@Inject(API_V2_CONFIG) config: ApiV2Config) {
    if (!config.API_V2_PAYMENT_ENABLED || !config.API_V2_PAYMENT_DATABASE_URL) return;
    const url = new URL(config.API_V2_PAYMENT_DATABASE_URL);
    url.searchParams.set(
      'options',
      `${url.searchParams.get('options') ?? ''} -c default_transaction_read_only=on -c lock_timeout=${Math.min(1000, config.API_V2_DB_TIMEOUT_MS)}`.trim(),
    );
    url.searchParams.set('application_name', 'phostore-api-v2-payments');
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
    if (!this.pool) throw new PaymentV2Error('PAYMENT_DISABLED');
    if (this.closing || this.active >= 4) throw new ServiceUnavailableException();
    this.active++;
    let client: PoolClient | undefined,
      discard = false;
    try {
      client = await this.pool.connect();
      await client.query('BEGIN ISOLATION LEVEL READ COMMITTED READ WRITE');
      const permission = await client.query(
        `SELECT NOT(r.rolsuper OR r.rolbypassrls)
        AND NOT has_schema_privilege(current_user,current_schema(),'CREATE')
        AND NOT EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
          WHERE n.nspname=current_schema() AND c.relkind IN ('r','p','v','m') AND (
            has_table_privilege(current_user,c.oid,'DELETE') OR has_table_privilege(current_user,c.oid,'TRUNCATE') OR
            EXISTS(SELECT 1 FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped AND (
              (has_column_privilege(current_user,c.oid,a.attnum,'INSERT') AND NOT COALESCE(($1::jsonb->c.relname)?a.attname,false)) OR
              (has_column_privilege(current_user,c.oid,a.attnum,'UPDATE') AND NOT COALESCE(($2::jsonb->c.relname)?a.attname,false))
            ))
          )) AS allowed FROM pg_roles r WHERE r.rolname=current_user`,
        [JSON.stringify(paymentInsertGrants), JSON.stringify(paymentUpdateGrants)],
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
      if (['40001', '40P01', '55P03', '23505'].includes(String(code)))
        throw new PaymentV2Error('PAYMENT_RETRY_REQUIRED');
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

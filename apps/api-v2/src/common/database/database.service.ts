import {
  Inject,
  HttpException,
  Injectable,
  ServiceUnavailableException,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { createRuntimePool } from '@sumistore/database/pool';
import type { PoolClient, QueryResultRow } from 'pg';
import { API_V2_CONFIG, type ApiV2Config } from '../config/config.js';

export interface ReadExecutor {
  query<R extends QueryResultRow = QueryResultRow>(
    text: string,
    values?: readonly unknown[],
  ): Promise<{ rows: R[] }>;
}

@Injectable()
export class DatabaseService implements OnApplicationShutdown {
  private readonly pool: ReturnType<typeof createRuntimePool> | undefined;
  private pending: Promise<void> | undefined;
  private closing = false;
  private activeReads = 0;
  private readonly maxReads: number;

  constructor(@Inject(API_V2_CONFIG) config: ApiV2Config) {
    this.maxReads = config.API_V2_DB_POOL_MAX * 2;
    if (!config.DATABASE_URL) return;
    const url = new URL(config.DATABASE_URL);
    // Preserve an isolated test search_path, then force V2 session defaults last.
    url.searchParams.set(
      'options',
      `${url.searchParams.get('options') ?? ''} -c default_transaction_read_only=on -c application_name=phostore-api-v2`.trim(),
    );
    url.searchParams.set('application_name', 'phostore-api-v2');
    this.pool = createRuntimePool(
      { DATABASE_URL: url.toString(), APP_ENV: config.APP_ENV },
      {
        max: config.API_V2_DB_POOL_MAX,
        connectionTimeoutMillis: config.API_V2_DB_TIMEOUT_MS,
        query_timeout: config.API_V2_DB_TIMEOUT_MS,
        statement_timeout: config.API_V2_DB_TIMEOUT_MS,
        idleTimeoutMillis: 5000,
        allowExitOnIdle: true,
      },
    );
    // Never print driver errors, connection details or SQL values.
    this.pool.on('error', () => undefined);
  }

  check(): Promise<void> {
    if (!this.pool || this.closing) return Promise.reject(new ServiceUnavailableException());
    if (!this.pending)
      this.pending = this.probe()
        .catch(() => {
          throw new ServiceUnavailableException();
        })
        .finally(() => {
          this.pending = undefined;
        });
    return this.pending;
  }

  /** Each business read has a consistent, explicitly READ ONLY snapshot. */
  async read<T>(task: (reader: ReadExecutor) => Promise<T>): Promise<T> {
    if (!this.pool || this.closing) throw new ServiceUnavailableException();
    if (this.activeReads >= this.maxReads) throw new ServiceUnavailableException();
    this.activeReads++;
    let client: PoolClient | undefined;
    let discard = false;
    try {
      client = await this.pool.connect();
      await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      const permission = await client.query(`SELECT NOT (r.rolsuper OR r.rolbypassrls)
        AND NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
          WHERE n.nspname=current_schema() AND c.relkind IN ('r','p','v','m')
            AND (has_table_privilege(current_user,c.oid,'INSERT')
              OR has_table_privilege(current_user,c.oid,'UPDATE')
              OR has_any_column_privilege(current_user,c.oid,'INSERT')
              OR has_any_column_privilege(current_user,c.oid,'UPDATE')
              OR has_table_privilege(current_user,c.oid,'DELETE')
              OR has_table_privilege(current_user,c.oid,'TRUNCATE'))) AS allowed
        FROM pg_roles r WHERE r.rolname=current_user`);
      if (permission.rows[0]?.allowed !== true) throw new ServiceUnavailableException();
      const result = await task({
        query: <R extends QueryResultRow>(text: string, values: readonly unknown[] = []) =>
          client!.query<R>(text, [...values]),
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
      // Domain validation/auth errors are safe HttpExceptions; driver errors aren't.
      if (error instanceof HttpException) throw error;
      throw new ServiceUnavailableException();
    } finally {
      client?.release(discard);
      this.activeReads--;
    }
  }

  private async probe(): Promise<void> {
    const pool = this.pool!;
    const client = await pool.connect();
    let discard = false;
    try {
      await client.query('BEGIN READ ONLY');
      const mode = await client.query('SHOW transaction_read_only');
      if (mode.rows[0]?.transaction_read_only !== 'on') throw new Error('READ_ONLY_REQUIRED');
      await client.query('SELECT 1');
      await client.query('ROLLBACK');
    } catch {
      discard = true;
      throw new ServiceUnavailableException();
    } finally {
      client.release(discard);
    }
  }

  async onApplicationShutdown(): Promise<void> {
    this.closing = true;
    await this.pending?.catch(() => undefined);
    await this.pool?.end();
  }
}

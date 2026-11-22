import { createHash } from 'node:crypto';
import {
  Inject,
  Injectable,
  HttpException,
  ServiceUnavailableException,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { createRuntimePool } from '@sumistore/database/pool';
import type { PoolClient, QueryResultRow } from 'pg';
import { API_V2_CONFIG, type ApiV2Config } from '../config/config.js';
import type { ReadExecutor } from './database.service.js';

@Injectable()
export class TelegramWriteDatabaseService implements OnApplicationShutdown {
  private readonly pool: ReturnType<typeof createRuntimePool> | undefined;
  private closing = false;
  constructor(@Inject(API_V2_CONFIG) config: ApiV2Config) {
    if (!config.API_V2_TELEGRAM_DATABASE_URL) return;
    const url = new URL(config.API_V2_TELEGRAM_DATABASE_URL);
    url.searchParams.set('application_name', 'phostore-api-v2-telegram');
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
  async lockPolling(token: string, onLost: () => void): Promise<() => Promise<void>> {
    if (!this.pool || this.closing) throw new ServiceUnavailableException();
    const key = createHash('sha256')
      .update('p03:telegram:' + token)
      .digest()
      .readBigInt64BE()
      .toString();
    const client = await this.pool.connect();
    client.on('error', onLost);
    try {
      const row = (
        await client.query<{ acquired: boolean }>(
          'SELECT pg_try_advisory_lock($1::bigint) AS acquired',
          [key],
        )
      ).rows[0];
      if (!row?.acquired) throw new Error('TELEGRAM_CONSUMER_ALREADY_RUNNING');
    } catch (error) {
      client.removeListener('error', onLost);
      client.release(true);
      throw error;
    }
    return async () => {
      let discard = false;
      try {
        await client.query('SELECT pg_advisory_unlock($1::bigint)', [key]);
      } catch {
        discard = true;
      } finally {
        client.removeListener('error', onLost);
        client.release(discard);
      }
    };
  }
  async transaction<T>(task: (db: ReadExecutor) => Promise<T>, serializable = false): Promise<T> {
    if (!this.pool || this.closing) throw new ServiceUnavailableException();
    const client: PoolClient = await this.pool.connect();
    let discard = false;
    try {
      await client.query(serializable
        ? 'BEGIN ISOLATION LEVEL SERIALIZABLE READ WRITE'
        : 'BEGIN ISOLATION LEVEL READ COMMITTED READ WRITE');
      const permission = await client.query(
        `SELECT NOT(r.rolsuper OR r.rolbypassrls)
          AND has_table_privilege(current_user,'api_v2_telegram_updates','SELECT,INSERT,UPDATE')
          AND has_table_privilege(current_user,'api_v2_telegram_sessions','SELECT,INSERT,UPDATE')
          AND has_table_privilege(current_user,'api_v2_telegram_checkout_quotes','SELECT,INSERT,UPDATE')
          AND has_table_privilege(current_user,'audit_logs','INSERT') AS allowed
         FROM pg_roles r WHERE r.rolname=current_user`,
      );
      if (permission.rows[0]?.allowed !== true) throw new ServiceUnavailableException();
      const result = await task({
        query: <R extends QueryResultRow>(sql: string, values: readonly unknown[] = []) =>
          client.query<R>(sql, [...values]),
      });
      await client.query('COMMIT');
      return result;
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch {
        discard = true;
      }
      if (error instanceof HttpException) throw error;
      throw new ServiceUnavailableException();
    } finally {
      client.release(discard);
    }
  }
  async onApplicationShutdown() {
    this.closing = true;
    await this.pool?.end();
  }
}

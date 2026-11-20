import {
  Inject,
  Injectable,
  ServiceUnavailableException,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { createRuntimePool } from '@sumistore/database/pool';
import { API_V2_CONFIG, type ApiV2Config } from '../config/config.js';

@Injectable()
export class DatabaseService implements OnApplicationShutdown {
  private readonly pool: ReturnType<typeof createRuntimePool> | undefined;
  private pending: Promise<void> | undefined;
  private closing = false;

  constructor(@Inject(API_V2_CONFIG) config: ApiV2Config) {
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

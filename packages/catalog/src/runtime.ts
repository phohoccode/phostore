import { createLocalPool } from '@sumistore/database';
import { Pool } from 'pg';
import { parseEnv } from '@sumistore/config';
import { createSupplierAdapter, LiveCatalogSource } from '@sumistore/sumistore';
import { CatalogRepository } from './repository.js';
import { CatalogSync } from './sync.js';

export function createCatalogRuntime(input: NodeJS.ProcessEnv = process.env, databaseUrl?: string) {
  const env = parseEnv(input);
  const pool = databaseUrl
    ? new Pool({
        connectionString: databaseUrl,
        max: 8,
        connectionTimeoutMillis: 3000,
        query_timeout: 10000,
        statement_timeout: 10000,
      })
    : createLocalPool(input, {
        connectionTimeoutMillis: 3000,
        query_timeout: 10000,
        statement_timeout: 10000,
      });
  const repository = new CatalogRepository(pool, {
    minMarginBps: env.MIN_GROSS_MARGIN_BPS,
    maxAgeSeconds: env.SUPPLIER_DATA_MAX_AGE_SECONDS,
    lowBalanceVnd: env.SUPPLIER_LOW_BALANCE_THRESHOLD_VND,
    costIncreaseHaltBps: env.COST_INCREASE_HALT_BPS,
  });
  let sync: CatalogSync | undefined;
  let syncDisabledReason: string | null = null;
  try {
    const source = new LiveCatalogSource(createSupplierAdapter(input));
    sync = new CatalogSync(pool, source, {
      batchSize: env.CATALOG_SYNC_BATCH_SIZE,
      maxPages: env.CATALOG_SYNC_MAX_PAGES,
      timeoutMs: env.CATALOG_SYNC_TIMEOUT_MS,
      lowBalanceVnd: env.SUPPLIER_LOW_BALANCE_THRESHOLD_VND,
      maxMissingBps: env.CATALOG_MAX_MISSING_BPS,
    });
  } catch {
    syncDisabledReason = 'SUPPLIER_CONFIG_OR_CONSENT_MISSING';
  }
  return {
    pool,
    repository,
    sync,
    syncDisabledReason,
    async close() {
      await sync?.close();
      await pool.end();
    },
  };
}
export function scheduleCatalog(
  sync: CatalogSync,
  intervalSeconds: number,
  onError: (code: string) => void,
) {
  if (!Number.isInteger(intervalSeconds) || intervalSeconds < 300)
    throw new Error('Sync interval must be >=300 seconds');
  let stopped = false,
    busy = false;
  const tick = async () => {
    if (stopped || busy) return;
    busy = true;
    try {
      await sync.start({ kind: 'FULL' }, 'system:scheduler');
      await sync.drain();
      await sync.start({ kind: 'BALANCE' }, 'system:scheduler');
      await sync.drain();
    } catch {
      onError('SCHEDULED_SYNC_NOT_STARTED');
    } finally {
      busy = false;
    }
  };
  const timer = setInterval(() => {
    void tick();
  }, intervalSeconds * 1000);
  return () => {
    stopped = true;
    clearInterval(timer);
  };
}

import { createRuntimePool, type DatabaseService } from '@sumistore/database';
import { parseEnv } from '@sumistore/config';
import {
  createSupplierAdapter,
  SupplierRegistry,
  SumistoreSupplierAdapter,
  createCanbosoSupplierAdapter,
  LEGACY_SUPPLIER_ID,
  createVuaviaSupplierAdapter,
  createNghienaiSupplierAdapter,
  createLehaiSupplierAdapter,
} from '@sumistore/sumistore';
import { CatalogRepository } from './repository.js';
import { CatalogSync } from './sync.js';
import { ProductWebsiteImages } from './website-image.js';
import { SupabaseProductImageStorage } from './website-image-storage.js';
import { CanbosoDatabaseQuota, CanbosoReadService, SupplierReadError } from './canboso-read.js';
import { SupplierBalanceSync, type SupplierBalanceSource } from './supplier-balance-sync.js';
import { CanbosoSalesControl } from './canboso-sales-control.js';
import { SupplierSalesControl } from './supplier-sales-control.js';
import { SumistoreSalesControl } from './sumistore-sales-control.js';
import { VuaviaReadService } from './vuavia-read.js';
import { VuaviaSalesControl } from './vuavia-sales-control.js';
import { NghienaiReadService } from './nghienai-read.js';
import { NghienaiSalesControl } from './nghienai-sales-control.js';
import { LehaiReadService } from './lehai-read.js';
import { LehaiSalesControl } from './lehai-sales-control.js';

export function createCatalogRuntime(
  input: NodeJS.ProcessEnv = process.env,
  options: { durable?: boolean; service?: DatabaseService } = {},
) {
  const env = parseEnv(input);
  const pool = createRuntimePool(
    input,
    {
      connectionTimeoutMillis: 3000,
      query_timeout: 10000,
      statement_timeout: 10000,
    },
    options.service,
  );
  const repository = new CatalogRepository(pool, {
    minMarginBps: env.MIN_GROSS_MARGIN_BPS,
    maxAgeSeconds: env.SUPPLIER_DATA_MAX_AGE_SECONDS,
    lowBalanceVnd: env.SUPPLIER_LOW_BALANCE_THRESHOLD_VND,
    costIncreaseHaltBps: env.COST_INCREASE_HALT_BPS,
  });
  let sync: CatalogSync | undefined;
  let supplierClient: ReturnType<typeof createSupplierAdapter> | undefined;
  const supplierRegistry = new SupplierRegistry();
  const vuaviaAdapter = createVuaviaSupplierAdapter({ apiKey: env.VUAVIA_API_KEY });
  supplierRegistry.register(vuaviaAdapter);
  const vuaviaRead = new VuaviaReadService(pool, vuaviaAdapter);
  const nghienaiAdapter = createNghienaiSupplierAdapter({ apiKey: env.NGHIENAI_API_KEY });
  supplierRegistry.register(nghienaiAdapter);
  const nghienaiRead = new NghienaiReadService(
    pool,
    nghienaiAdapter,
    env.NGHIENAI_PURCHASE_ENABLED === true && env.PURCHASE_RUNTIME_MODE === 'live',
  );
  const lehaiAdapter = createLehaiSupplierAdapter({ apiKey: env.LEHAI_API_KEY });
  supplierRegistry.register(lehaiAdapter);
  const lehaiRead = new LehaiReadService(
    pool,
    lehaiAdapter,
    env.LEHAI_PURCHASE_ENABLED === true && env.PURCHASE_RUNTIME_MODE === 'live',
  );
  const canbosoReadAdapter = createCanbosoSupplierAdapter({
    buyerKey: env.CANBOSO_BUYER_API_KEY,
    readOnlyEnabled: env.CANBOSO_READ_ONLY_ENABLED,
    quotaStore: new CanbosoDatabaseQuota(pool),
    log: (entry) => console.info(JSON.stringify({ service: 'supplier-read', ...entry })),
  });
  supplierRegistry.register(canbosoReadAdapter);
  const canbosoRead = new CanbosoReadService(
    pool,
    supplierRegistry,
    canbosoReadAdapter.client.configured,
    env.CANBOSO_PURCHASE_ENABLED === true && env.PURCHASE_RUNTIME_MODE === 'live',
  );
  let syncDisabledReason: string | null = null;
  try {
    supplierClient = createSupplierAdapter(input);
    supplierRegistry.register(new SumistoreSupplierAdapter(supplierClient));
    const source = supplierRegistry.catalog(LEGACY_SUPPLIER_ID);
    sync = new CatalogSync(
      pool,
      source,
      {
        batchSize: env.CATALOG_SYNC_BATCH_SIZE,
        maxPages: env.CATALOG_SYNC_MAX_PAGES,
        timeoutMs: env.CATALOG_SYNC_TIMEOUT_MS,
        lowBalanceVnd: env.SUPPLIER_LOW_BALANCE_THRESHOLD_VND,
        maxMissingBps: env.CATALOG_MAX_MISSING_BPS,
      },
      options.durable === true,
    );
  } catch {
    syncDisabledReason = 'SUPPLIER_CONFIG_OR_CONSENT_MISSING';
  }
  const walletBalanceSource = (
    supplierId: 'canboso' | 'vuavia' | 'nghienai' | 'lehai',
    service: {
      refresh(endpoint: 'balance'): Promise<{ data: unknown }>;
      snapshot(endpoint: 'balance'): Promise<{
        is_stale: boolean;
        fetched_at: Date | string | null;
        data: unknown;
      }>;
    },
  ): SupplierBalanceSource => ({
    supplierId,
    refresh: async () => {
      let snapshot: { data: unknown };
      try {
        snapshot = await service.refresh('balance');
      } catch (error) {
        if (!(error instanceof SupplierReadError) || !error.code.endsWith('_REFRESH_COOLDOWN'))
          throw error;
        const cached = await service.snapshot('balance');
        if (cached.is_stale || !cached.fetched_at) throw error;
        snapshot = cached;
      }
      const wallet = snapshot.data as
        | { money?: { currency?: unknown; amount?: unknown } }
        | null
        | undefined;
      if (
        !wallet ||
        typeof wallet !== 'object' ||
        !wallet.money ||
        wallet.money.currency !== 'VND' ||
        typeof wallet.money.amount !== 'string' ||
        wallet.money.amount.includes('.')
      )
        throw new Error('SUPPLIER_INVALID_SCHEMA');
      const amount = Number(wallet.money.amount);
      if (!Number.isSafeInteger(amount) || amount < 0)
        throw new Error('SUPPLIER_INVALID_SCHEMA');
      return amount;
    },
  });

  const balanceSources: SupplierBalanceSource[] = [];
  for (const supplierId of supplierRegistry.enabledIds()) {
    if (supplierId === 'canboso') {
      balanceSources.push(walletBalanceSource('canboso', canbosoRead));
      continue;
    }
    if (supplierId === 'vuavia') {
      balanceSources.push(walletBalanceSource('vuavia', vuaviaRead));
      continue;
    }
    if (supplierId === 'nghienai') {
      balanceSources.push(walletBalanceSource('nghienai', nghienaiRead));
      continue;
    }
    if (supplierId === 'lehai') {
      balanceSources.push(walletBalanceSource('lehai', lehaiRead));
      continue;
    }
    balanceSources.push({
      supplierId,
      refresh: () => supplierRegistry.catalog(supplierId).balance(),
    });
  }
  const balanceSync = new SupplierBalanceSync(
    pool,
    balanceSources,
    env.SUPPLIER_LOW_BALANCE_THRESHOLD_VND,
  );
  const salesOptions = {
    allowZeroBalance: env.SUPPLIER_BALANCE_PREFLIGHT_ENABLED === true,
  };
  const canbosoSales = new CanbosoSalesControl(
    pool,
    canbosoRead,
    env.CANBOSO_PURCHASE_ENABLED === true && env.PURCHASE_RUNTIME_MODE === 'live',
    salesOptions,
  );
  const nghienaiSales = new NghienaiSalesControl(
    pool,
    nghienaiRead,
    env.NGHIENAI_PURCHASE_ENABLED === true && env.PURCHASE_RUNTIME_MODE === 'live',
    salesOptions,
  );
  const lehaiSales = new LehaiSalesControl(
    pool,
    lehaiRead,
    env.LEHAI_PURCHASE_ENABLED === true && env.PURCHASE_RUNTIME_MODE === 'live',
    salesOptions,
  );
  const supplierSales = new SupplierSalesControl([
    [
      'sumistore',
      new SumistoreSalesControl(
        pool,
        env.PURCHASE_RUNTIME_MODE === 'live',
        supplierClient ? () => supplierRegistry.catalog('sumistore').balance() : undefined,
        salesOptions,
      ),
    ],
    ['canboso', canbosoSales],
    [
      'vuavia',
      new VuaviaSalesControl(
        pool,
        vuaviaRead,
        env.PURCHASE_RUNTIME_MODE === 'live' && env.PAYMENT_RUNTIME_MODE === 'live',
        salesOptions,
      ),
    ],
    ['nghienai', nghienaiSales],
    ['lehai', lehaiSales],
  ]);
  return {
    pool,
    repository,
    images: new ProductWebsiteImages(pool, new SupabaseProductImageStorage(input), input),
    sync,
    supplierClient,
    supplierRegistry,
    vuaviaRead,
    nghienaiRead,
    lehaiRead,
    canbosoReadAdapter,
    canbosoRead,
    balanceSync,
    canbosoSales,
    nghienaiSales,
    lehaiSales,
    supplierSales,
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

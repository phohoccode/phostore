import assert from 'node:assert/strict';
import test from 'node:test';
import type {
  CatalogSupplierHealth,
  CatalogSupplierSyncResult,
  CatalogSyncRunDto,
} from '@sumistore/contracts';
import { syncCatalogSuppliers, syncCatalogProductStock } from './catalog-supplier-sync';
import { friendlyError } from './admin-feedback';

const snapshot: CatalogSupplierSyncResult = {
  supplierId: 'canboso',
  mode: 'SNAPSHOT',
  snapshot: {
    supplier_id: 'canboso',
    fetched_at: '2026-11-16T00:00:00Z',
    last_attempt_at: '2026-11-16T00:00:00Z',
    is_stale: false,
    error_code: null,
    data: [],
  },
};
const run: CatalogSyncRunDto = {
  id: 'run-1',
  kind: 'FULL',
  status: 'SUCCEEDED',
  startedAt: '',
  completedAt: '',
  pages: 1,
  productsSeen: 10,
  productsWritten: 10,
  categoriesSeen: 0,
  unavailableCount: 0,
  errorCode: null,
  durationMs: 1,
};

test('supplier sync polls RUN only and preserves snapshot success when the other source fails', async () => {
  const called: string[] = [];
  let reads = 0;
  const results = await syncCatalogSuppliers({
    provider: {
      async syncCatalogSupplier(id) {
        called.push(id);
        if (id === 'canboso') return snapshot;
        return { supplierId: 'sumistore', mode: 'RUN', id: 'run-1', status: 'RUNNING' };
      },
      async getCatalogSyncRun(id) {
        reads++;
        assert.equal(id, 'run-1');
        return { ...run, status: 'FAILED' };
      },
    },
    suppliers: ['sumistore', 'canboso'],
    health: {},
    signal: new AbortController().signal,
    onProgress() {},
  });
  assert.deepEqual(called, ['sumistore', 'canboso']);
  assert.equal(reads, 1);
  assert.deepEqual(
    results.map((r) => r.ok),
    [false, true],
  );
});

test('cooldown/unconfigured source does not block a configured source', async () => {
  for (const state of [
    { configured: false },
    { refreshAvailableAt: new Date(Date.now() + 60000).toISOString() },
  ]) {
    const called: string[] = [];
    const results = await syncCatalogSuppliers({
      provider: {
        async syncCatalogSupplier(id) {
          called.push(id);
          return { supplierId: 'sumistore', mode: 'RUN', id: 'run-1', status: 'RUNNING' };
        },
        async getCatalogSyncRun() {
          return run;
        },
      },
      suppliers: ['canboso', 'sumistore'],
      health: {
        canboso: {
          supplierId: 'canboso',
          configured: true,
          freshness: 'UNKNOWN',
          fetchedAt: null,
          lastAttemptAt: null,
          refreshAvailableAt: null,
          errorCode: null,
          ...state,
        } as CatalogSupplierHealth,
      },
      signal: new AbortController().signal,
      onProgress() {},
    });
    assert.deepEqual(called, ['sumistore']);
    assert.deepEqual(
      results.map((r) => r.ok),
      [false, true],
    );
  }
});

test('stale or failed snapshots are not reported as successful syncs', async () => {
  const results = await syncCatalogSuppliers({
    provider: {
      async syncCatalogSupplier() {
        return {
          ...snapshot,
          snapshot: { ...snapshot.snapshot, is_stale: true, error_code: 'CANBOSO_AUTH_FAILED' },
        };
      },
      async getCatalogSyncRun() {
        throw new Error('SNAPSHOT must not poll');
      },
    },
    suppliers: ['canboso'],
    health: {},
    signal: new AbortController().signal,
    onProgress() {},
  });
  assert.equal(results[0].ok, false);
});

test('unknown registry suppliers use a generic snapshot error without being labeled as CanBoSo', async () => {
  const results = await syncCatalogSuppliers({
    provider: {
      async syncCatalogSupplier() {
        return {
          supplierId: 'fourth_source',
          mode: 'SNAPSHOT' as const,
          snapshot: {
            ...snapshot.snapshot,
            supplier_id: 'fourth_source',
            error_code: null,
            fetched_at: null,
          },
        };
      },
      async getCatalogSyncRun() {
        throw new Error('SNAPSHOT must not poll');
      },
    },
    suppliers: ['fourth_source'],
    health: {},
    signal: new AbortController().signal,
    onProgress() {},
  });
  assert.equal(results[0]!.ok, false);
  if (!results[0]!.ok)
    assert.equal((results[0]!.error as { code?: string }).code, 'SUPPLIER_SNAPSHOT_NOT_AVAILABLE');
});

test('aborting sync prevents a late successful result', async () => {
  const controller = new AbortController();
  await assert.rejects(
    syncCatalogSuppliers({
      provider: {
        async syncCatalogSupplier() {
          controller.abort();
          return snapshot;
        },
        async getCatalogSyncRun() {
          return run;
        },
      },
      suppliers: ['canboso'],
      health: {},
      signal: controller.signal,
      onProgress() {},
    }),
    { name: 'AbortError' },
  );
});

test('stock refresh sends new suppliers through their registry operation, never the SumiStore product endpoint', async () => {
  const calls: string[] = [];
  const provider = {
    async syncCatalogSupplier(id: string) {
      calls.push(id);
      return { ...snapshot, supplierId: id, snapshot: { ...snapshot.snapshot, supplier_id: id } };
    },
    async triggerCatalogSync() {
      throw new Error('legacy product sync must not be called');
    },
    async getCatalogSyncRun() {
      throw new Error('snapshots must not poll');
    },
  };
  for (const supplierId of ['canboso', 'vuavia', 'fourth_source']) {
    await syncCatalogProductStock({
      provider,
      product: { supplierId },
      health: {},
      signal: new AbortController().signal,
    });
  }
  assert.deepEqual(calls, ['canboso', 'vuavia', 'fourth_source']);
});

test('legacy product sync is available only to explicit SumiStore products with an external ID', async () => {
  const calls: unknown[] = [];
  const provider = {
    async syncCatalogSupplier() {
      throw new Error('unexpected generic sync');
    },
    async triggerCatalogSync(input: unknown) {
      calls.push(input);
      return { id: 'run-1', status: 'RUNNING' as const };
    },
    async getCatalogSyncRun(id: string) {
      calls.push(id);
      return run;
    },
  };
  await syncCatalogProductStock({
    provider,
    product: {
      supplierId: 'sumistore',
      supplier: { externalId: 'external-123', title: '', description: null, active: true },
    },
    health: {},
    signal: new AbortController().signal,
  });
  assert.deepEqual(calls, [{ kind: 'PRODUCT', productId: 'external-123' }, 'run-1']);
  for (const supplierId of [undefined, '', '../fourth']) {
    await assert.rejects(
      syncCatalogProductStock({
        provider,
        product: { supplierId },
        health: {},
        signal: new AbortController().signal,
      }),
      { code: 'PRODUCT_SUPPLIER_MISSING' },
    );
  }
  await assert.rejects(
    syncCatalogProductStock({
      provider,
      product: { supplierId: 'sumistore' },
      health: {},
      signal: new AbortController().signal,
    }),
    { code: 'PRODUCT_SUPPLIER_ID_MISSING' },
  );
  assert.equal(calls.length, 2);
});

test('supplier responses cannot report success for another registry source', async () => {
  const results = await syncCatalogSuppliers({
    provider: {
      async syncCatalogSupplier() {
        return snapshot;
      },
      async getCatalogSyncRun() {
        throw new Error('must not poll');
      },
    },
    suppliers: ['fourth_source'],
    health: {},
    signal: new AbortController().signal,
    onProgress() {},
  });
  assert.equal(results[0].ok, false);
  if (!results[0].ok)
    assert.equal((results[0].error as { code: string }).code, 'SUPPLIER_SYNC_INVALID_RESPONSE');
});

test('catalog snapshot feedback describes products instead of the wallet for all suppliers', () => {
  for (const code of [
    'CANBOSO_SNAPSHOT_NOT_AVAILABLE',
    'VUAVIA_SNAPSHOT_NOT_AVAILABLE',
    'SUPPLIER_SNAPSHOT_NOT_AVAILABLE',
  ]) {
    const message = friendlyError({ code }, 'catalogSync');
    assert.match(message, /danh mục/);
    assert.doesNotMatch(message, /số dư|CanBoSo|SumiStore|Vuavia/);
  }
});

import assert from 'node:assert/strict';
import test from 'node:test';
import type {
  CatalogSupplierHealth,
  CatalogSupplierSyncResult,
  CatalogSyncRunDto,
} from '@sumistore/contracts';
import { syncCatalogSuppliers } from './catalog-supplier-sync';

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

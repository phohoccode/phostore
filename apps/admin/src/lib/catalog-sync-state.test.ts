import assert from 'node:assert/strict';
import test from 'node:test';
import type { CatalogSupplierHealth, CatalogSyncRunDto } from '@sumistore/contracts';
import {
  catalogSyncSuppliersForScope,
  readCatalogSyncHealth,
  catalogSyncProgressMessage,
  summarizeCatalogSync,
} from './catalog-sync-state';

test('registry resolution deduplicates IDs, propagates aborts and rejects an empty registry', async () => {
  const signal = new AbortController().signal;
  assert.deepEqual(
    await catalogSyncSuppliersForScope(
      {
        async getCatalogSupplierIds(options) {
          assert.equal(options?.signal, signal);
          return ['fourth', 'fourth', 'vuavia'];
        },
      },
      'ALL',
      signal,
    ),
    ['fourth', 'vuavia'],
  );
  await assert.rejects(
    catalogSyncSuppliersForScope(
      {
        async getCatalogSupplierIds() {
          return [];
        },
      },
      'ALL',
    ),
    { code: 'SUPPLIER_REGISTRY_EMPTY' },
  );
  const controller = new AbortController();
  await assert.rejects(
    catalogSyncSuppliersForScope(
      {
        async getCatalogSupplierIds() {
          controller.abort();
          return ['fourth'];
        },
      },
      'ALL',
      controller.signal,
    ),
    { name: 'AbortError' },
  );
});

test('progress and partial results preserve the fourth supplier identity and all-failed/empty results cannot be success', () => {
  assert.match(
    catalogSyncProgressMessage('fourth', { pages: 2, productsSeen: 40 } as CatalogSyncRunDto),
    /Nguồn hàng \(fourth\): Trang 2, 40 sản phẩm/,
  );
  const summary = summarizeCatalogSync([
    { supplierId: 'fourth', ok: true },
    { supplierId: 'vuavia', ok: false, error: { code: 'SYNC_FAILED' } },
  ]);
  assert.equal(summary.status, 'stale');
  assert.match(summary.message, /Đã đồng bộ: Nguồn hàng \(fourth\)/);
  assert.match(summary.message, /Vuavia:/);
  assert.doesNotMatch(summary.message, /SumiStore|CanBoSo/);
  assert.equal(
    summarizeCatalogSync([{ supplierId: 'fourth', ok: false, error: { code: 'SYNC_FAILED' } }])
      .status,
    'failed',
  );
  assert.equal(summarizeCatalogSync([]).status, 'failed');
});

test('health aggregation keeps partial metadata and rejects mismatched supplier identity', async () => {
  const health: CatalogSupplierHealth = {
    supplierId: 'fourth',
    configured: true,
    freshness: 'FRESH',
    fetchedAt: '2026-11-20T00:00:00Z',
    lastAttemptAt: null,
    refreshAvailableAt: null,
    errorCode: null,
  };
  const result = await readCatalogSyncHealth(
    {
      async getCatalogSupplierIds() {
        return ['fourth', 'broken', 'wrong'];
      },
      async getCatalogSupplierHealth(id) {
        if (id === 'broken') throw new Error('unavailable');
        return health;
      },
    },
    'ALL',
  );
  assert.deepEqual(Object.keys(result.healthMap), ['fourth']);
  assert.equal(result.errors.length, 2);
  assert.equal(result.summary.status, 'failed');
  assert.equal(result.summary.lastSyncedAt, health.fetchedAt);
});

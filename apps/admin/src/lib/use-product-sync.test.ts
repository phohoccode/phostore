import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import type { CatalogSupplierHealth, CatalogSupplierSyncResult } from '@sumistore/contracts';
import { AdminApiError } from './admin-errors';
import { useProductSync } from './use-product-sync';
import type { CatalogSyncScope } from './catalog-sync-state';

type Options = Parameters<typeof useProductSync>[0];
const health = (supplierId: string): CatalogSupplierHealth => ({
  supplierId,
  configured: true,
  freshness: 'FRESH',
  fetchedAt: '2026-11-20T00:00:00Z',
  lastAttemptAt: null,
  refreshAvailableAt: null,
  errorCode: null,
});
const snapshot = (supplierId: string): CatalogSupplierSyncResult => ({
  supplierId,
  mode: 'SNAPSHOT',
  snapshot: {
    supplier_id: supplierId,
    fetched_at: '2026-11-20T00:00:00Z',
    last_attempt_at: null,
    is_stale: false,
    error_code: null,
    data: [],
  },
});
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

async function harness(
  provider: Partial<Options['dataProvider']> = {},
  scope: CatalogSyncScope = 'ALL',
) {
  let value!: ReturnType<typeof useProductSync>;
  const events: { kind: string; message?: string; id?: string }[] = [];
  const authErrors: unknown[] = [];
  let sequence = 0;
  const options: Omit<Options, 'supplierFilter'> = {
    ready: true,
    products: [],
    dataProvider: {
      async getCatalogSupplierIds() {
        return ['fourth'];
      },
      async getCatalogSupplierHealth(id) {
        return health(id);
      },
      async syncCatalogSupplier(id) {
        return snapshot(id);
      },
      async getCatalogSyncRun() {
        throw new Error('snapshot must not poll');
      },
      async triggerCatalogSync() {
        throw new Error('fourth source must never use legacy sync');
      },
      ...provider,
    },
    handleAuthError(error) {
      authErrors.push(error);
      return false;
    },
    notifications: {
      pending() {
        const id = `pending-${++sequence}`;
        events.push({ kind: 'pending', id });
        return id;
      },
      success(_action, message, id) {
        events.push({ kind: 'success', message, id });
        return id ?? '';
      },
      error(_error, _action, id) {
        events.push({ kind: 'error', id });
        return id ?? '';
      },
      warning(_title, message) {
        events.push({ kind: 'warning', message });
        return '';
      },
      dismiss(id) {
        events.push({ kind: 'dismiss', id });
      },
      info(_title, message) {
        events.push({ kind: 'info', message });
        return '';
      },
      notify() {
        return '';
      },
    },
    async fetchProducts() {
      return undefined;
    },
    async refreshCategories() {},
    async refreshProductStats() {
      return null;
    },
    async refreshBadges() {},
  };
  function Harness({ scope }: { scope: CatalogSyncScope }) {
    value = useProductSync({ ...options, supplierFilter: scope });
    return null;
  }
  let renderer!: ReactTestRenderer;
  await act(async () => {
    renderer = create(React.createElement(Harness, { scope }));
  });
  return {
    get value() {
      return value;
    },
    events,
    authErrors,
    async scope(scope: CatalogSyncScope) {
      await act(async () => {
        renderer.update(React.createElement(Harness, { scope }));
      });
    },
    async close() {
      await act(async () => {
        renderer.unmount();
      });
    },
  };
}

test('registry failure is handled by health/sync and releases the lock so a fourth source can retry', async () => {
  let fail = true;
  const error = new AdminApiError('', 503, 'BACKEND_UNAVAILABLE');
  const h = await harness({
    async getCatalogSupplierIds() {
      if (fail) throw error;
      return ['fourth'];
    },
  });
  try {
    assert.equal(h.value.syncInfo.status, 'failed');
    assert.equal(h.authErrors[0], error);
    await act(async () => {
      await h.value.handleTriggerSync();
    });
    assert.equal(h.value.isSyncing, false);
    assert.equal(h.value.syncInfo.status, 'failed');
    assert.equal(h.events.filter((e) => e.kind === 'error').length, 1);
    fail = false;
    await act(async () => {
      await h.value.handleTriggerSync();
    });
    assert.equal(h.value.isSyncing, false);
    assert.equal(h.value.syncInfo.status, 'success');
    const message = h.events.find((e) => e.kind === 'success')!.message!;
    assert.match(message, /Nguồn hàng \(fourth\)/);
    assert.doesNotMatch(message, /SumiStore|CanBoSo/);
  } finally {
    await h.close();
  }
});

test('scope changes abort registry reads and dismiss their toast; late completion cannot release a newer sync', async () => {
  const oldRegistry = deferred<string[]>();
  const currentSync = deferred<CatalogSupplierSyncResult>();
  let registryCalls = 0;
  let oldSignal: AbortSignal | undefined;
  let currentSignal: AbortSignal | undefined;
  const synced: string[] = [];
  const h = await harness({
    async getCatalogSupplierIds(options) {
      if (++registryCalls === 1) return ['sumistore'];
      oldSignal = options?.signal;
      return oldRegistry.promise;
    },
    async syncCatalogSupplier(id, options) {
      synced.push(id);
      currentSignal = options?.signal;
      return currentSync.promise;
    },
  });
  try {
    let oldRequest!: Promise<void>;
    await act(async () => {
      oldRequest = h.value.handleTriggerSync();
    });
    await h.scope('fourth');
    assert.equal(oldSignal?.aborted, true);
    assert.ok(h.events.some((e) => e.kind === 'dismiss' && e.id === 'pending-1'));
    let newRequest!: Promise<void>;
    await act(async () => {
      newRequest = h.value.handleTriggerSync();
    });
    await act(async () => {
      oldRegistry.resolve(['sumistore']);
      await oldRequest;
    });
    assert.equal(h.value.isSyncing, true);
    assert.equal(currentSignal?.aborted, false);
    assert.deepEqual(synced, ['fourth']);
    await act(async () => {
      currentSync.resolve(snapshot('fourth'));
      await newRequest;
    });
    assert.equal(h.value.isSyncing, false);
    assert.equal(h.events.filter((e) => e.kind === 'success').length, 1);
  } finally {
    await h.close();
  }
});

test('duplicate clicks do not POST twice and unmount cancels pending sync without a late success toast', async () => {
  const pending = deferred<CatalogSupplierSyncResult>();
  let calls = 0;
  let signal: AbortSignal | undefined;
  const h = await harness(
    {
      async syncCatalogSupplier(_id, options) {
        calls++;
        signal = options?.signal;
        return pending.promise;
      },
    },
    'fourth',
  );
  let request!: Promise<void>;
  await act(async () => {
    request = h.value.handleTriggerSync();
    await h.value.handleTriggerSync();
  });
  assert.equal(calls, 1);
  await h.close();
  assert.equal(signal?.aborted, true);
  assert.ok(h.events.some((event) => event.kind === 'dismiss'));
  pending.resolve(snapshot('fourth'));
  await request;
  assert.equal(h.events.filter((e) => e.kind === 'success').length, 0);
});

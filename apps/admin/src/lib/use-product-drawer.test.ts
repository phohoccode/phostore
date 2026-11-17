import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import type { AdminProduct } from '@/types/dashboard-view';
import { useProductDrawer } from './use-product-drawer';

function product(id: string): AdminProduct {
  return {
    id,
    title: id,
    categoryName: 'Test',
    salePriceVnd: 100,
    supplierCostVnd: 50,
    availableStock: 1,
    stockStatus: 'IN_STOCK',
    effectiveSellable: true,
    supplierAvailability: undefined,
    warnings: [],
    status: 'ACTIVE',
    isPublished: true,
    lastSyncedAt: null,
    customTitle: id,
    description: undefined,
    isPriceConfigured: true,
    supplierPriceChangeNote: null,
    marginWarning: null,
    version: 1,
    websiteImageUrl: null,
    supplier: undefined,
    supplierId: 'sumistore',
    productType: 'normal',
    purchaseRequirements: null,
    usageInstructions: null,
    warrantyPolicy: null,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

test('drawer ignores a stale A response after switching to B', async () => {
  let value!: ReturnType<typeof useProductDrawer>;
  const a = deferred<unknown>();
  const provider = {
    getCatalogProduct: (id: string) => (id === 'a' ? a.promise : Promise.resolve({ id: 'b' })),
  };
  function Harness() {
    value = useProductDrawer({
      dataProvider: provider as never,
      handleAuthError: () => false,
      setProducts: () => undefined,
    });
    return null;
  }
  let renderer!: ReactTestRenderer;
  await act(async () => {
    renderer = create(React.createElement(Harness));
  });
  await act(async () => {
    value.openEditDrawer(product('a'));
  });
  const requestA = value.refetchLatest();
  await act(async () => {
    value.openEditDrawer(product('b'));
    a.resolve({ id: 'a' });
    await requestA;
  });
  assert.equal(value.selectedProduct?.id, 'b');
  renderer.unmount();
});

test('drawer aborts pending request when closed', async () => {
  let value!: ReturnType<typeof useProductDrawer>;
  let observedSignal: AbortSignal | undefined;
  const pending = deferred<unknown>();
  const provider = {
    getCatalogProduct: (_id: string, options?: { signal?: AbortSignal }) => {
      observedSignal = options?.signal;
      return pending.promise;
    },
  };
  function Harness() {
    value = useProductDrawer({
      dataProvider: provider as never,
      handleAuthError: () => false,
      setProducts: () => undefined,
    });
    return null;
  }
  let renderer!: ReactTestRenderer;
  await act(async () => {
    renderer = create(React.createElement(Harness));
  });
  await act(async () => {
    value.openEditDrawer(product('a'));
  });
  const request = value.refetchLatest();
  value.closeDrawer();
  assert.equal(observedSignal?.aborted, true);
  pending.resolve({ id: 'a' });
  await act(async () => { await request; });
  assert.equal(value.selectedProduct, null);
  renderer.unmount();
});

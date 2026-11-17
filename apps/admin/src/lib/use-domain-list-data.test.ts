import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { useOrdersData } from './use-orders-data';
import { useOrderResolutionsData } from './use-order-resolutions-data';
import { useFulfillmentData } from './use-fulfillment-data';
import {
  ordersQueryCache,
  resolutionsQueryCache,
  fulfillmentQueryCache,
  createQueryKey,
} from './query-cache';
import type { AdminDataProvider } from './admin-data-provider';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

test('orders do not fetch while inactive and ignore completion after tab change', async () => {
  ordersQueryCache.clear();
  const pending = deferred<Awaited<ReturnType<AdminDataProvider['getOrders']>>>();
  let calls = 0;
  let signal: AbortSignal | undefined;
  const provider = {
    getOrders: async (_query: unknown, options?: { signal?: AbortSignal }) => {
      calls++;
      signal = options?.signal;
      return pending.promise;
    },
  };
  let value!: ReturnType<typeof useOrdersData>;
  const auth = () => false;
  const badges = () => {};
  function Harness({ enabled }: { enabled: boolean }) {
    value = useOrdersData({
      enabled,
      dataProvider: provider,
      handleAuthError: auth,
      updateBadges: badges,
      page: 1,
      limit: 25,
      status: 'ALL',
      channel: 'ALL',
      dateField: 'createdAt',
      search: '',
      sort: 'createdAt',
      direction: 'desc',
    });
    return null;
  }
  let renderer!: ReactTestRenderer;
  await act(async () => {
    renderer = create(React.createElement(Harness, { enabled: false }));
  });
  try {
    assert.equal(calls, 0);
    await act(async () => {
      renderer.update(React.createElement(Harness, { enabled: true }));
    });
    assert.equal(calls, 1);
    await act(async () => {
      renderer.update(React.createElement(Harness, { enabled: false }));
    });
    assert.equal(signal?.aborted, true);
    await act(async () => {
      pending.resolve({ items: [], page: 1, limit: 25, total: 999 });
    });
    assert.equal(value.totalCount, 0);
  } finally {
    act(() => renderer.unmount());
    ordersQueryCache.clear();
  }
});

test('resolution count cannot overwrite tab results; cache is isolated by channel', async () => {
  resolutionsQueryCache.clear();
  const count = deferred<Awaited<ReturnType<AdminDataProvider['getOrderResolutions']>>>();
  let countSignal: AbortSignal | undefined;
  let listCalls = 0;
  const provider: Pick<AdminDataProvider, 'getOrderResolutions'> = {
    getOrderResolutions: async (query, request) => {
      if (query?.limit === 1) {
        countSignal = request?.signal;
        return count.promise;
      }
      listCalls++;
      return { items: [], page: 1, limit: 25, total: query?.channel === 'WEBSITE' ? 4 : 8 };
    },
  };
  const auth = () => false;
  let value!: ReturnType<typeof useOrderResolutionsData>;
  function Harness(props: { tab: 'orders' | 'resolutions'; channel: 'WEBSITE' | 'TELEGRAM_QR' }) {
    value = useOrderResolutionsData({
      dataProvider: provider,
      handleAuthError: auth,
      activeTab: props.tab,
      resolutionPage: 1,
      limit: 25,
      selectedResolutionStatus: 'ALL',
      isOverdueOnly: false,
      selectedChannel: props.channel,
    });
    return null;
  }
  let renderer!: ReactTestRenderer;
  await act(async () => {
    renderer = create(React.createElement(Harness, { tab: 'orders', channel: 'WEBSITE' }));
  });
  try {
    await act(async () => {
      renderer.update(React.createElement(Harness, { tab: 'resolutions', channel: 'WEBSITE' }));
    });
    assert.equal(countSignal?.aborted, true);
    await act(async () => {
      count.resolve({ items: [], page: 1, limit: 1, total: 999 });
    });
    assert.equal(value.resolutionTotalCount, 4);
    await act(async () => {
      renderer.update(React.createElement(Harness, { tab: 'resolutions', channel: 'TELEGRAM_QR' }));
    });
    assert.equal(value.resolutionTotalCount, 8);
    await act(async () => {
      renderer.update(React.createElement(Harness, { tab: 'resolutions', channel: 'WEBSITE' }));
    });
    assert.equal(value.resolutionTotalCount, 4);
    assert.equal(listCalls, 2);
  } finally {
    act(() => renderer.unmount());
    resolutionsQueryCache.clear();
  }
});

test('fulfillment cached mount loads metrics/health and forwards reconciliation channel', async () => {
  fulfillmentQueryCache.clear();
  const key = createQueryKey('fulfillment', {
    tab: 'reconciliation',
    status: undefined,
    channel: 'WEBSITE',
    search: undefined,
    page: 1,
    limit: 15,
  });
  fulfillmentQueryCache.set(key, [], 6);
  let calls = 0;
  const provider: Parameters<typeof useFulfillmentData>[0]['dataProvider'] = {
    getFulfillments: async () => {
      throw new Error('Wrong endpoint');
    },
    getFulfillmentReconciliation: async (query) => {
      calls++;
      assert.equal(query?.channel, 'WEBSITE');
      return { items: [], page: 1, limit: 15, total: 7 };
    },
    getFulfillmentMetrics: async () => ({
      mode: 'TEST',
      purchasedCount: 1,
      deliveredCount: 1,
      reviewCount: 2,
      deliveryFailureCount: 0,
    }),
    getFulfillmentHealth: async () => ({
      mode: 'TEST',
      livePurchaseEnabled: false,
      purchaseQueued: 0,
      purchaseReconciling: 0,
      deliveryQueued: 0,
      deliveryUncertain: 0,
      lastEventAt: null,
    }),
  };
  const auth = () => false;
  const badges = () => {};
  let value!: ReturnType<typeof useFulfillmentData>;
  function Harness() {
    value = useFulfillmentData({
      dataProvider: provider,
      handleAuthError: auth,
      updateBadges: badges,
      activeTab: 'reconciliation',
      statusFilter: 'ALL',
      channelFilter: 'WEBSITE',
      search: '',
      page: 1,
      pageSize: 15,
    });
    return null;
  }
  let renderer!: ReactTestRenderer;
  await act(async () => {
    renderer = create(React.createElement(Harness));
  });
  try {
    assert.equal(value.metrics?.reviewCount, 2);
    assert.equal(value.health?.mode, 'TEST');
    assert.equal(value.totalCount, 7);
    await act(async () => {
      await value.fetchFulfillments();
    });
    assert.equal(calls, 1);
    await act(async () => {
      await value.fetchFulfillments(undefined, { forceRefresh: true });
    });
    assert.equal(calls, 2);
  } finally {
    act(() => renderer.unmount());
    fulfillmentQueryCache.clear();
  }
});

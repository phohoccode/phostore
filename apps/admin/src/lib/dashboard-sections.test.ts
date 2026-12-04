import test from 'node:test';
import assert from 'node:assert/strict';
import { loadDashboardSections } from './dashboard-sections';
import type { AdminOverview } from '@/types/dashboard-view';

type Provider = Parameters<typeof loadDashboardSections>[0];
type Handlers = Parameters<typeof loadDashboardSections>[1];
const overview: AdminOverview = {
  ordersToday: 0,
  paidOrdersToday: 0,
  deliveredOrdersToday: 0,
  attentionOrders: 0,
  revenueVnd: 0,
  supplierCostVnd: null,
  grossProfitVnd: null,
  supplierBalanceVnd: null,
  supplierBalanceCheckedAt: null,
  isLowBalance: null,
  botHealth: 'UNKNOWN',
  dataUpdatedAt: '2026-11-20T00:00:00Z',
};
const stats = {
  total: 0,
  active: 0,
  disabled: 0,
  inStock: 0,
  outOfStock: 0,
  unpriced: 0,
  attention: 0,
};
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
function provider(overrides: Partial<Provider> = {}): Provider {
  const unavailable = async (): Promise<never> => {
    throw new Error('isolated-unavailable');
  };
  return {
    getOverview: async () => overview,
    getOrders: async () => ({ items: [], page: 1, limit: 5, total: 0 }),
    getPaymentHealth: unavailable,
    getFulfillmentHealth: unavailable,
    getCatalogProductStats: async () => stats,
    getSupplierWallet: unavailable,
    getCanbosoBalance: unavailable,
    getVuaviaBalance: unavailable,
    getNghienaiBalance: unavailable,
    getLehaiBalance: unavailable,
    ...overrides,
  };
}
function handlers(controller: AbortController) {
  const events: string[] = [];
  const errors: Array<{ section: string; error: unknown }> = [];
  const options: Handlers = {
    signal: controller.signal,
    overview: () => {
      events.push('overview');
    },
    orders: () => {
      events.push('orders');
    },
    paymentHealth: () => {
      events.push('payment');
    },
    fulfillmentHealth: () => {
      events.push('fulfillment');
    },
    catalogStats: () => {
      events.push('stats');
    },
    wallets: () => {
      events.push('wallets');
    },
    error: (section, error) => {
      errors.push({ section, error });
    },
  };
  return { events, errors, options };
}

test('KPI and orders are delivered before a slow optional stats query; all requests start in parallel', async () => {
  const slow = deferred<typeof stats>();
  const ready = deferred<void>();
  let startedStats = false;
  const calls = handlers(new AbortController());
  calls.options.overview = () => {
    calls.events.push('overview');
    ready.resolve();
  };
  const finished = loadDashboardSections(
    provider({
      getCatalogProductStats: async () => {
        startedStats = true;
        return slow.promise;
      },
    }),
    calls.options,
  );
  await ready.promise;
  assert.equal(startedStats, true);
  assert.ok(calls.events.includes('overview'));
  assert.ok(calls.events.includes('orders'));
  assert.ok(!calls.events.includes('stats'));
  slow.resolve(stats);
  await finished;
  assert.ok(calls.events.includes('stats'));
});

test('orders/optional failures remain scoped and auth errors are reported instead of swallowed', async () => {
  const auth = new Error('ADMIN_AUTH_REQUIRED');
  const calls = handlers(new AbortController());
  await loadDashboardSections(
    provider({
      getOrders: async () => {
        throw new Error('ORDERS_UNAVAILABLE');
      },
      getPaymentHealth: async () => {
        throw auth;
      },
    }),
    calls.options,
  );
  assert.ok(calls.events.includes('overview'));
  assert.ok(calls.events.includes('stats'));
  assert.ok(!calls.events.includes('orders'));
  assert.ok(calls.errors.some((failure) => failure.section === 'orders'));
  assert.ok(
    calls.errors.some((failure) => failure.section === 'paymentHealth' && failure.error === auth),
  );
});

test('aborting refresh/unmount suppresses late data, wallet results and errors', async () => {
  const slow = deferred<AdminOverview>();
  const controller = new AbortController();
  const calls = handlers(controller);
  const finished = loadDashboardSections(
    provider({ getOverview: () => slow.promise }),
    calls.options,
  );
  controller.abort();
  slow.resolve(overview);
  await finished;
  assert.deepEqual(calls.events, []);
  assert.deepEqual(calls.errors, []);
});

test('an already aborted generation does not issue any request', async () => {
  const controller = new AbortController();
  controller.abort();
  const calls = handlers(controller);
  let issued = false;
  await loadDashboardSections(
    provider({
      getOverview: async () => {
        issued = true;
        return overview;
      },
    }),
    calls.options,
  );
  assert.equal(issued, false);
  assert.deepEqual(calls.events, []);
});

test('wallets section delivers nghienai snapshot independently of other suppliers', async () => {
  const calls = handlers(new AbortController());
  let delivered: Parameters<Handlers['wallets']>[0] | undefined;
  calls.options.wallets = (data) => {
    delivered = data;
    calls.events.push('wallets');
  };
  const nghienaiSnap = {
    supplier_id: 'nghienai',
    fetched_at: '2026-12-01T00:00:00Z',
    last_attempt_at: '2026-12-01T00:00:00Z',
    is_stale: false,
    error_code: null,
    data: { money: { amount: '0', currency: 'VND' } },
  };
  await loadDashboardSections(
    provider({
      getNghienaiBalance: async () => ({ snapshot: nghienaiSnap }),
    }),
    calls.options,
  );
  assert.ok(calls.events.includes('wallets'));
  assert.deepEqual(delivered?.nghienai, { snapshot: nghienaiSnap });
  assert.ok(delivered?.errors.sumi);
  assert.ok(delivered?.errors.canboso);
  assert.ok(delivered?.errors.vuavia);
  assert.equal(delivered?.errors.nghienai, undefined);
  assert.ok(delivered?.errors.lehai);
});

test('wallets section delivers lehai snapshot independently of other suppliers', async () => {
  const calls = handlers(new AbortController());
  let delivered: Parameters<Handlers['wallets']>[0] | undefined;
  calls.options.wallets = (data) => {
    delivered = data;
    calls.events.push('wallets');
  };
  const lehaiSnap = {
    supplier_id: 'lehai',
    fetched_at: '2026-12-04T00:00:00Z',
    last_attempt_at: '2026-12-04T00:00:00Z',
    is_stale: false,
    error_code: null,
    data: { money: { amount: '150000', currency: 'VND' } },
  };
  await loadDashboardSections(
    provider({
      getLehaiBalance: async () => ({ snapshot: lehaiSnap }),
    }),
    calls.options,
  );
  assert.ok(calls.events.includes('wallets'));
  assert.deepEqual(delivered?.lehai, { snapshot: lehaiSnap });
  assert.equal(delivered?.errors.lehai, undefined);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getAdminDataProvider,
  LiveAdminDataProvider,
  type PaymentDataProvider,
  type OrderDataProvider,
} from './admin-data-provider';

const id = '00000000-0000-4000-8000-000000000001';
test('composed provider preserves filters across domain contracts and detached methods', async (t) => {
  const original = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = original;
  });
  const calls: URL[] = [];
  globalThis.fetch = async (url, init) => {
    calls.push(new URL(String(url), 'https://admin.test'));
    assert.equal(init?.credentials, 'same-origin');
    assert.equal(init?.cache, 'no-store');
    const headers = new Headers(init?.headers);
    assert.equal(headers.has('authorization'), false);
    assert.equal(headers.has('x-api-key'), false);
    assert.equal(headers.has('x-csrf-token'), false);
    return Response.json({ data: { items: [], total: 0 } });
  };
  const provider = new LiveAdminDataProvider('unused-on-reads');
  const payments: PaymentDataProvider = provider;
  const orders: OrderDataProvider = provider;
  const { getPayments } = payments;
  await getPayments({
    page: 2,
    limit: 25,
    status: 'ALL',
    channel: 'WEBSITE',
    from: '2026-11-01',
    to: '2026-11-20',
    dateField: 'paidAt',
    search: 'a & b',
  });
  assert.equal(calls[0]!.pathname, '/api/admin/payments');
  assert.deepEqual(Object.fromEntries(calls[0]!.searchParams), {
    page: '2',
    limit: '25',
    channel: 'WEBSITE',
    from: '2026-11-01',
    to: '2026-11-20',
    dateField: 'paidAt',
    search: 'a & b',
  });
  await orders.getOrders({
    publicCode: 'ORDER+001',
    status: 'ALL',
    sort: 'amountVnd',
    direction: 'desc',
    channel: 'TELEGRAM_STARS',
  });
  assert.equal(calls[1]!.pathname, '/api/admin/orders');
  assert.deepEqual(Object.fromEntries(calls[1]!.searchParams), {
    publicCode: 'ORDER+001',
    sort: 'amountVnd',
    direction: 'desc',
    channel: 'TELEGRAM_STARS',
  });
  await provider.getOrderResolutions({ page: 3, overdue: true, channel: 'WEBSITE' });
  assert.equal(calls[2]!.pathname, '/api/admin/order-resolutions');
  assert.deepEqual(Object.fromEntries(calls[2]!.searchParams), {
    page: '3',
    overdue: 'true',
    channel: 'WEBSITE',
  });
  await provider.getFulfillmentReconciliation({
    search: '  pending  ',
    channel: 'WEBSITE',
    limit: 10,
  });
  assert.equal(calls[3]!.pathname, '/api/admin/fulfillment/reconciliation');
  assert.deepEqual(Object.fromEntries(calls[3]!.searchParams), {
    search: 'pending',
    channel: 'WEBSITE',
    limit: '10',
  });
  await provider.getCustomers({ search: 'user+test@example.test', channel: 'WEBSITE' });
  assert.equal(calls[4]!.pathname, '/api/admin/customers');
  assert.equal(calls[4]!.searchParams.get('search'), 'user+test@example.test');
  await provider.getDiscountCodes({ active: 'false', visibility: 'PRIVATE' });
  assert.equal(calls[5]!.pathname, '/api/admin/discount-codes');
  assert.equal(calls[5]!.searchParams.get('active'), 'false');
  await provider.getAnnouncements({ status: 'DRAFT', placement: 'BAR', search: 'Test & sale' });
  assert.equal(calls[6]!.pathname, '/api/admin/announcements');
  assert.deepEqual(Object.fromEntries(calls[6]!.searchParams), {
    status: 'DRAFT',
    placement: 'BAR',
    search: 'Test & sale',
  });
});

test('domain mutations preserve revisions, isolated CSRF tokens and never retry', async (t) => {
  const original = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = original;
  });
  const calls: { url: string; method: string; csrf: string | null; body: unknown }[] = [];
  globalThis.fetch = async (url, init) => {
    calls.push({
      url: String(url),
      method: init?.method ?? 'GET',
      csrf: new Headers(init?.headers).get('x-csrf-token'),
      body: init?.body ? JSON.parse(String(init.body)) : null,
    });
    return Response.json({ error: { code: 'REVISION_CONFLICT' } }, { status: 409 });
  };
  const first = new LiveAdminDataProvider('csrf-first');
  const second = getAdminDataProvider('legacy-mode', 'csrf-second');
  const evidence = {
    revision: 7,
    reason: 'Confirmed offline',
    evidenceReference: 'fixture-reference',
  };
  await assert.rejects(first.updateOrderResolution(id, 'REVIEW', evidence), {
    statusCode: 409,
    code: 'REVISION_CONFLICT',
  });
  const { manualReviewFulfillment } = second;
  await assert.rejects(manualReviewFulfillment(id), { statusCode: 409 });
  await assert.rejects(first.updateSettings({ salesMaintenance: false }), { statusCode: 409 });
  await assert.rejects(second.updateAnnouncement(id, { revision: 3, title: 'Fixture' }), {
    statusCode: 409,
  });
  await assert.rejects(first.syncBotCommands({ revision: 2 }), { statusCode: 409 });
  assert.deepEqual(calls, [
    {
      url: `/api/admin/order-resolutions/${id}/REVIEW`,
      method: 'POST',
      csrf: 'csrf-first',
      body: evidence,
    },
    {
      url: `/api/admin/fulfillment/${id}/manual-review`,
      method: 'POST',
      csrf: 'csrf-second',
      body: {},
    },
    {
      url: '/api/admin/settings',
      method: 'PATCH',
      csrf: 'csrf-first',
      body: { salesMaintenance: false },
    },
    {
      url: `/api/admin/announcements/${id}`,
      method: 'PATCH',
      csrf: 'csrf-second',
      body: { revision: 3, title: 'Fixture' },
    },
    {
      url: '/api/admin/bot-commands/sync',
      method: 'POST',
      csrf: 'csrf-first',
      body: { revision: 2 },
    },
  ]);
});

test('overview mapping and response guards survive composition', async (t) => {
  const original = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = original;
  });
  const provider = new LiveAdminDataProvider();
  let data: unknown = {
    orders: { total: 5, paid: 4, delivered: 3, attention: 1 },
    paidAmountVnd: { live: 120000, test: 999999 },
    estimatedSupplierCostVnd: null,
    estimatedGrossProfitVnd: null,
    workerState: 'UNKNOWN',
    dataUpdatedAt: '2026-11-20T00:00:00.000Z',
    supplierBalance: { supplierBalanceVnd: 0, supplierBalanceCheckedAt: null, isLowBalance: true },
  };
  globalThis.fetch = async () => Response.json({ data });
  const overview = await provider.getOverview();
  assert.equal(overview.revenueVnd, 120000);
  assert.equal(overview.supplierCostVnd, null);
  assert.equal(overview.supplierBalanceVnd, 0);
  assert.equal(overview.isLowBalance, true);
  data = { orders: { total: -1 } };
  await assert.rejects(provider.getOverview(), { code: 'ADMIN_INVALID_RESPONSE' });
  data = { attentionCount: '1' };
  await assert.rejects(provider.getBadges(), { code: 'ADMIN_INVALID_RESPONSE' });
  data = { values: { salesMaintenance: false } };
  await assert.rejects(provider.updateSettings({ salesMaintenance: false }), {
    code: 'MALFORMED_RESPONSE',
  });
  data = {
    values: { salesMaintenance: false, catalogSyncIntervalSeconds: 300, botPollingEnabled: false },
  };
  assert.deepEqual(await provider.updateSettings({ salesMaintenance: false }), data);
});

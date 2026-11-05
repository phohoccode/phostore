import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pino from 'pino';
import { isolatedTestDatabase } from '@sumistore/database';
import type {
  AdminCustomerDetail,
  AdminCustomerPage,
  AdminOrderDetail,
  AdminOrderPage,
  AdminOverviewDto,
} from '@sumistore/contracts';
import { AdminReadRepository } from './admin-read-model.js';
import { createApi } from './server.js';

let db: Awaited<ReturnType<typeof isolatedTestDatabase>>;
before(async () => {
  db = await isolatedTestDatabase();
});
after(async () => {
  await db?.close();
});

test('real local orders/customers/overview/settings endpoints are authenticated, paginated and null-safe', async () => {
  const customerId = randomUUID();
  const publicCode = `P07-${randomUUID()}`;
  await db.pool.query('INSERT INTO customers(id,telegram_user_id) VALUES($1,$2)', [
    customerId,
    '123456789',
  ]);
  await db.pool.query(
    "INSERT INTO orders(public_code,customer_id,quantity,sale_price_snapshot_vnd,payment_state) VALUES($1,$2,2,2500,'PENDING_PAYMENT')",
    [publicCode, customerId],
  );
  const repository = new AdminReadRepository(db.pool, 60);
  const app = createApi({
    logger: pino({ level: 'silent' }),
    adminRead: repository,
    adminSettings: () => ({
      available: true,
      values: {
        integrationMode: 'live',
        salesMaintenance: true,
        salesEnabled: false,
        livePurchaseEnabled: false,
        payosLiveEnabled: false,
        botPollingEnabled: false,
        catalogSyncIntervalSeconds: 0,
        supplierDataMaxAgeSeconds: 60,
      },
      updatedAt: '2026-11-03T00:00:00.000Z',
    }),
    verifyAdmin: async (request) =>
      request.headers.authorization === 'Bearer p07-admin'
        ? { subject: 'p07-admin', role: 'owner' }
        : null,
  });
  try {
    for (const path of [
      '/admin/orders',
      '/admin/customers',
      '/admin/overview',
      '/admin/settings',
    ]) {
      assert.equal((await app.inject({ url: path })).statusCode, 401);
      assert.equal(
        (await app.inject({ url: path, headers: { 'x-admin-role': 'owner' } })).statusCode,
        401,
      );
    }
    const headers = { authorization: 'Bearer p07-admin' };
    const ordersResponse = await app.inject({ url: '/admin/orders?page=1&limit=10', headers });
    assert.equal(ordersResponse.statusCode, 200, ordersResponse.body);
    const orders: AdminOrderPage = ordersResponse.json().data;
    assert.equal(orders.total, 1);
    assert.equal(orders.items[0]?.amountVnd, 5000);
    assert.equal(orders.items[0]?.paymentStatus, 'PENDING');
    assert.equal(orders.items[0]?.mode, 'UNKNOWN');
    assert.doesNotMatch(JSON.stringify(orders), /123456789/);
    const detail: AdminOrderDetail = (
      await app.inject({ url: `/admin/orders/${orders.items[0]!.id}`, headers })
    ).json().data;
    assert.equal(detail.customerRef, customerId);
    assert.deepEqual(detail.timeline, []);
    const customers: AdminCustomerPage = (
      await app.inject({ url: '/admin/customers', headers })
    ).json().data;
    assert.equal(customers.total, 1);
    assert.equal(customers.items[0]?.orderCount, 1);
    const customer: AdminCustomerDetail = (
      await app.inject({ url: `/admin/customers/${customerId}`, headers })
    ).json().data;
    assert.equal(customer.recentOrders.length, 1);
    const overview: AdminOverviewDto = (
      await app.inject({ url: '/admin/overview', headers })
    ).json().data;
    assert.equal(overview.orders.total, 1);
    assert.equal(overview.workerState, 'UNKNOWN');
    assert.equal(overview.supplierBalance.supplierBalanceVnd, null);
    assert.equal(overview.estimatedSupplierCostVnd, 0);
    assert.equal(overview.estimatedGrossProfitVnd, 0);
    const settings = (await app.inject({ url: '/admin/settings', headers })).json().data;
    assert.equal(settings.values.salesEnabled, false);
    for (const path of [
      '/admin/orders?limit=101',
      '/admin/orders?sort=invalid',
      '/admin/orders?direction=invalid',
      '/admin/customers?from=bad',
      '/admin/overview?from=bad',
    ])
      assert.equal((await app.inject({ url: path, headers })).statusCode, 400);
    assert.equal(
      (await app.inject({ url: '/admin/orders/00000000-0000-4000-8000-000000000001', headers }))
        .statusCode,
      404,
    );
  } finally {
    await app.close();
  }
});

test('order amount sorting and status filtering happen before pagination', async () => {
  const customerId = randomUUID();
  await db.pool.query('INSERT INTO customers(id,telegram_user_id) VALUES($1,$2)', [
    customerId,
    String(Date.now()),
  ]);
  const prefix = randomUUID();
  for (let index = 0; index < 5; index++) {
    await db.pool.query(
      "INSERT INTO orders(public_code,customer_id,quantity,sale_price_snapshot_vnd,purchase_state,payment_state,created_at) VALUES($1,$2,2,$3,$4,'PAID',now()-($5::int*interval '1 minute'))",
      [
        `${prefix}-${index}`,
        customerId,
        1000 + index,
        index === 4 ? 'RECONCILING' : 'NOT_QUEUED',
        index,
      ],
    );
  }
  const repository = new AdminReadRepository(db.pool);
  const query = {
    page: 1,
    limit: 2,
    search: prefix,
    sort: 'amountVnd' as const,
    direction: 'desc' as const,
  };
  const first = await repository.listOrders(query);
  assert.equal(first.total, 5);
  assert.deepEqual(
    first.items.map((item) => item.amountVnd),
    [2008, 2006],
  );
  const second = await repository.listOrders({ ...query, page: 2 });
  assert.deepEqual(
    second.items.map((item) => item.amountVnd),
    [2004, 2002],
  );
  const attention = await repository.listOrders({ ...query, status: 'ATTENTION' });
  assert.equal(attention.total, 1);
  assert.equal(attention.items[0]?.publicCode, `${prefix}-4`);
});

test('unknown payment mode never contributes to live revenue or estimated profit', async () => {
  const customerId = randomUUID();
  await db.pool.query('INSERT INTO customers(id,telegram_user_id) VALUES($1,$2)', [
    customerId,
    String(Date.now()),
  ]);
  await db.pool.query(
    "INSERT INTO orders(public_code,customer_id,quantity,sale_price_snapshot_vnd,cost_price_snapshot_vnd,payment_state,created_at) VALUES($1,$2,3,2500,1000,'PAID','2020-01-01T00:00:00Z')",
    [randomUUID(), customerId],
  );
  const overview = await new AdminReadRepository(db.pool).overview({
    from: '2020-01-01T00:00:00Z',
    to: '2020-01-02T00:00:00Z',
  });
  assert.equal(overview.orders.paid, 1);
  assert.equal(overview.paidAmountVnd.unknown, 7500);
  assert.equal(overview.paidAmountVnd.live, 0);
  assert.equal(overview.estimatedSupplierCostVnd, 0);
  assert.equal(overview.estimatedGrossProfitVnd, 0);
});

test('settings PATCH requires owner and returns the persisted runtime contract', async () => {
  let saved = false;
  const app = createApi({
    logger: pino({ level: 'silent' }),
    adminSettings: () => ({
      available: true,
      values: {
        integrationMode: 'live',
        salesMaintenance: saved,
        salesEnabled: true,
        livePurchaseEnabled: false,
        payosLiveEnabled: false,
        botPollingEnabled: false,
        catalogSyncIntervalSeconds: 0,
        supplierDataMaxAgeSeconds: 60,
      },
      updatedAt: saved ? '2026-11-04T00:00:00.000Z' : null,
    }),
    updateAdminSettings: async (patch) => {
      saved = patch.salesMaintenance;
      return {
        available: true,
        values: {
          integrationMode: 'live',
          salesMaintenance: saved,
          salesEnabled: true,
          livePurchaseEnabled: false,
          payosLiveEnabled: false,
          botPollingEnabled: false,
          catalogSyncIntervalSeconds: 0,
          supplierDataMaxAgeSeconds: 60,
        },
        updatedAt: '2026-11-04T00:00:00.000Z',
      };
    },
    verifyAdmin: async (request) =>
      request.headers.authorization === 'Bearer owner'
        ? { subject: 'owner', role: 'owner' }
        : request.headers.authorization === 'Bearer admin'
          ? { subject: 'admin', role: 'admin' }
          : null,
  });
  try {
    const owner = { authorization: 'Bearer owner', origin: 'http://localhost:3000' };
    assert.equal(
      (
        await app.inject({
          method: 'PATCH',
          url: '/admin/settings',
          headers: owner,
          payload: { salesMaintenance: true },
        })
      ).statusCode,
      200,
    );
    assert.equal(saved, true);
    assert.equal(
      (
        await app.inject({
          method: 'PATCH',
          url: '/admin/settings',
          headers: { ...owner, authorization: 'Bearer admin' },
          payload: { salesMaintenance: false },
        })
      ).statusCode,
      403,
    );
    assert.equal(
      (
        await app.inject({
          method: 'PATCH',
          url: '/admin/settings',
          headers: owner,
          payload: { salesMaintenance: 'yes' },
        })
      ).statusCode,
      400,
    );
  } finally {
    await app.close();
  }
});

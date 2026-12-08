import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import pino from 'pino';
import { isolatedTestDatabase } from '@sumistore/database';
import { encryptUtf8 } from '@sumistore/security';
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
        paymentRuntimeMode: 'disabled',
        purchaseRuntimeMode: 'disabled',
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
    assert.equal(settings.values.paymentRuntimeMode, 'disabled');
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

test('admin order channel and paid timestamp filters preserve unknown legacy orders', async () => {
  const customerId = randomUUID();
  await db.pool.query('INSERT INTO customers(id) VALUES($1)', [customerId]);
  const website = randomUUID();
  const telegram = randomUUID();
  const legacy = randomUUID();
  const paidAt = '2026-11-10T17:05:00.000Z';
  await db.pool.query(
    `INSERT INTO orders(public_code,customer_id,quantity,sale_price_snapshot_vnd,payment_state,sales_channel,created_at)
     VALUES($1,$4,1,1000,'PAID','WEBSITE',$5),($2,$4,1,1000,'PAID','TELEGRAM_QR',$5),($3,$4,1,1000,'PAID',NULL,$5)`,
    [website, telegram, legacy, customerId, '2026-11-01T00:00:00.000Z'],
  );
  await db.pool.query(
    `INSERT INTO payments(order_id,provider,amount_vnd,status,currency,payos_order_code,received_at)
     SELECT id,'PAYOS',1000,'PAID','VND',1234567890,$2 FROM orders WHERE public_code=$1`,
    [website, paidAt],
  );
  const repository = new AdminReadRepository(db.pool);
  assert.equal((await repository.listOrders({ page: 1, limit: 10, channel: 'WEBSITE' })).total, 1);
  assert.equal((await repository.listOrders({ page: 1, limit: 10, channel: 'TELEGRAM_QR' })).total, 1);
  const unknown = await repository.listOrders({ page: 1, limit: 10, channel: 'UNKNOWN', publicCode: legacy });
  assert.equal(unknown.total, 1);
  assert.equal(unknown.items[0]?.publicCode, legacy);
  const paid = await repository.listOrders({
    page: 1,
    limit: 10,
    channel: 'WEBSITE',
    dateField: 'paidAt',
    from: '2026-11-10T17:00:00.000Z',
    to: '2026-11-10T17:10:00.000Z',
  });
  assert.equal(paid.total, 1);
  assert.equal(paid.items[0]?.paidAt, paidAt);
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
        paymentRuntimeMode: 'disabled',
        purchaseRuntimeMode: 'disabled',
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
          paymentRuntimeMode: 'disabled',
          purchaseRuntimeMode: 'disabled',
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

test('P14 customer identity is Owner-only, masked, audited and exact-scoped with legacy fallback', async () => {
  const id = randomUUID(),
    legacy = randomUUID();
  await db.pool.query(
    `INSERT INTO customers(id,telegram_user_id,telegram_first_name,telegram_last_name,telegram_username,telegram_profile_updated_at)
     VALUES($1,'1401234567','An','Nguyễn','an_p14',now()),($2,'1407654321',NULL,NULL,NULL,NULL)`,
    [id, legacy],
  );
  // A newer customer's order contains the target UUID: fuzzy detail lookup must not select it.
  await db.pool.query(
    `INSERT INTO orders(public_code,customer_id,quantity,sale_price_snapshot_vnd,owner_telegram_snapshot)
     VALUES($1,$2,1,1000,'1407654321'),('P14-OWN-A',$3,1,1000,'1401234567'),('P14-OWN-B',$3,1,1000,'1401234567')`,
    [id, legacy, id],
  );
  const app = createApi({
    logger: pino({ level: 'silent' }),
    adminRead: new AdminReadRepository(db.pool),
    verifyAdmin: async (request) =>
      request.headers.authorization === 'Bearer owner'
        ? { subject: 'p14-owner', role: 'owner' }
        : request.headers.authorization === 'Bearer admin'
          ? { subject: 'p14-admin', role: 'admin' }
          : null,
  });
  try {
    for (const path of ['/admin/customers', `/admin/customers/${id}`]) {
      assert.equal(
        (await app.inject({ url: path, headers: { 'x-admin-role': 'owner' } })).statusCode,
        401,
      );
      const redacted = await app.inject({
        url: path,
        headers: { authorization: 'Bearer admin', 'x-admin-role': 'owner' },
      });
      assert.equal(redacted.statusCode, 200);
      assert.doesNotMatch(redacted.body, /1401234567|1407654321|an_p14|Nguyễn|An|14\*+67/);
      const data = redacted.json().data;
      for (const customer of data.items ?? [data]) {
        assert.equal(customer.identityState, 'REDACTED');
        assert.equal(customer.username, null);
        assert.equal(customer.telegramIdMasked, null);
        assert.equal(customer.telegramProfileUpdatedAt, null);
      }
    }
    const headers = { authorization: 'Bearer owner' };
    const response = await app.inject({ url: `/admin/customers/${id}`, headers });
    assert.equal(response.statusCode, 200);
    const customer: AdminCustomerDetail = response.json().data;
    assert.equal(customer.customerRef, id);
    assert.equal(customer.displayName, 'An Nguyễn');
    assert.equal(customer.username, '@an_p14');
    assert.equal(customer.telegramIdMasked, '14******67');
    assert.equal(customer.identityState, 'RECORDED');
    assert.equal(customer.orderCount, 2);
    assert.equal(customer.recentOrders.length, 2);
    assert.ok(customer.recentOrders.every((order) => order.publicCode.startsWith('P14-OWN-')));
    assert.ok(customer.recentOrders.every((order) => order.customerDisplay === 'An Nguyễn'));
    assert.doesNotMatch(
      response.body,
      /1401234567|telegram_user_id|telegram_first_name|email|password|ciphertext/,
    );
    const old = (await app.inject({ url: `/admin/customers/${legacy}`, headers })).json().data;
    assert.equal(old.displayName, `Khách hàng #${legacy.slice(0, 8)}`);
    assert.equal(old.identityState, 'NOT_COLLECTED');
    assert.equal(old.username, null);
    const ranged = await app.inject({
      url: `/admin/customers?from=2000-01-01&to=2001-01-01`,
      headers,
    });
    assert.equal(ranged.json().data.total, 0);
    assert.equal(
      (await app.inject({ url: `/admin/customers/${randomUUID()}`, headers })).statusCode,
      404,
    );
    assert.equal(
      (await app.inject({ url: '/admin/customers?role=owner', headers })).statusCode,
      400,
    );
    const audit = (
      await db.pool.query(
        "SELECT actor_subject,metadata FROM audit_logs WHERE action='CUSTOMER_IDENTITY_VIEWED' AND actor_subject='p14-owner'",
      )
    ).rows;
    assert.equal(audit.length, 3);
    assert.doesNotMatch(JSON.stringify(audit), /an_p14|Nguyễn|1401234567|1407654321/);
    assert.ok(audit.every((row) => Object.keys(row.metadata).sort().join(',') === 'count,scope'));
  } finally {
    await app.close();
  }
});

test('getOrder decrypts customer activation purchaseInputs when keyring is configured', async () => {
  const customerId = randomUUID();
  const orderId = randomUUID();
  const publicCode = `INP-${randomUUID()}`;
  const ownerSnapshot = `web:${randomBytes(24).toString('hex')}`;
  const key = randomBytes(32).toString('base64');
  const inputsPayload = {
    customerEmail: 'vip@example.com',
    customerAccounts: ['locket_user_01'],
  };
  const encrypted = encryptUtf8(
    JSON.stringify(inputsPayload),
    key,
    'v1',
    `checkout-inputs:${orderId}:${ownerSnapshot}`,
  );
  await db.pool.query('INSERT INTO customers(id) VALUES($1)', [customerId]);
  await db.pool.query(
    `INSERT INTO orders(id,public_code,customer_id,quantity,sale_price_snapshot_vnd,total_snapshot_vnd,payment_state,sales_channel,owner_telegram_snapshot,supplier_purchase_snapshot)
     VALUES($1,$2,$3,1,100000,100000,'PAID','WEBSITE',$4,$5::jsonb)`,
    [
      orderId,
      publicCode,
      customerId,
      ownerSnapshot,
      JSON.stringify({ version: 2, productType: 'upgrade_account', inputs: encrypted }),
    ],
  );

  const withoutKey = new AdminReadRepository(db.pool);
  assert.equal((await withoutKey.getOrder(orderId, 'owner'))?.purchaseInputs, null);

  const withKey = new AdminReadRepository(db.pool, 60, { v1: key });
  const listPage = await withKey.listOrders({ page: 1, limit: 10, publicCode });
  assert.equal('purchaseInputs' in (listPage.items[0] ?? {}), false);

  const ownerDetail = await withKey.getOrder(orderId, 'owner');
  assert.deepEqual(ownerDetail?.purchaseInputs, inputsPayload);

  const adminDetail = await withKey.getOrder(orderId, 'admin');
  assert.deepEqual(adminDetail?.purchaseInputs, inputsPayload);
});

test('public site-maintenance endpoint reflects state and blocks web checkout quote with 503 WEBSITE_MAINTENANCE', async () => {
  let maintenanceState = {
    enabled: false,
    title: 'Website đang bảo trì nâng cấp',
    message: 'Đang bảo trì hệ thống.',
    expectedEndAt: null as string | null,
    updatedAt: '2026-12-08T00:00:00.000Z',
  };
  const app = createApi({
    readWebsiteMaintenance: async () => maintenanceState,
    updateAdminSettings: async (patch) => {
      if (patch.websiteMaintenance) {
        maintenanceState = {
          enabled: patch.websiteMaintenance.enabled,
          title: patch.websiteMaintenance.title ?? maintenanceState.title,
          message: patch.websiteMaintenance.message ?? maintenanceState.message,
          expectedEndAt:
            patch.websiteMaintenance.expectedEndAt !== undefined
              ? patch.websiteMaintenance.expectedEndAt
              : maintenanceState.expectedEndAt,
          updatedAt: '2026-12-08T01:00:00.000Z',
        };
      }
      return {
        available: true,
        values: {
          integrationMode: 'offline',
          salesMaintenance: patch.salesMaintenance,
          websiteMaintenance: {
            enabled: maintenanceState.enabled,
            title: maintenanceState.title,
            message: maintenanceState.message,
            expectedEndAt: maintenanceState.expectedEndAt,
          },
          paymentRuntimeMode: 'disabled',
          purchaseRuntimeMode: 'disabled',
          botPollingEnabled: false,
          catalogSyncIntervalSeconds: 600,
          supplierDataMaxAgeSeconds: 300,
        },
        updatedAt: maintenanceState.updatedAt,
      };
    },
    verifyAdmin: async (request) =>
      request.headers.authorization === 'Bearer owner'
        ? { subject: 'owner', role: 'owner' }
        : null,
  });

  try {
    const initialRes = await app.inject({ method: 'GET', url: '/api/public/site-maintenance' });
    assert.equal(initialRes.statusCode, 200);
    assert.equal(initialRes.json().data.enabled, false);

    const patchRes = await app.inject({
      method: 'PATCH',
      url: '/admin/settings',
      headers: { authorization: 'Bearer owner', origin: 'http://localhost:3000' },
      payload: {
        salesMaintenance: false,
        websiteMaintenance: {
          enabled: true,
          title: 'Bảo trì hệ thống 30 phút',
          message: 'Vui lòng quay lại sau.',
          expectedEndAt: '2026-12-08T18:00:00.000Z',
        },
      },
    });
    assert.equal(patchRes.statusCode, 200);
    assert.equal(patchRes.json().data.values.websiteMaintenance.enabled, true);

    const activeRes = await app.inject({ method: 'GET', url: '/api/public/site-maintenance' });
    assert.equal(activeRes.statusCode, 200);
    assert.equal(activeRes.json().data.enabled, true);
    assert.equal(activeRes.json().data.title, 'Bảo trì hệ thống 30 phút');

    const blockedQuote = await app.inject({
      method: 'POST',
      url: '/checkout/quote',
      payload: { items: [] },
    });
    assert.equal(blockedQuote.statusCode, 503);
    assert.equal(blockedQuote.json().error.code, 'WEBSITE_MAINTENANCE');
  } finally {
    await app.close();
  }
});

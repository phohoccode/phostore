import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pino from 'pino';
import { isolatedTestDatabase } from '@sumistore/database';
import { createApi } from './server.js';
import {
  CustomerDashboardError,
  createCustomerDashboard,
  type CustomerDashboard,
} from './customer-dashboard.js';

let db: Awaited<ReturnType<typeof isolatedTestDatabase>>;
before(async () => {
  db = await isolatedTestDatabase();
});
after(async () => {
  await db?.close();
});

test('customer dashboard resolves ownership, filters pages, and hides another customer order', async () => {
  const owner = randomUUID();
  const other = randomUUID();
  const subject = randomUUID();
  await db.pool.query('INSERT INTO customers(id,email) VALUES($1,$2),($3,$4)', [
    owner,
    'owner@example.test',
    other,
    'other@example.test',
  ]);
  await db.pool.query(
    `INSERT INTO customer_identities(customer_id,provider,provider_subject,verified_at)
     VALUES($1,'SUPABASE',$2,now())`,
    [owner, subject],
  );
  await db.pool.query(
    `INSERT INTO customer_identities(customer_id,provider,provider_subject,verified_at)
     VALUES($1,'TELEGRAM_BOT','99887766',now())`,
    [owner],
  );
  const ownedCode = `P02-OWN-${randomUUID()}`;
  const telegramCode = `P02-TG-${randomUUID()}`;
  const canceledCode = `P02-CANCELED-${randomUUID()}`;
  const otherCode = `P02-OTHER-${randomUUID()}`;
  await db.pool.query(
    `INSERT INTO orders(public_code,customer_id,quantity,sale_price_snapshot_vnd,total_snapshot_vnd,
       payment_state,purchase_state,fulfillment_state,sales_channel,canceled_at)
     VALUES($1,$2,1,1000,1000,'PAID','PURCHASED','DELIVERED','WEBSITE',NULL),
           ($3,$2,2,1500,3000,'PENDING_PAYMENT','NOT_QUEUED','NOT_READY','TELEGRAM_QR',NULL),
           ($4,$2,1,1200,1200,'PAYMENT_CANCELED','NOT_QUEUED','NOT_READY','WEBSITE',now()),
           ($5,$6,2,2000,4000,'PENDING_PAYMENT','NOT_QUEUED','NOT_READY','TELEGRAM_QR',NULL)`,
    [ownedCode, owner, telegramCode, canceledCode, otherCode, other],
  );
  const app = createApi({
    logger: pino({ level: 'silent' }),
    databasePool: db.pool,
    verifyCustomer: async (request) =>
      request.headers.authorization === 'Bearer owner'
        ? { customerId: owner, subject, email: 'owner@example.test' }
        : null,
  });
  try {
    const headers = { authorization: 'Bearer owner' };
    const me = await app.inject({ url: '/customer/me', headers });
    assert.equal(me.statusCode, 200);
    assert.equal(me.json().data.email, 'owner@example.test');
    assert.equal(
      me.json().data.linkedProviders.find((x: { provider: string }) => x.provider === 'SUPABASE')
        .linked,
      true,
    );
    assert.equal(
      me
        .json()
        .data.linkedProviders.find((x: { provider: string }) => x.provider === 'TELEGRAM_BOT')
        .linked,
      true,
    );
    const list = await app.inject({
      url: '/customer/orders?page=1&limit=1&channel=WEBSITE&status=PAID',
      headers,
    });
    assert.equal(list.statusCode, 200);
    assert.equal(list.json().data.items.length, 1);
    assert.equal(list.json().data.items[0].publicCode, ownedCode);
    const telegram = await app.inject({
      url: '/customer/orders?channel=TELEGRAM_QR&status=PENDING_PAYMENT',
      headers,
    });
    assert.equal(telegram.statusCode, 200);
    assert.equal(telegram.json().data.items[0].publicCode, telegramCode);
    const connections = await app.inject({ url: '/customer/connections', headers });
    assert.equal(
      connections.json().data.items.find((x: { provider: string }) => x.provider === 'TELEGRAM_BOT')
        .linked,
      true,
    );
    const overview = await app.inject({ url: '/customer/overview', headers });
    assert.equal(overview.json().data.orderCount, 3);
    assert.equal(overview.json().data.pendingOrderCount, 1);
    const detail = await app.inject({
      url: `/customer/orders/${encodeURIComponent(ownedCode)}`,
      headers,
    });
    assert.equal(detail.statusCode, 200);
    assert.equal(detail.json().data.publicCode, ownedCode);
    const idor = await app.inject({
      url: `/customer/orders/${encodeURIComponent(otherCode)}`,
      headers,
    });
    assert.equal(idor.statusCode, 404);
    assert.equal(idor.json().error.code, 'CUSTOMER_ORDER_NOT_FOUND');
    const delivery = await app.inject({
      url: `/customer/orders/${encodeURIComponent(ownedCode)}/delivery`,
      headers,
    });
    assert.equal(delivery.statusCode, 200);
    assert.equal(delivery.json().data.access, 'UNAVAILABLE');
    assert.equal((await app.inject({ url: '/customer/orders?limit=0', headers })).statusCode, 400);
    assert.equal(
      (await app.inject({ url: '/customer/orders?from=not-a-date', headers })).statusCode,
      400,
    );
  } finally {
    await app.close();
  }
});

test('paid purchased order with delivery pending is projected as awaiting delivery, not review', async () => {
  const customerId = randomUUID();
  const publicCode = `P02-DELIVERY-PENDING-${randomUUID()}`;
  await db.pool.query('INSERT INTO customers(id,email) VALUES($1,$2)', [
    customerId,
    'delivery-pending@example.test',
  ]);
  await db.pool.query(
    `INSERT INTO orders(public_code,customer_id,quantity,sale_price_snapshot_vnd,total_snapshot_vnd,
       payment_state,purchase_state,fulfillment_state,sales_channel)
     VALUES($1,$2,1,25000,25000,'PAID','PURCHASED','NOT_READY','WEBSITE')`,
    [publicCode, customerId],
  );

  const dashboard = createCustomerDashboard(db.pool);
  const detail = await dashboard.detail(customerId, publicCode);
  assert.equal(detail?.state, 'PROCESSING');
  assert.equal(detail?.paymentState, 'PAID');
  assert.equal(detail?.purchaseState, 'PURCHASED');
  assert.equal(detail?.fulfillmentState, 'NOT_READY');

  const delivery = await dashboard.delivery(customerId, publicCode);
  assert.equal(delivery?.access, 'PROCESSING');
  assert.equal(delivery?.paymentState, 'PAID');
  assert.equal(delivery?.purchaseState, 'PURCHASED');
  assert.equal(delivery?.fulfillmentState, 'NOT_READY');
});

test('customer routes reject missing authentication before querying customer data', async () => {
  const app = createApi({
    logger: pino({ level: 'silent' }),
    databasePool: db.pool,
    verifyCustomer: async () => null,
  });
  try {
    for (const url of [
      '/customer/me',
      '/customer/overview',
      '/customer/orders',
      '/customer/connections',
    ])
      assert.equal((await app.inject({ url })).statusCode, 401);
  } finally {
    await app.close();
  }
});

test('customer data dependency failures use the documented 503 envelope', async () => {
  const app = createApi({
    logger: pino({ level: 'silent' }),
    verifyCustomer: async () => ({ customerId: randomUUID(), subject: randomUUID(), email: null }),
    customerDashboard: {
      profile: async () => {
        throw new Error('DB_UNAVAILABLE');
      },
      overview: async () => {
        throw new Error('DB_UNAVAILABLE');
      },
      listOrders: async () => {
        throw new Error('DB_UNAVAILABLE');
      },
      detail: async () => {
        throw new Error('DB_UNAVAILABLE');
      },
      delivery: async () => {
        throw new Error('DB_UNAVAILABLE');
      },
      connections: async () => {
        throw new Error('DB_UNAVAILABLE');
      },
    },
  });
  try {
    for (const url of [
      '/customer/me',
      '/customer/overview',
      '/customer/orders',
      '/customer/orders/X/delivery',
      '/customer/connections',
    ]) {
      const response = await app.inject({ url, headers: { authorization: 'Bearer test' } });
      assert.equal(response.statusCode, 503);
      assert.equal(response.json().error.code, 'CUSTOMER_DATA_UNAVAILABLE');
    }
  } finally {
    await app.close();
  }
});

test('customer V1 download is an authenticated, bodyless binary response with safe errors', async () => {
  const owner = randomUUID();
  const dashboard: CustomerDashboard = {
    profile: async () => ({}),
    overview: async () => ({}),
    listOrders: async () => ({ items: [], page: 1, limit: 20, total: 0, hasNext: false }),
    detail: async () => null,
    delivery: async () => null,
    download: async (customerId, reference) => {
      assert.equal(customerId, owner);
      if (reference === 'review') throw new CustomerDashboardError('CUSTOMER_DELIVERY_REVIEW');
      if (reference === 'missing') return null;
      return {
        filename: 'SumiStore_SSFAKE.zip',
        contentType: 'application/zip',
        content: new Uint8Array([80, 75, 3, 4]),
      };
    },
    connections: async () => ({ items: [] }),
  };
  const app = createApi({
    logger: pino({ level: 'silent' }),
    customerDashboard: dashboard,
    verifyCustomer: async (request) =>
      request.headers.authorization === 'Bearer owner'
        ? { customerId: owner, subject: 'subject', email: null }
        : null,
  });
  try {
    assert.equal(
      (await app.inject({ method: 'POST', url: '/customer/orders/ready/download' })).statusCode,
      401,
    );
    const ready = await app.inject({
      method: 'POST',
      url: '/customer/orders/ready/download',
      headers: { authorization: 'Bearer owner' },
    });
    assert.equal(ready.statusCode, 200);
    assert.equal(ready.headers['cache-control'], 'no-store');
    assert.equal(ready.headers['x-content-type-options'], 'nosniff');
    assert.equal(ready.headers['content-type'], 'application/zip');
    assert.match(String(ready.headers['content-disposition']), /SumiStore_SSFAKE\.zip/);
    assert.deepEqual([...ready.rawPayload], [80, 75, 3, 4]);
    assert.equal(
      (
        await app.inject({
          method: 'POST',
          url: '/customer/orders/review/download',
          headers: { authorization: 'Bearer owner' },
        })
      ).statusCode,
      409,
    );
    assert.equal(
      (
        await app.inject({
          method: 'POST',
          url: '/customer/orders/missing/download',
          headers: { authorization: 'Bearer owner' },
        })
      ).statusCode,
      404,
    );
    assert.equal(
      (
        await app.inject({
          method: 'POST',
          url: '/customer/orders/ready/download',
          headers: { authorization: 'Bearer owner' },
          payload: {},
        })
      ).statusCode,
      400,
    );
  } finally {
    await app.close();
  }
});

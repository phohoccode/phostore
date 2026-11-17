import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { encryptUtf8 } from '@sumistore/security';
import pino from 'pino';
import { isolatedTestDatabase } from '@sumistore/database';
import { customerOrderState } from '@sumistore/contracts';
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
      url: '/customer/orders?page=1&limit=1&channel=WEBSITE&status=DELIVERED',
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
    const dashboard = await app.inject({ url: '/customer/dashboard', headers });
    assert.equal(dashboard.statusCode, 200);
    assert.equal(dashboard.json().data.profile.customerId, owner);
    assert.equal(dashboard.json().data.overview.orderCount, 3);
    assert.equal(dashboard.json().data.orders.total, 3);
    assert(
      dashboard
        .json()
        .data.orders.items.every((item: { publicCode: string }) => item.publicCode !== otherCode),
    );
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

test('public filters, counts and pagination match the displayed state for all lifecycle combinations', async () => {
  const customerId = randomUUID();
  await db.pool.query('INSERT INTO customers(id) VALUES($1)', [customerId]);
  const expected = new Map<string, string[]>();
  const combinations = [
    ['PENDING_PAYMENT', 'NOT_QUEUED', 'NOT_READY'],
    ['PAID', 'NOT_QUEUED', 'NOT_READY'],
    ['PAID', 'PURCHASED', 'NOT_READY'],
    ['PAID', 'PURCHASED', 'DELIVERED'],
    ['PAID', 'PURCHASED', 'DELIVERY_FAILED'],
    ['PAID', 'PURCHASE_FAILED', 'NOT_READY'],
    ['PAYMENT_EXPIRED', 'NOT_QUEUED', 'NOT_READY'],
    ['PAYMENT_MISMATCH', 'NOT_QUEUED', 'NOT_READY'],
    ['PAYMENT_RECONCILING', 'NOT_QUEUED', 'NOT_READY'],
    ['PAYMENT_CANCELING', 'NOT_QUEUED', 'NOT_READY'],
    ['PAYMENT_CANCELED', 'NOT_QUEUED', 'NOT_READY'],
  ] as const;
  for (const [payment, purchase, fulfillment] of combinations) {
    const code = randomUUID();
    await db.pool.query(
      `INSERT INTO orders(public_code,customer_id,quantity,sale_price_snapshot_vnd,
          payment_state,purchase_state,fulfillment_state,sales_channel,canceled_at)
          VALUES($1,$2,1,1000,$3,$4,$5,'WEBSITE',CASE WHEN $3='PAYMENT_CANCELED' THEN now() ELSE NULL END)`,
      [code, customerId, payment, purchase, fulfillment],
    );
    const state = customerOrderState({
      payment_state: payment,
      purchase_state: purchase,
      fulfillment_state: fulfillment,
    });
    expected.set(state, [...(expected.get(state) || []), code]);
  }
  const dashboard = createCustomerDashboard(db.pool);
  for (const [state, codes] of expected) {
    const result = (await dashboard.listOrders(customerId, {
      page: 1,
      limit: 100,
      status: state,
    })) as { items: { publicCode: string; state: string }[]; total: number; hasNext: boolean };
    assert.equal(result.total, codes.length, state);
    assert.equal(result.hasNext, false, state);
    assert(
      result.items.every((item) => item.state === state),
      state,
    );
    assert.deepEqual(result.items.map((item) => item.publicCode).sort(), codes.sort(), state);
  }
  const beyond = await dashboard.listOrders(customerId, {
    page: 1000,
    limit: 10,
    status: 'ATTENTION',
  });
  assert.deepEqual(beyond.items, []);
  assert.equal(beyond.total, expected.get('ATTENTION')?.length);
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
      '/customer/dashboard',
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
    download: async (customerId, reference, options) => {
      assert.equal(customerId, owner);
      if (reference === 'review') throw new CustomerDashboardError('CUSTOMER_DELIVERY_REVIEW');
      if (reference === 'missing') return null;
      if (reference === 'file' && !options?.forceZip) return {
        filename: 'Báo cáo.csv', contentType: 'text/csv', content: new Uint8Array([0, 255, 10]),
      };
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
    const direct = await app.inject({ method: 'POST', url: '/customer/orders/file/download', headers: { authorization: 'Bearer owner' } });
    assert.equal(direct.statusCode, 200);
    assert.match(String(direct.headers['content-type']), /^text\/csv/);
    assert.match(String(direct.headers['content-disposition']), /filename\*=UTF-8''B%C3%A1o%20c%C3%A1o.csv/);
    assert.deepEqual([...direct.rawPayload], [0, 255, 10]);
    const zipped = await app.inject({ method: 'POST', url: '/customer/orders/file/download?format=zip', headers: { authorization: 'Bearer owner' } });
    assert.equal(zipped.headers['content-type'], 'application/zip');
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

test('delivered Website ZIP needs the original runtime key; restoring it enables repeat download', async () => {
  const names = [
    'FULFILLMENT_ENCRYPTION_KEY_BASE64',
    'FULFILLMENT_ENCRYPTION_KEY_VERSION',
    'FULFILLMENT_KEYRING_FILE',
    'ADMIN_SESSION_ENCRYPTION_KEY_BASE64',
  ];
  const previous = names.map((name) => process.env[name]);
  const customerId = randomUUID();
  const orderId = randomUUID();
  const publicCode = `SS${randomUUID().replaceAll('-', '').toUpperCase()}`;
  const key = randomBytes(32).toString('base64');
  const payload = 'isolated-download@example.invalid|ISOLATED_PASSWORD';
  const sealed = encryptUtf8(JSON.stringify([payload]), key, 'fixture_v1', `${orderId}:101`);
  try {
    for (const name of names) delete process.env[name];
    await db.pool.query('INSERT INTO customers(id) VALUES($1)', [customerId]);
    await db.pool.query(
      `INSERT INTO orders(id,public_code,customer_id,quantity,sale_price_snapshot_vnd,
        total_snapshot_vnd,product_title_snapshot,payment_state,purchase_state,
        fulfillment_state,sales_channel,owner_telegram_snapshot)
       VALUES($1,$2,$3,1,5000,5000,'Isolated product','PAID','PURCHASED','DELIVERED','WEBSITE','101')`,
      [orderId, publicCode, customerId],
    );
    const fulfillmentId = (
      await db.pool.query(
        `INSERT INTO fulfillments(order_id,ciphertext,nonce,auth_tag,key_version,state,
          owner_telegram_snapshot,supplier_order_code_private)
         VALUES($1,$2,$3,$4,$5,'DELIVERED','101','ISOLATED_SUPPLIER') RETURNING id`,
        [
          orderId,
          Buffer.from(sealed.ciphertext, 'base64'),
          Buffer.from(sealed.nonce, 'base64'),
          Buffer.from(sealed.authTag, 'base64'),
          sealed.keyVersion,
        ],
      )
    ).rows[0]!.id;
    await db.pool.query(
      `INSERT INTO fulfillment_delivery_parts(fulfillment_id,part_no,state,message_id,part_kind)
       VALUES($1,1,'SENT',$2,'PRODUCT_INFO_MESSAGE'),($1,2,'SENT',$3,'CREDENTIAL_ZIP_DOCUMENT')`,
      [fulfillmentId, `WEB:${fulfillmentId}:1`, `WEB:${fulfillmentId}:2`],
    );
    const dashboard = createCustomerDashboard(db.pool);
    // Availability is a DB eligibility projection; it does not validate API key custody.
    assert.equal((await dashboard.delivery(customerId, publicCode))?.access, 'AVAILABLE');
    const unavailable = (error: unknown) =>
      error instanceof CustomerDashboardError && error.code === 'CUSTOMER_ARTIFACT_UNAVAILABLE';
    await assert.rejects(dashboard.download!(customerId, publicCode), unavailable);
    process.env.FULFILLMENT_ENCRYPTION_KEY_VERSION = 'fixture_v1';
    process.env.FULFILLMENT_ENCRYPTION_KEY_BASE64 = randomBytes(32).toString('base64');
    await assert.rejects(dashboard.download!(customerId, publicCode), unavailable);
    process.env.FULFILLMENT_ENCRYPTION_KEY_BASE64 = key;
    const file = await dashboard.download!(customerId, publicCode);
    assert.equal(file?.filename, `SumiStore_${publicCode}.zip`);
    assert.equal(file?.contentType, 'application/zip');
    assert.equal(Buffer.from(file!.content).subarray(0, 2).toString(), 'PK');
    assert.ok(Buffer.from(file!.content).includes(Buffer.from(payload)));
    const repeated = await dashboard.download!(customerId, publicCode);
    assert.deepEqual(repeated?.content, file?.content);
    assert.equal(await dashboard.download!(randomUUID(), publicCode), null);
    const audit = await db.pool.query(
      "SELECT metadata FROM audit_logs WHERE action='CUSTOMER_ZIP_GENERATED' AND aggregate_id=$1",
      [orderId],
    );
    assert.equal(audit.rows.length, 2);
    assert.ok(audit.rows.every((row) => JSON.stringify(row.metadata) === '{}'));
  } finally {
    names.forEach((name, index) => {
      if (previous[index] === undefined) delete process.env[name];
      else process.env[name] = previous[index];
    });
  }
});

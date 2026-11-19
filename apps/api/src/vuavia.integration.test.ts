import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { isolatedTestDatabase } from '@sumistore/database';
import { CatalogRepository, VuaviaReadService } from '@sumistore/catalog';
import { createVuaviaSupplierAdapter, SupplierRegistry } from '@sumistore/sumistore';
import { PaymentEngine } from '@sumistore/payments';
import { LiveQrPayosAdapter, liveSdk, type CreateQrRequest } from '@sumistore/payos';
import { FulfillmentEngine, FulfillmentReadRepository } from '@sumistore/fulfillment';
import { CustomerOrderAccess, CustomerRepository } from '@sumistore/customer';
import { decryptUtf8 } from '@sumistore/security';
import { createApi } from './server.js';
import pino from 'pino';

let db: Awaited<ReturnType<typeof isolatedTestDatabase>>;
let worker: FulfillmentEngine,
  payment: PaymentEngine,
  app: ReturnType<typeof createApi>,
  sdk: ReturnType<typeof liveSdk>;
let customerId: string,
  productId: string,
  requests: CreateQrRequest[],
  posts: number,
  gets: number,
  sent: number;
let scenario:
  | 'AUTO'
  | 'MANUAL'
  | 'timeout'
  | 'unknown'
  | 'empty'
  | 'price'
  | 'stock'
  | 'balance'
  | '401'
  | '500';
let externalStatus = 'PENDING_DELIVERY',
  sequence = 100;
let deliveryBlocked = false;
const key = randomBytes(32).toString('base64');
const customer = {
  callbackSecret: 'vuavia-test-callback-secret-minimum-32',
  maxAgeSeconds: 60,
  minMarginBps: 1000,
};
const oldMode = process.env.PURCHASE_RUNTIME_MODE,
  oldNode = process.env.NODE_ENV;
before(async () => {
  process.env.NODE_ENV = 'test';
  db = await isolatedTestDatabase();
  process.env.PURCHASE_RUNTIME_MODE = 'live';
});
after(async () => {
  await app?.close();
  await db?.close();
  if (oldMode === undefined) delete process.env.PURCHASE_RUNTIME_MODE;
  else process.env.PURCHASE_RUNTIME_MODE = oldMode;
  if (oldNode === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = oldNode;
});
const ok = (data: unknown) =>
  new Response(JSON.stringify({ success: true, data }), {
    headers: { 'content-type': 'application/json' },
  });
beforeEach(async () => {
  await app?.close();
  await db.pool.query(
    'TRUNCATE customers,store_products,supplier_offers,orders,payments,payment_intents,payment_event_inbox,payment_events,worker_jobs,audit_logs,fulfillment_entitlement_claims CASCADE',
  );
  await db.pool.query("UPDATE suppliers SET status='ENABLED' WHERE id='vuavia'");
  await db.pool.query(
    "UPDATE vuavia_purchase_control SET enabled=true,currency_verified=true,approved_by='test:owner',approved_at=now(),verification_reference='TEST ONLY ISOLATED APPROVAL'",
  );
  scenario = 'AUTO';
  externalStatus = 'PENDING_DELIVERY';
  requests = [];
  posts = 0;
  gets = 0;
  sent = 0;
  sequence++;
  deliveryBlocked = false;
  customerId = String(
    (await db.pool.query('INSERT INTO customers DEFAULT VALUES RETURNING id')).rows[0]!.id,
  );
  sdk = liveSdk({
    clientId: 'fixture',
    apiKey: 'fixture',
    checksumKey: 'vuavia-test-signature',
    baseURL: 'https://payment.example',
    fetchImpl: async (_url, init) => {
      const request = JSON.parse(String(init?.body)) as CreateQrRequest;
      requests.push(request);
      const data = {
        ...request,
        currency: 'VND',
        status: 'PENDING',
        paymentLinkId: `link-${request.orderCode}`,
        checkoutUrl: 'https://payment.example/checkout',
        qrCode: 'INTERCEPTED_TEST',
      };
      return new Response(
        JSON.stringify({
          code: '00',
          desc: 'fixture',
          data,
          signature: await sdk.crypto.createSignatureFromObj(data, sdk.checksumKey),
        }),
      );
    },
  });
  payment = new PaymentEngine(
    db.pool,
    new LiveQrPayosAdapter(sdk, { timeoutMs: 1000, maxRetries: 0 }),
    {
      enabled: true,
      mode: 'LIVE',
      channel: 'WEBSITE',
      testMode: false,
      botTestMode: false,
      testUserIds: [],
      customer,
      returnUrl: 'https://shop.example/return',
      cancelUrl: 'https://shop.example/cancel',
      logger: { info() {}, warn() {}, error() {} },
    },
  );
  const adapter = createVuaviaSupplierAdapter({
    apiKey: 'isolated-vuavia-key',
    purchaseEnabled: true,
    maxRetries: 0,
    authorizePurchase: async () =>
      (await db.pool.query('SELECT enabled FROM vuavia_purchase_control')).rows[0]!.enabled,
    fetchImpl: async (url, init) => {
      if (init?.method === 'POST') {
        posts++;
        assert.deepEqual(JSON.parse(String(init.body)), { productId: 8, quantity: 2 });
        assert.equal(new Headers(init.headers).has('Idempotency-Key'), false);
        if (scenario === 'timeout') throw new Error('ISOLATED_LOST_RESPONSE');
        if (['stock', 'balance', '401', '500'].includes(scenario))
          return new Response(
            JSON.stringify({
              success: false,
              error: {
                code:
                  scenario === 'stock'
                    ? 'OUT_OF_STOCK'
                    : scenario === 'balance'
                      ? 'INSUFFICIENT_BALANCE'
                      : 'UNAUTHORIZED',
              },
            }),
            {
              status: scenario === 'stock' ? 409 : scenario === 'balance' ? 400 : Number(scenario),
            },
          );
      } else {
        gets++;
        assert.equal(String(url).endsWith(`/orders/${sequence}`), true);
      }
      const status =
        init?.method === 'GET'
          ? externalStatus
          : scenario === 'MANUAL'
            ? 'PENDING_DELIVERY'
            : scenario === 'unknown'
              ? 'FUTURE_STATE'
              : 'DELIVERED';
      return ok({
        id: sequence,
        status,
        quantity: 2,
        totalAmount: scenario === 'price' ? 9999 : 2000,
        createdAt: '2024-01-15T10:30:00Z',
        deliveredItems:
          status === 'DELIVERED' && scenario !== 'empty'
            ? [`raw-item-${sequence}-1|PRIVATE_PASSWORD_1`, `opaque-token-${sequence}-2`]
            : [],
        deliveryNote: null,
      });
    },
  });
  worker = new FulfillmentEngine(
    db.pool,
    new SupplierRegistry().register(adapter),
    {
      mode: 'LIVE',
      async sendPrivate() {
        if (deliveryBlocked) return { kind: 'NOT_SENT', reason: 'BOT_BLOCKED' };
        sent++;
        return { kind: 'SENT', messageId: `test-${sent}` };
      },
    },
    {
      enabled: true,
      mode: 'LIVE',
      fixtureTag: 'P08_LIVE',
      testOwnerIds: [],
      currentKeyVersion: 'test_v1',
      keyring: { test_v1: key },
      customer,
    },
  );
  app = createApi({
    databasePool: db.pool,
    payments: payment,
    vuaviaRead: new VuaviaReadService(db.pool, adapter),
    logger: pino({ level: 'silent' }),
    verifyAdmin: async (request) =>
      request.headers.authorization === 'Bearer owner'
        ? { subject: 'test:owner', role: 'owner' }
        : request.headers.authorization === 'Bearer admin'
          ? { subject: 'test:admin', role: 'admin' }
          : null,
    verifyCustomer: async (request) =>
      request.headers.authorization === 'Bearer customer'
        ? { customerId, subject: 'test:customer', email: null }
        : null,
  });
});
async function product(channel: 'WEBSITE' | 'TELEGRAM_QR' = 'WEBSITE') {
  const offerId = (
    await db.pool
      .query(`INSERT INTO supplier_offers(supplier_id,external_product_id,enabled,product_type,title,
    price_amount,price_currency,stock_count,stock_status,last_synced_at,metadata)
    VALUES('vuavia','8',true,'opaque','Source',1000,'VND',100,'IN_STOCK',now(),'{"deliveryType":"AUTO"}') RETURNING id`)
  ).rows[0]!.id;
  productId = (
    await db.pool.query(
      "INSERT INTO store_products(supplier_offer_id,display_name) VALUES($1,'Draft') RETURNING id",
      [offerId],
    )
  ).rows[0]!.id;
  await new CatalogRepository(db.pool, {
    minMarginBps: 1000,
    maxAgeSeconds: 60,
    lowBalanceVnd: 1,
  }).update(
    productId,
    { version: 1, title: 'Approved shop product', salePriceVnd: 2000, isPublished: true },
    'test:owner',
  );
  if (channel === 'TELEGRAM_QR') {
    payment = new PaymentEngine(
      db.pool,
      new LiveQrPayosAdapter(sdk, { timeoutMs: 1000, maxRetries: 0 }),
      {
        enabled: true,
        mode: 'LIVE',
        channel,
        testMode: false,
        botTestMode: false,
        testUserIds: [],
        customer,
        returnUrl: 'https://shop.example/return',
        cancelUrl: 'https://shop.example/cancel',
        logger: { info() {}, warn() {}, error() {} },
      },
    );
    const repo = new CustomerRepository(db.pool, customer);
    const items = await repo.products(null, 1);
    assert.equal(items.items.length, 1);
    return payment.checkout(items.items[0]!.id, '101', randomUUID(), 2);
  }
  const quote = await payment.websiteQuote(customerId, [{ productId, quantity: 2 }]);
  return payment.websiteCheckout(customerId, productId, randomUUID(), 2, quote.quoteToken);
}
async function paid() {
  const request = requests[0]!;
  const data = {
    orderCode: request.orderCode,
    amount: request.amount,
    paymentLinkId: `link-${request.orderCode}`,
    reference: `receipt-${request.orderCode}`,
    currency: 'VND',
    description: request.description,
    accountNumber: 'ISOLATED',
    transactionDateTime: '2026-11-19 00:00:00',
    code: '00',
    desc: 'fixture',
  };
  const body = {
    code: '00',
    desc: 'fixture',
    success: true,
    data,
    signature: await sdk.crypto.createSignatureFromObj(data, sdk.checksumKey),
  };
  await assert.rejects(payment.webhook({ ...body, signature: 'invalid' }));
  await Promise.all(Array.from({ length: 4 }, () => payment.webhook(body)));
  assert.equal(
    (await db.pool.query("SELECT count(*)::int n FROM worker_jobs WHERE kind='PURCHASE'")).rows[0]!
      .n,
    1,
  );
}
async function deliver() {
  for (;;) {
    const claim = await worker.claimDelivery();
    if (!claim) break;
    await worker.processDelivery(claim);
  }
}

test('signed payOS + concurrent Workers produce one AUTO POST, encrypted fulfillment and persistent owner-only website download', async () => {
  const view = await product();
  assert.equal(await worker.claimPurchase(), null);
  assert.equal(posts, 0);
  await paid();
  const claims = await Promise.all(Array.from({ length: 8 }, () => worker.claimPurchase()));
  assert.equal(claims.filter(Boolean).length, 1);
  const claim = claims.find(Boolean)!;
  const processing = await Promise.allSettled([
    worker.processPurchase(claim),
    worker.processPurchase(claim),
  ]);
  assert.equal(processing.filter((result) => result.status === 'fulfilled').length, 1);
  assert.equal(posts, 1);
  const f = (await db.pool.query('SELECT * FROM fulfillments')).rows[0]!;
  assert.doesNotMatch(f.ciphertext.toString('utf8'), /PRIVATE_PASSWORD/);
  assert.deepEqual(
    JSON.parse(
      decryptUtf8(
        {
          ciphertext: f.ciphertext.toString('base64'),
          nonce: f.nonce.toString('base64'),
          authTag: f.auth_tag.toString('base64'),
          keyVersion: f.key_version,
        },
        key,
        `${claim.orderId}:${claim.ownerId}`,
      ),
    ),
    [`raw-item-${sequence}-1|PRIVATE_PASSWORD_1`, `opaque-token-${sequence}-2`],
  );
  await deliver();
  assert.equal(sent, 0);
  assert.equal(posts, 1);
  assert.equal(
    (await db.pool.query('SELECT fulfillment_state FROM orders')).rows[0]!.fulfillment_state,
    'DELIVERED',
  );
  const access = new CustomerOrderAccess(db.pool, 'https://shop.example');
  for (let n = 0; n < 2; n++)
    assert.equal(
      await access.downloadForCustomer(customerId, view.publicCode, () => 'owner-download'),
      'owner-download',
    );
  await assert.rejects(
    access.downloadForCustomer(randomUUID(), view.publicCode, () => 'forbidden'),
  );
  await assert.rejects(
    db.pool.query("UPDATE supplier_purchases SET supplier_order_code='999'"),
    /VUAVIA_ORDER_REFERENCE_IMMUTABLE/,
  );
  assert.equal(posts, 1);
});
test('MANUAL polls exact reference with backoff, survives concurrent pollers and uses common website fulfillment', async () => {
  scenario = 'MANUAL';
  await product();
  await paid();
  await worker.purchaseTick();
  assert.equal(posts, 1);
  assert.equal(await worker.pollPendingSupplierOrders(), 0);
  await db.pool.query('UPDATE supplier_purchases SET supplier_next_poll_at=now()');
  await worker.pollPendingSupplierOrders();
  assert.equal(gets, 1);
  assert.equal(
    (await db.pool.query('SELECT supplier_poll_count FROM supplier_purchases')).rows[0]!
      .supplier_poll_count,
    1,
  );
  externalStatus = 'DELIVERED';
  await db.pool.query('UPDATE supplier_purchases SET supplier_next_poll_at=now()');
  await Promise.all([worker.pollPendingSupplierOrders(), worker.pollPendingSupplierOrders()]);
  await deliver();
  assert.equal(posts, 1);
  assert.equal(gets, 2);
  assert.equal(sent, 0);
  assert.equal(
    (await db.pool.query('SELECT fulfillment_state FROM orders')).rows[0]!.fulfillment_state,
    'DELIVERED',
  );
  assert.equal((await db.pool.query('SELECT count(*)::int n FROM fulfillments')).rows[0]!.n, 1);
});
test('unknown outcome, invalid delivery, amount drift, HTTP 5xx and documented errors never buy again', async () => {
  // Each case gets a new isolated order identity and a clean queue, never real transports.
  for (const outcome of [
    'timeout',
    'unknown',
    'empty',
    'price',
    'stock',
    'balance',
    '401',
    '500',
  ] as const) {
    scenario = outcome;
    await product();
    await paid();
    await worker.purchaseTick();
    assert.equal(posts, 1);
    await worker.recover();
    assert.equal(await worker.claimPurchase(), null);
    assert.equal((await db.pool.query('SELECT count(*)::int n FROM fulfillments')).rows[0]!.n, 0);
    const state = (await db.pool.query('SELECT purchase_state,payment_state FROM orders')).rows[0]!;
    assert.equal(state.payment_state, 'PAID');
    assert.equal(
      state.purchase_state,
      ['stock', 'balance', '401'].includes(outcome) ? 'PURCHASE_FAILED' : 'RECONCILING',
    );
    if (outcome === 'unknown' || outcome === 'empty' || outcome === 'price')
      assert.equal(
        (await db.pool.query('SELECT supplier_order_code FROM supplier_purchases')).rows[0]!
          .supplier_order_code,
        String(sequence),
      );
    await db.pool.query(
      'TRUNCATE customers,store_products,supplier_offers,orders,worker_jobs,payments,payment_intents,payment_event_inbox,payment_events CASCADE',
    );
    customerId = String(
      (await db.pool.query('INSERT INTO customers DEFAULT VALUES RETURNING id')).rows[0]!.id,
    );
    requests = [];
    posts = 0;
    sequence++;
  }
});
test('crash after durable dispatch intent fences restart; no automatic redispatch', async () => {
  await product();
  await paid();
  const claim = (await worker.claimPurchase())!;
  await db.pool.query('UPDATE purchase_attempts SET dispatch_started_at=now()');
  await db.pool.query(
    "UPDATE worker_jobs SET lease_expires_at=now()-interval '1 second' WHERE state='RUNNING'",
  );
  await worker.recover();
  assert.equal(await worker.claimPurchase(), null);
  await assert.rejects(worker.processPurchase(claim), /STALE_LEASE/);
  assert.equal(posts, 0);
  assert.equal(
    (await db.pool.query('SELECT purchase_state FROM orders')).rows[0]!.purchase_state,
    'RECONCILING',
  );
});
test('Telegram uses the same purchase and encrypted delivery pipeline; delivery replay cannot purchase twice', async () => {
  await product('TELEGRAM_QR');
  await paid();
  await worker.purchaseTick();
  await deliver();
  await deliver();
  assert.equal(posts, 1);
  assert.equal(sent, 2);
  assert.equal(
    (await db.pool.query('SELECT fulfillment_state FROM orders')).rows[0]!.fulfillment_state,
    'DELIVERED',
  );
});
test('Admin routes require auth, redact payload, enforce owner reconciliation and audit exact reference binding', async () => {
  assert.equal((await app.inject({ url: '/admin/suppliers/vuavia/status' })).statusCode, 401);
  const headers = { authorization: 'Bearer admin' };
  const detail = await app.inject({ url: `/admin/suppliers/vuavia/orders/${sequence}`, headers });
  assert.equal(detail.statusCode, 200);
  assert.doesNotMatch(detail.body, /PRIVATE_PASSWORD|deliveredItems|isolated-vuavia-key/);
  assert.equal(
    (await app.inject({ url: '/admin/suppliers/vuavia/orders?size=101', headers })).statusCode,
    400,
  );
  assert.equal(
    (
      await app.inject({
        method: 'POST',
        url: '/admin/suppliers/vuavia/refresh',
        headers: { ...headers, origin: 'https://evil.example' },
        payload: { endpoint: 'balance' },
      })
    ).statusCode,
    403,
  );
  scenario = 'timeout';
  await product();
  await paid();
  await worker.purchaseTick();
  const orderId = (await db.pool.query('SELECT id FROM orders')).rows[0]!.id;
  const url = `/admin/suppliers/vuavia/reconciliation/${orderId}/reference`;
  const payload = {
    externalOrderId: sequence,
    verificationReference: 'Supplier ticket TEST-12345 confirmed',
    confirmedWithSupplier: true,
  };
  assert.equal((await app.inject({ method: 'POST', url, headers, payload })).statusCode, 403);
  assert.equal(
    (await app.inject({ method: 'POST', url, headers: { authorization: 'Bearer owner' }, payload }))
      .statusCode,
    200,
  );
  assert.equal(
    (
      await db.pool.query(
        "SELECT count(*)::int n FROM audit_logs WHERE action='VUAVIA_BIND_REFERENCE'",
      )
    ).rows[0]!.n,
    1,
  );
  externalStatus = 'DELIVERED';
  scenario = 'AUTO';
  await worker.pollPendingSupplierOrders();
  await deliver();
  assert.equal(posts, 1);
  assert.equal(
    (await db.pool.query('SELECT fulfillment_state FROM orders')).rows[0]!.fulfillment_state,
    'DELIVERED',
  );
});
test('MANUAL poll limits and unknown statuses require intervention without a second POST', async () => {
  scenario = 'MANUAL';
  await product();
  await paid();
  await worker.purchaseTick();
  await db.pool.query(
    'UPDATE supplier_purchases SET supplier_poll_count=19,supplier_next_poll_at=now()',
  );
  await worker.pollPendingSupplierOrders();
  const row = (
    await db.pool.query('SELECT supplier_poll_enabled,last_error_code FROM supplier_purchases')
  ).rows[0]!;
  assert.deepEqual(row, {
    supplier_poll_enabled: false,
    last_error_code: 'VUAVIA_PENDING_TOO_LONG',
  });
  assert.equal(await worker.pollPendingSupplierOrders(), 0);
  assert.equal(posts, 1);
  assert.equal(
    (await new FulfillmentReadRepository(db.pool).list({ attentionOnly: true })).total,
    1,
  );
});
test('unknown poll status and empty deliveredItems halt polling and alert without re-purchasing', async () => {
  scenario = 'MANUAL';
  await product();
  await paid();
  await worker.purchaseTick();
  for (const outcome of ['unknown', 'empty'] as const) {
    externalStatus = outcome === 'unknown' ? 'NEW_STATUS' : 'DELIVERED';
    scenario = outcome;
    await db.pool.query(
      'UPDATE supplier_purchases SET supplier_poll_enabled=true,supplier_next_poll_at=now()',
    );
    await worker.pollPendingSupplierOrders();
    assert.equal(
      (await db.pool.query('SELECT supplier_poll_enabled FROM supplier_purchases')).rows[0]!
        .supplier_poll_enabled,
      false,
    );
    assert.equal((await db.pool.query('SELECT count(*)::int n FROM fulfillments')).rows[0]!.n, 0);
  }
  assert.equal(posts, 1);
});
test('retrying Telegram delivery only reuses the encrypted entitlement/outbox', async () => {
  await product('TELEGRAM_QR');
  await paid();
  await worker.purchaseTick();
  deliveryBlocked = true;
  await deliver();
  const orderId = (await db.pool.query('SELECT id FROM orders')).rows[0]!.id;
  await new FulfillmentReadRepository(db.pool).retryDelivery(orderId, 'test:owner');
  deliveryBlocked = false;
  await deliver();
  assert.equal(posts, 1);
  assert.equal(sent, 2);
  assert.equal(
    (await db.pool.query('SELECT fulfillment_state FROM orders')).rows[0]!.fulfillment_state,
    'DELIVERED',
  );
});

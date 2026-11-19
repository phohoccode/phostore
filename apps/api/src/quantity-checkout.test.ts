import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import pino from 'pino';
import { isolatedTestDatabase } from '@sumistore/database';
import { CatalogRepository } from '@sumistore/catalog';
import { CustomerRepository } from '@sumistore/customer';
import {
  PaymentEngine,
  createPaymentRuntime,
  websiteCheckoutOwner,
  type PaymentView,
} from '@sumistore/payments';
import { LiveQrPayosAdapter, liveSdk, type CreateQrRequest } from '@sumistore/payos';
import { createApi } from './server.js';

let db: Awaited<ReturnType<typeof isolatedTestDatabase>>;
before(async () => {
  db = await isolatedTestDatabase();
});
after(async () => {
  await db?.close();
});

test('website quantity checkout uses the existing signed payOS adapter, immutable totals and one verified capture', async () => {
  const customer = {
    callbackSecret: 'quantity-checkout-isolated-secret-at-least-32',
    maxAgeSeconds: 3600,
    quantityMax: 10,
  };
  const category = (
    await db.pool.query(
      "INSERT INTO categories(supplier_category_id,name) VALUES('quantity-fixture','Fixture') RETURNING id",
    )
  ).rows[0]!.id;
  const supplier = (
    await db.pool.query(
      "INSERT INTO supplier_products(supplier_product_id,category_id,name,cost_price_vnd,stock_qty,stock_status,supplier_active) VALUES('quantity-fixture',$1,'PRIVATE_SUPPLIER',1000,1000,'IN_STOCK',true) RETURNING id",
      [category],
    )
  ).rows[0]!.id;
  const shop = (
    await db.pool.query(
      "INSERT INTO store_products(supplier_product_id,display_name) VALUES($1,'Fixture') RETURNING id",
      [supplier],
    )
  ).rows[0]!.id;
  await new CatalogRepository(db.pool, {
    maxAgeSeconds: 3600,
    minMarginBps: 1000,
    lowBalanceVnd: 1,
  }).update(
    shop,
    {
      version: 1,
      title: 'Gói đã duyệt',
      description: 'Mô tả',
      salePriceVnd: 10000,
      isPublished: true,
    },
    'test:owner',
  );
  const product = (await new CustomerRepository(db.pool, customer).products(null, 1)).items[0]!;
  // Controlled signed HTTP fixtures only. These strings are not bank QR codes.
  const requests: CreateQrRequest[] = [];
  const canceled = new Set<number>();
  const sdk = liveSdk({
    clientId: 'isolated-client',
    apiKey: 'isolated-api',
    checksumKey: 'isolated-quantity-checksum',
    baseURL: 'https://provider.example',
    fetchImpl: async (url, init) => {
      let data: Record<string, unknown>;
      if (String(url).endsWith('/payment-requests')) {
        const request = JSON.parse(String(init?.body)) as CreateQrRequest;
        requests.push(request);
        data = {
          ...request,
          currency: 'VND',
          status: 'PENDING',
          paymentLinkId: `fixture-link-${request.orderCode}`,
          checkoutUrl: `https://provider.example/checkout/${request.orderCode}`,
          qrCode: `ISOLATED_QR_FIXTURE|${request.orderCode}|${request.amount}|${request.description}`,
        };
      } else {
        const orderCode = Number(String(url).match(/payment-requests\/(\d+)/)?.[1]);
        const request = requests.find((r) => r.orderCode === orderCode)!;
        assert.ok(request, 'unexpected provider request');
        if (String(url).endsWith('/cancel')) canceled.add(orderCode);
        data = {
          id: `fixture-link-${orderCode}`,
          orderCode,
          amount: request.amount,
          amountPaid: 0,
          amountRemaining: request.amount,
          status: canceled.has(orderCode) ? 'CANCELLED' : 'PENDING',
          transactions: [],
        };
      }
      return new Response(
        JSON.stringify({
          code: '00',
          desc: 'isolated fixture',
          data,
          signature: await sdk.crypto.createSignatureFromObj(data, sdk.checksumKey),
        }),
      );
    },
  });
  let now = new Date();
  const payments = new PaymentEngine(
    db.pool,
    new LiveQrPayosAdapter(sdk, { timeoutMs: 1000, maxRetries: 0 }),
    {
      enabled: true,
      mode: 'LIVE',
      channel: 'WEBSITE',
      testMode: false,
      botTestMode: false,
      testUserIds: [],
      returnUrl: 'https://shop.example/payment/return',
      cancelUrl: 'https://shop.example/payment/cancel',
      customer,
      now: () => now,
    },
  );
  const websiteOwner = (await db.pool.query('INSERT INTO customers DEFAULT VALUES RETURNING id'))
    .rows[0].id as string;
  const checkoutOwners = new Map<string, string>();
  for (const quantity of [1, 2, 3, 5, 10]) {
    checkoutOwners.set(
      `website-quantity-${quantity}`,
      (await db.pool.query('INSERT INTO customers DEFAULT VALUES RETURNING id')).rows[0].id,
    );
  }
  const app = createApi({
    logger: pino({ level: 'silent' }),
    payments,
    verifyCustomer: async (request) => ({
      customerId: String(request.headers['x-test-customer'] ?? websiteOwner),
      subject: 'quantity-test',
      email: null,
    }),
  });
  const checkout = (checkoutKey: string, quantity: unknown, extra = {}) =>
    app.inject({
      method: 'POST',
      url: '/checkout',
      headers: { 'x-test-customer': checkoutOwners.get(checkoutKey) ?? websiteOwner },
      payload: { productToken: product.id, checkoutKey, quantity, ...extra },
    });
  try {
    const views: PaymentView[] = [];
    for (const quantity of [1, 2, 3, 5, 10]) {
      const key = `website-quantity-${quantity}`;
      const response = await checkout(key, quantity);
      assert.equal(response.statusCode, 200, response.body);
      const view = response.json().data;
      views.push(view);
      assert.equal(view.productId, shop);
      assert.equal(view.quantity, quantity);
      assert.equal(view.unitPriceVnd, 10000);
      assert.equal(view.amountVnd, 10000 * quantity);
      assert.equal(view.policy, 'NONE');
      const request = requests.at(-1)!;
      assert.equal(request.amount, 10000 * quantity);
      assert.equal(request.description, view.publicCode);
      assert.equal(request.expiredAt, Math.floor(Date.parse(view.expiresAt) / 1000));
      assert.equal(
        view.qrPayload,
        `ISOLATED_QR_FIXTURE|${request.orderCode}|${request.amount}|${view.publicCode}`,
      );
      assert.equal(view.checkoutUrl, `https://provider.example/checkout/${request.orderCode}`);
      assert.equal(
        (
          await app.inject({
            url: `/checkout/${view.token}`,
            headers: { 'x-test-customer': checkoutOwners.get(key)! },
          })
        ).json().data.token,
        view.token,
      );
      assert.doesNotMatch(
        response.body,
        /PRIVATE_SUPPLIER|checksum|apiKey|supplierProduct|owner_telegram/,
      );
    }
    // Pausing new purchases must not strand an existing website payment.
    const purchasesPaused = new PaymentEngine(
      db.pool,
      new LiveQrPayosAdapter(sdk, { timeoutMs: 1000, maxRetries: 0 }),
      {
        enabled: true,
        mode: 'LIVE',
        channel: 'WEBSITE',
        purchaseRuntimeEnabled: false,
        testMode: false,
        botTestMode: false,
        testUserIds: [],
        returnUrl: 'https://shop.example/payment/return',
        cancelUrl: 'https://shop.example/payment/cancel',
        customer,
        now: () => now,
      },
    );
    const existingView = views[0]!;
    const existingOwner = checkoutOwners.get('website-quantity-1')!;
    assert.equal((await purchasesPaused.websiteStatus(existingView.token)).status, 'PENDING');
    assert.equal(
      (await purchasesPaused.websiteStatusForCustomer(existingView.token, existingOwner)).token,
      existingView.token,
    );
    assert.equal(
      (await purchasesPaused.websiteStatusForCustomerOrder(existingView.publicCode, existingOwner)).token,
      existingView.token,
    );
    await assert.rejects(
      purchasesPaused.websiteStatusForCustomer(existingView.token, websiteOwner),
      /PAYMENT_NOT_FOUND/,
    );
    const pausedApp = createApi({
      logger: pino({ level: 'silent' }),
      payments: purchasesPaused,
      verifyCustomer: async () => ({ customerId: existingOwner, subject: 'paused-purchases', email: null }),
    });
    try {
      assert.equal((await pausedApp.inject({ url: `/checkout/${existingView.token}` })).statusCode, 200);
      assert.equal((await pausedApp.inject({
        method: 'POST', url: '/checkout/quote',
        payload: { items: [{ productId: shop, quantity: 1 }] },
      })).statusCode, 503);
      assert.equal((await pausedApp.inject({
        method: 'POST', url: '/checkout',
        payload: { productId: shop, idempotencyKey: 'paused-new-checkout', quantity: 1 },
      })).statusCode, 503);
      assert.equal(requests.length, 5, 'read-only status must not create payment links');
    } finally {
      await pausedApp.close();
    }
    const repeated = await Promise.all(
      Array.from({ length: 20 }, () => checkout('website-quantity-3', 3)),
    );
    assert.ok(
      repeated.every((r) => r.statusCode === 200 && r.json().data.token === views[2]!.token),
    );
    assert.equal(requests.length, 5);
    assert.equal((await checkout('website-quantity-3', 2)).statusCode, 409);
    const changedQuantity = await checkout('another-key-same-owner', 2, {});
    assert.equal(changedQuantity.statusCode, 200);
    assert.equal(
      (await checkout('another-key-same-owner-different-quantity', 3)).json().error,
      'ACTIVE_ORDER_DIFFERENT_QUANTITY',
    );
    await payments.cancel(changedQuantity.json().data.token, websiteCheckoutOwner(websiteOwner));
    for (const quantity of [0, -1, 1.5, '3', 'abc', 101, Number.MAX_SAFE_INTEGER])
      assert.equal((await checkout('invalid-quantity-key', quantity)).statusCode, 400);
    assert.equal((await checkout('above-max-quantity', 11)).statusCode, 422);
    assert.equal((await checkout('injected-unit-price', 3, { unitPriceVnd: 1 })).statusCode, 400);
    await db.pool.query('UPDATE supplier_products SET stock_qty=1');
    assert.equal((await checkout('stock-changed-key', 2)).statusCode, 422);
    await db.pool.query('UPDATE supplier_products SET stock_qty=1000');
    // Reused attempts keep the issued snapshot; new checkouts use the current server price.
    await db.pool.query('UPDATE store_products SET sale_price_vnd=12000');
    assert.equal((await checkout('website-quantity-3', 3)).json().data.amountVnd, 30000);
    assert.equal((await checkout('new-price-quantity', 3)).json().data.amountVnd, 36000);

    const signed = async (index: number, amount = views[index]!.amountVnd) => {
      const request = requests[index]!;
      const data = {
        orderCode: request.orderCode,
        amount,
        paymentLinkId: `fixture-link-${request.orderCode}`,
        currency: 'VND',
        reference: `fixture-bank-ref-${request.orderCode}`,
        description: request.description,
        accountNumber: 'ISOLATED',
        transactionDateTime: now.toISOString(),
        code: '00',
        desc: 'isolated fixture',
      };
      return {
        code: '00',
        desc: 'isolated fixture',
        success: true,
        data,
        signature: await sdk.crypto.createSignatureFromObj(data, sdk.checksumKey),
      };
    };
    const body = await signed(2);
    assert.equal(
      (
        await app.inject({
          method: 'POST',
          url: '/webhooks/payos',
          payload: { ...body, signature: '0'.repeat(64) },
        })
      ).statusCode,
      400,
    );
    assert.equal((await payments.websiteStatus(views[2]!.token)).status, 'PENDING');
    assert.equal(
      (await app.inject({ url: '/payment/success?status=PAID&code=00' })).statusCode,
      200,
    );
    assert.equal((await app.inject({ url: '/payment/cancel?status=CANCELLED' })).statusCode, 200);
    assert.equal((await payments.websiteStatus(views[2]!.token)).status, 'PENDING');
    for (const response of await Promise.all(
      Array.from({ length: 12 }, () =>
        app.inject({ method: 'POST', url: '/webhooks/payos', payload: body }),
      ),
    ))
      assert.equal(response.statusCode, 200);
    assert.equal((await payments.websiteStatus(views[2]!.token)).status, 'PAID');
    assert.equal(
      (await db.pool.query("SELECT count(*)::int n FROM worker_jobs WHERE kind='PURCHASE'"))
        .rows[0]!.n,
      1,
    );
    const wrong = await signed(1, 10000);
    assert.equal(
      (await app.inject({ method: 'POST', url: '/webhooks/payos', payload: wrong })).statusCode,
      200,
    );
    assert.equal((await payments.websiteStatus(views[1]!.token)).status, 'PAYMENT_REVIEW');
    await payments.ingest(
      {
        orderCode: body.data.orderCode,
        linkId: body.data.paymentLinkId,
        reference: 'fixture-stale-pending',
        amount: 0,
        currency: 'VND',
        status: 'PENDING',
        eventKey: 'fixture-stale-pending',
      },
      'RECONCILE',
    );
    assert.equal((await payments.websiteStatus(views[2]!.token)).status, 'PAID');
    assert.equal(
      (
        await payments.cancel(
          views[0]!.token,
          websiteCheckoutOwner(checkoutOwners.get('website-quantity-1')!),
        )
      ).status,
      'CANCELED',
    );
    now = new Date(now.getTime() + 901000);
    assert.equal((await payments.websiteStatus(views[4]!.token)).status, 'EXPIRED');
    assert.equal((await payments.websiteStatus(views[2]!.token)).status, 'PAID');
    const snapshots = (
      await db.pool.query(
        'SELECT o.quantity,o.sale_price_snapshot_vnd,o.total_snapshot_vnd,p.amount_vnd FROM orders o JOIN payments p ON p.order_id=o.id',
      )
    ).rows;
    for (const row of snapshots) {
      assert.equal(
        Number(row.total_snapshot_vnd),
        Number(row.sale_price_snapshot_vnd) * row.quantity,
      );
      assert.equal(Number(row.amount_vnd), Number(row.total_snapshot_vnd));
    }

    // Production API uses a WEBSITE engine, but verified Telegram receipts share
    // the same order-code space/inbox. They must reach Telegram's durable outbox.
    const telegram = new PaymentEngine(
      db.pool,
      new LiveQrPayosAdapter(sdk, { timeoutMs: 1000, maxRetries: 0 }),
      {
        enabled: true,
        mode: 'LIVE',
        channel: 'TELEGRAM_QR',
        testMode: false,
        botTestMode: false,
        testUserIds: [],
        returnUrl: 'https://shop.example/return',
        cancelUrl: 'https://shop.example/cancel',
        customer,
        now: () => now,
      },
    );
    const repo = new CustomerRepository(db.pool, customer);
    const currentProduct = (await repo.product(product.id))!;
    const draft = await repo.drafts.start('101', '101', currentProduct);
    const confirmed = (await repo.drafts.change(
      '101',
      '101',
      draft,
      'CONFIRM',
      currentProduct,
      3,
    ))!;
    const payment = await telegram.checkout(product.id, '101', 'telegram-api-fixture', 3, {
      token: confirmed.token,
      revision: confirmed.revision,
      chat: '101',
    });
    assert.equal(payment.amountVnd, 36000);
    const receipt = await signed(requests.length - 1, payment.amountVnd);
    // signed() receives the explicit amount for this extra Telegram request.
    const response = await app.inject({ method: 'POST', url: '/webhooks/payos', payload: receipt });
    assert.equal(response.statusCode, 200);
    assert.equal((await telegram.status(payment.token, '101')).status, 'PAID');
    const delivered: string[] = [];
    await telegram.notifications(async (owner, view) => {
      delivered.push(`${owner}:${view.status}`);
    });
    assert.deepEqual(delivered, ['101:PAID']);
    assert.equal(
      (
        await db.pool.query(
          "SELECT count(*)::int n FROM payment_notifications WHERE status='PAID' AND sent_at IS NOT NULL",
        )
      ).rows[0]!.n,
      1,
    );
    console.log(
      JSON.stringify({
        check: 'ISOLATED_TELEGRAM_WEBHOOK_VIA_WEBSITE_API',
        requestId: response.headers['x-request-id'],
        httpStatus: response.statusCode,
        unitPriceVnd: payment.unitPriceVnd,
        quantity: payment.quantity,
        amountVnd: payment.amountVnd,
        status: 'PAID',
        telegramNotices: delivered.length,
        providerPosts: requests.length,
        externalProviderPosts: 0,
      }),
    );
  } finally {
    await app.close();
  }
});

test('runtime factory wires live payOS for both channels while preserving Telegram policy metadata', async () => {
  const env = {
    PAYMENT_RUNTIME_MODE: 'live' as const,
    PAYOS_CLIENT_ID: 'isolated-client',
    PAYOS_API_KEY: 'isolated-api',
    PAYOS_CHECKSUM_KEY: 'isolated-checksum',
    PAYOS_BASE_URL: 'https://provider.example',
    PAYOS_REQUEST_TIMEOUT_MS: 1000,
    PAYOS_MAX_RETRIES: 0,
    PAYMENT_RETURN_URL: 'https://shop.example/return',
    PAYMENT_CANCEL_URL: 'https://shop.example/cancel',
    BOT_TEST_MODE: false,
    BOT_TEST_USER_IDS: '',
    PAYMENT_LINK_TTL_SECONDS: 900,
    SALES_MAINTENANCE: false,
    LIVE_READ_ONLY_CONSENT: true,
    SUMISTORE_PARTNER_API_KEY: 'isolated-supplier-key',
    SUMISTORE_BASE_URL: 'https://sumistore.me',
    SUMISTORE_REQUEST_TIMEOUT_MS: 1000,
    SUMISTORE_MAX_RETRIES: 0,
    SUMISTORE_MIN_INTERVAL_MS: 0,
  };
  const customer = {
    callbackSecret: 'runtime-quantity-test-secret-at-least-32',
    maxAgeSeconds: 3600,
  };
  const website = createPaymentRuntime(db.pool, env, { channel: 'WEBSITE', customer });
  const telegram = createPaymentRuntime(db.pool, env, { channel: 'TELEGRAM_QR', customer });
  assert.equal(website.reason, null);
  assert.equal(website.engine.publicWebsiteCheckoutEnabled, true);
  assert.equal(telegram.reason, null);
  assert.equal(telegram.engine.enabled, true);
  assert.equal(telegram.engine.publicWebsiteCheckoutEnabled, false);
  assert.equal((await telegram.engine.health()).policy, 'PLATFORM_COMPLIANCE_BLOCKED');
});

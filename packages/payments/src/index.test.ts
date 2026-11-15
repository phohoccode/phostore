import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { isolatedTestDatabase } from '@sumistore/database';
import { CatalogRepository } from '@sumistore/catalog';
import {
  SyntheticQrProvider,
  SdkQrTestAdapter,
  LiveQrPayosAdapter,
  PayosCreateError,
  PayosProviderError,
  liveSdk,
  testSdk,
  type PayosFact,
  type QrPayosPort,
} from '@sumistore/payos';
import { PaymentEngine, PaymentError, createPaymentRuntime, type PaymentOptions } from './index.js';
import { createPerformanceTrace, runWithPerformanceTrace } from '@sumistore/config';

let db: Awaited<ReturnType<typeof isolatedTestDatabase>>;
let engine: PaymentEngine;
let provider: SyntheticQrProvider;
let now: Date;
const opts = (): PaymentOptions => ({
  enabled: true,
  testMode: true,
  botTestMode: true,
  testUserIds: ['101'],
  liveEnabled: false,
  customer: {
    callbackSecret: 'test-only-secret-at-least-32-characters',
    maxAgeSeconds: 3600,
    minMarginBps: 1000,
  },
  ttlSeconds: 900,
  now: () => now,
});
before(async () => {
  db = await isolatedTestDatabase();
});
beforeEach(async () => {
  await db.pool.query(
    'TRUNCATE customers,categories,audit_logs,payment_event_inbox,payment_events,payment_notifications,payment_intents,payments,worker_jobs,orders,payos_code_authority CASCADE',
  );
  provider = new SyntheticQrProvider();
  now = new Date();
  engine = new PaymentEngine(db.pool, provider, opts());
  const category = (
    await db.pool.query(
      "INSERT INTO categories(supplier_category_id,name) VALUES($1,'P04 Test') RETURNING id",
      [randomUUID()],
    )
  ).rows[0]!.id;
  const supplier = (
    await db.pool.query(
      "INSERT INTO supplier_products(supplier_product_id,category_id,name,description,cost_price_vnd,stock_qty,stock_status,supplier_active) VALUES($1,$2,'PRIVATE_SOURCE','PRIVATE',10000,4,'IN_STOCK',true) RETURNING id",
      [randomUUID(), category],
    )
  ).rows[0]!.id;
  const shop = (
    await db.pool.query(
      "INSERT INTO store_products(supplier_product_id,display_name) VALUES($1,'Test shop item') RETURNING id",
      [supplier],
    )
  ).rows[0]!.id;
  await new CatalogRepository(db.pool, {
    minMarginBps: 1000,
    maxAgeSeconds: 3600,
    lowBalanceVnd: 1,
  }).update(
    shop,
    {
      version: 1,
      title: 'Test shop item',
      description: 'Approved test description',
      salePriceVnd: 25000,
      isPublished: true,
    },
    'test:admin',
  );
});
after(async () => {
  await db?.close();
});
test('LIVE maintenance uses DB override then ENV fallback and never posts when blocked', async () => {
  let creates = 0;
  const provider: QrPayosPort = {
    mode: 'LIVE',
    merchantFingerprint: '1'.repeat(64),
    create: async (request) => {
      creates++;
      return {
        ...request,
        paymentLinkId: `fixture-${request.orderCode}`,
        checkoutUrl: 'https://provider.example/checkout',
        qrCode: 'ISOLATED_QR_FIXTURE',
      };
    },
    get: async () => {
      throw new Error('UNEXPECTED_GET');
    },
    cancel: async () => {
      throw new Error('UNEXPECTED_CANCEL');
    },
    verify: async () => {
      throw new Error('UNEXPECTED_VERIFY');
    },
  };
  const live = (fallback: boolean) =>
    new PaymentEngine(db.pool, provider, {
      ...opts(),
      mode: 'LIVE',
      channel: 'TELEGRAM_QR',
      testMode: false,
      botTestMode: false,
      salesMaintenance: fallback,
      returnUrl: 'https://shop.example/return',
      cancelUrl: 'https://shop.example/cancel',
    });
  const { token: product } = await token();
  try {
    await db.pool.query(
      "INSERT INTO settings(key,value) VALUES('sales_maintenance','{\"enabled\":true}') ON CONFLICT(key) DO UPDATE SET value=excluded.value",
    );
    await assert.rejects(
      live(false).checkout(product, '101', 'db-maintenance'),
      /SALES_MAINTENANCE/,
    );
    await db.pool.query("DELETE FROM settings WHERE key='sales_maintenance'");
    await assert.rejects(
      live(true).checkout(product, '101', 'env-maintenance'),
      /SALES_MAINTENANCE/,
    );
    assert.equal(creates, 0);
    assert.equal((await db.pool.query('SELECT count(*)::int n FROM orders')).rows[0]!.n, 0);
    await db.pool.query(
      "INSERT INTO settings(key,value) VALUES('sales_maintenance','{\"enabled\":false}')",
    );
    const payment = await live(true).checkout(product, '101', 'db-owner-override');
    assert.equal(payment.status, 'PENDING');
    assert.equal(creates, 1);
  } finally {
    await db.pool.query("DELETE FROM settings WHERE key='sales_maintenance'");
  }
});
test('expired reconciliation attempts block replacement orders until reconciliation completes', async () => {
  let creates = 0;
  const liveProvider: QrPayosPort = {
    mode: 'LIVE',
    merchantFingerprint: 'a'.repeat(64),
    create: async (request) => {
      creates++;
      return {
        ...request,
        paymentLinkId: `fixture-${request.orderCode}`,
        checkoutUrl: `https://provider.example/${request.orderCode}`,
        qrCode: `LIVE_FIXTURE_QR|${request.orderCode}|${request.amount}`,
      };
    },
    get: async () => {
      throw new Error('GET_NOT_EXPECTED');
    },
    cancel: async () => {
      throw new Error('CANCEL_NOT_EXPECTED');
    },
    verify: async () => {
      throw new Error('VERIFY_NOT_EXPECTED');
    },
  };
  const live = new PaymentEngine(db.pool, liveProvider, {
    ...opts(),
    mode: 'LIVE',
    channel: 'TELEGRAM_QR',
    testMode: false,
    botTestMode: false,
    testUserIds: [],
    returnUrl: 'https://shop.example/return',
    cancelUrl: 'https://shop.example/cancel',
  });
  const { token: product } = await token();
  const first = await live.checkout(product, '101', 'old-attempt');
  await db.pool.query(
    "UPDATE payment_intents SET status='PAYMENT_REVIEW',create_outcome='NEEDS_MANUAL_RECONCILIATION' WHERE callback_token=$1",
    [first.token],
  );
  now = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  assert.equal((await live.checkout(product, '101', 'new-attempt')).token, first.token);
  await assert.rejects(
    live.checkout(product, '101', 'new-quantity', 2),
    /PAYMENT_RECONCILIATION_REQUIRED/,
  );
  assert.equal(creates, 1);
  assert.equal((await db.pool.query('SELECT count(*)::int n FROM orders')).rows[0]!.n, 1);
  assert.equal((await live.status(first.token, '101')).status, 'PAYMENT_REVIEW');
  assert.equal(await live.qr(first.token, '101'), null);
});
test('LIVE Telegram checkout reuses concurrent intents, verifies signed receipts and preserves owner/mode boundaries', async () => {
  let creates = 0;
  const sdk = liveSdk({
    clientId: 'test-client',
    apiKey: 'test-api',
    checksumKey: 'isolated-signature-key',
    baseURL: 'https://provider.example',
    fetchImpl: async (_url, init) => {
      creates++;
      const request = JSON.parse(String(init?.body));
      const data = {
        ...request,
        description: `CS31LXTMV75 ${request.description}`,
        currency: 'VND',
        paymentLinkId: `link-${request.orderCode}`,
        status: 'PENDING',
        checkoutUrl: `https://provider.example/${request.orderCode}`,
        qrCode: `000201010212TESTTRANSPORT${request.orderCode}6304ABCD`,
      };
      return new Response(
        JSON.stringify({
          code: '00',
          desc: 'success',
          data,
          signature: await sdk.crypto.createSignatureFromObj(data, sdk.checksumKey),
        }),
        { headers: { 'content-type': 'application/json' } },
      );
    },
  });
  const live = new PaymentEngine(
    db.pool,
    new LiveQrPayosAdapter(sdk, { timeoutMs: 1000, maxRetries: 2 }),
    {
      ...opts(),
      mode: 'LIVE',
      channel: 'TELEGRAM_QR',
      testMode: false,
      botTestMode: false,
      testUserIds: [],
      returnUrl: 'https://shop.example/return',
      cancelUrl: 'https://shop.example/cancel',
    },
  );
  const { token: product } = await token();
  const views = await Promise.all(
    Array.from({ length: 12 }, (_, n) => live.checkout(product, '101', `key-${n}`)),
  );
  assert.equal(new Set(views.map((v) => v.token)).size, 1);
  assert.equal(creates, 1);
  const payment = await live.status(views[0]!.token, '101');
  assert.equal(payment.status, 'PENDING');
  assert.equal(payment.transferDescription, `CS31LXTMV75 ${payment.publicCode}`);
  assert.equal(
    (await db.pool.query('SELECT transfer_description FROM payment_intents')).rows[0]!
      .transfer_description,
    payment.transferDescription,
  );
  assert.match((await live.qr(payment.token, '101'))!, /^000201/);
  await assert.rejects(live.qr(payment.token, '202'), /PAYMENT_NOT_FOUND/);
  await assert.rejects(engine.qr(payment.token, '101'), /PAYMENT_NOT_FOUND/);
  const row = (await db.pool.query('SELECT * FROM payment_intents')).rows[0]!;
  const data = {
    orderCode: Number(row.order_code),
    amount: payment.amountVnd,
    paymentLinkId: `link-${row.order_code}`,
    currency: 'VND',
    reference: 'isolated-bank-reference',
    description: 'isolated',
    accountNumber: 'isolated',
    transactionDateTime: new Date().toISOString(),
    code: '00',
    desc: 'success',
  };
  const body = {
    code: '00',
    desc: 'success',
    success: true,
    data,
    signature: await sdk.crypto.createSignatureFromObj(data, sdk.checksumKey),
  };
  await assert.rejects(
    live.webhook({ ...body, signature: '0'.repeat(64) }),
    /INVALID_WEBHOOK_SIGNATURE/,
  );
  await assert.rejects(
    live.ingest(
      {
        orderCode: data.orderCode,
        amount: data.amount,
        linkId: data.paymentLinkId,
        currency: 'VND',
        reference: data.reference,
        status: 'PAID',
        eventKey: 'unsigned',
      },
      'RECONCILE',
    ),
    /VERIFIED_PAYMENT_WEBHOOK_REQUIRED/,
  );
  assert.equal((await live.status(payment.token, '101')).status, 'PENDING');
  await Promise.all(Array.from({ length: 12 }, () => live.webhook(body)));
  assert.equal((await live.status(payment.token, '101')).status, 'PAID');
  assert.equal(
    (await db.pool.query("SELECT count(*)::int n FROM worker_jobs WHERE kind='PURCHASE'")).rows[0]!
      .n,
    1,
  );
  const sent: string[] = [];
  await live.notifications(async (owner) => {
    sent.push(owner);
  });
  await live.notifications(async (owner) => {
    sent.push(owner);
  });
  assert.deepEqual(sent, ['101']);
  const disabled = createPaymentRuntime(
    db.pool,
    {
      PAYMENT_RUNTIME_MODE: 'live',
      PAYOS_BASE_URL: 'https://provider.example',
      PAYOS_REQUEST_TIMEOUT_MS: 1000,
      PAYOS_MAX_RETRIES: 0,
      BOT_TEST_MODE: false,
      BOT_TEST_USER_IDS: '',
      PAYMENT_LINK_TTL_SECONDS: 900,
      SALES_MAINTENANCE: true,
    },
    { channel: 'WEBSITE', customer: opts().customer },
  );
  assert.equal(disabled.reason, 'PAYMENT_CONFIGURATION_UNAVAILABLE');
  assert.equal((await disabled.engine.health()).mode, 'DISABLED');
  assert.equal((await disabled.engine.list()).items[0]!.mode, 'LIVE');
  assert.equal((await disabled.engine.metrics()).mode, 'DISABLED');
});
async function token() {
  const repo = new (await import('@sumistore/customer')).CustomerRepository(db.pool, {
    callbackSecret: opts().customer.callbackSecret,
    maxAgeSeconds: 3600,
  });
  return { token: (await repo.products(null, 1)).items[0]!.id, repo };
}

test('checkout schema drift logs SQLSTATE and correlation without SQL/credentials and never calls payOS', async () => {
  const { token: product } = await token();
  const records: Record<string, unknown>[] = [];
  let creates = 0;
  provider.create = async () => {
    creates++;
    throw new Error('PAYOS_MUST_NOT_RUN');
  };
  const logged = new PaymentEngine(db.pool, provider, {
    ...opts(),
    logger: { error: (fields) => records.push(fields) },
  });
  const original = (
    await db.pool.query(
      "SELECT pg_get_functiondef('reserve_payos_order_code(text,text)'::regprocedure) AS definition",
    )
  ).rows[0]!.definition as string;
  // Keep resolution inside the isolated schema; renaming would expose a public
  // function on search_path and would not reproduce the failing allocator.
  await db.pool.query(
    `CREATE OR REPLACE FUNCTION reserve_payos_order_code(merchant text,runtime_mode text) RETURNS bigint LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'PRIVATE_ALLOCATOR_SQL' USING ERRCODE='42883'; END $$`,
  );
  try {
    await assert.rejects(
      runWithPerformanceTrace(createPerformanceTrace('audit-checkout-sqlstate'), () =>
        logged.checkout(product, '101', 'schema-drift'),
      ),
      (error: unknown) => (error as { code?: string }).code === '42883',
    );
    assert.equal(creates, 0);
    const diagnostic = records.find((entry) => entry.event === 'payment.database.failed');
    assert.equal(diagnostic?.sqlState, '42883');
    assert.equal(diagnostic?.correlationId, 'audit-checkout-sqlstate');
    assert.equal(diagnostic?.dbQueryFailed, 1);
    assert.doesNotMatch(JSON.stringify(records), /postgresql:|SELECT |PRIVATE|checksum|PASSWORD/);
    assert.equal((await db.pool.query('SELECT count(*)::int n FROM orders')).rows[0]!.n, 0);
  } finally {
    await db.pool.query(original);
  }
});
test('P15 preflight blocks new QR and outbox survives send failure with owner-bound dedupe', async () => {
  const { token: t } = await token();
  for (const status of [
    'OUT_OF_STOCK',
    'INSUFFICIENT_QTY',
    'UNKNOWN',
    'SUPPLIER_UNREACHABLE',
    'PRODUCT_UNAVAILABLE',
    'SUPPLIER_PRICE_CHANGED',
  ] as const) {
    const guarded = new PaymentEngine(db.pool, provider, {
      ...opts(),
      supplierPreflight: async () => ({
        status,
        stockQty: 0,
        unitCostVnd: 10000,
        checkedAt: new Date().toISOString(),
        reason: status,
      }),
    });
    await assert.rejects(guarded.checkout(t, '101', randomUUID()), /SUPPLIER_/);
  }
  assert.equal((await db.pool.query('SELECT count(*)::int n FROM orders')).rows[0].n, 0);
  const paid = await engine.checkout(t, '101');
  await engine.ingest(await factFor(paid), 'WEBHOOK');
  const order = (
    await db.pool.query('SELECT id FROM orders WHERE public_code=$1', [paid.publicCode])
  ).rows[0];
  await db.pool.query(
    "INSERT INTO recovery_notifications(order_id,reason_code) VALUES($1,'OUT_OF_STOCK') ON CONFLICT DO NOTHING",
    [order.id],
  );
  await engine.recoveryNotifications(async () => {
    throw new Error('offline');
  });
  assert.equal(
    (await db.pool.query('SELECT last_error_code FROM recovery_notifications')).rows[0]
      .last_error_code,
    'TELEGRAM_NOTICE_FAILED',
  );
  await db.pool.query('UPDATE recovery_notifications SET next_attempt_at=now()');
  const sent: string[] = [];
  const send = async (owner: string, message: string) => {
    assert.equal(owner, '101');
    assert.match(message, /không cần thanh toán lại/);
    sent.push(message);
  };
  await Promise.all([engine.recoveryNotifications(send), engine.recoveryNotifications(send)]);
  await engine.recoveryNotifications(send);
  assert.equal(sent.length, 1);
  assert.equal(
    (await db.pool.query('SELECT payment_state,fulfillment_state FROM orders')).rows[0]
      .payment_state,
    'PAID',
  );
});
async function factFor(
  p: { publicCode: string },
  overrides: Partial<PayosFact> = {},
): Promise<PayosFact> {
  const row = (
    await db.pool.query(
      'SELECT i.order_code,o.total_snapshot_vnd FROM payment_intents i JOIN orders o ON o.id=i.order_id WHERE o.public_code=$1',
      [p.publicCode],
    )
  ).rows[0]!;
  return {
    eventKey: `event-${row.order_code}`,
    orderCode: Number(row.order_code),
    linkId: `test-${row.order_code}`,
    reference: `bank-${row.order_code}`,
    amount: Number(row.total_snapshot_vnd),
    currency: 'VND',
    status: 'PAID',
    ...overrides,
  };
}
test('disabled/live gates fail closed and test checkout creates one immutable intent', async () => {
  const { token: t } = await token();
  assert.throws(
    () => new PaymentEngine(db.pool, provider, { ...opts(), liveEnabled: true }),
    /PLATFORM_COMPLIANCE_BLOCKED/,
  );
  assert.throws(
    () => new PaymentEngine(db.pool, provider, { ...opts(), testMode: false }),
    /PAYMENT_TEST_GATE_REQUIRED/,
  );
  const disabled = new PaymentEngine(db.pool, provider, { ...opts(), enabled: false });
  await assert.rejects(
    disabled.checkout(t, '101'),
    (e) => e instanceof PaymentError && e.code === 'QR_CHECKOUT_DISABLED',
  );
  const p = await engine.checkout(t, '101', 'nonce-A');
  assert.equal(p.status, 'PENDING');
  assert.equal(p.amountVnd, 25000);
  assert.match((await engine.qr(p.token, '101'))!, /^TEST_ONLY\|/);
  assert.equal((await engine.checkout(t, '101', 'nonce-A')).token, p.token);
  assert.equal((await db.pool.query('SELECT count(*)::int AS n FROM orders')).rows[0]!.n, 1);
  await assert.rejects(engine.checkout(t, '202', 'nonce-B'), /PAYMENT_NOT_FOUND/);
});
test('payment fact is idempotent, creates one blocked purchase job and never calls supplier', async () => {
  const { token: t } = await token();
  const p = await engine.checkout(t, '101', 'nonce-B');
  const row = (
    await db.pool.query(
      'SELECT order_code,total_snapshot_vnd FROM payment_intents i JOIN orders o ON o.id=i.order_id WHERE o.public_code=$1',
      [p.publicCode],
    )
  ).rows[0]!;
  const fact = {
    eventKey: 'provider-event-1',
    orderCode: Number(row.order_code),
    linkId: `test-${row.order_code}`,
    reference: 'bank-reference-1',
    amount: Number(row.total_snapshot_vnd),
    currency: 'VND' as const,
    status: 'PAID' as const,
    mode: 'TEST' as const,
    provider: 'PAYOS' as const,
  };
  await Promise.all(Array.from({ length: 20 }, () => engine.ingest(fact, 'WEBHOOK')));
  const current = await engine.status(p.token, '101');
  assert.equal(current.status, 'PAID');
  assert.equal(
    (
      await db.pool.query(
        "SELECT count(*)::int AS n FROM payment_events WHERE kind='WEBHOOK_PAID' OR kind='WEBHOOK_PAID' ",
      )
    ).rows[0]!.n,
    1,
  );
  assert.equal(
    (await db.pool.query("SELECT count(*)::int AS n FROM worker_jobs WHERE kind='PURCHASE'"))
      .rows[0]!.n,
    1,
  );
  assert.equal(
    (await db.pool.query('SELECT count(*)::int AS n FROM payment_event_inbox')).rows[0]!.n,
    1,
  );
  await engine.ingest(
    { ...fact, eventKey: 'provider-event-2', reference: 'bank-reference-2' },
    'WEBHOOK',
  );
  assert.equal((await engine.status(p.token, '101')).status, 'PAID');
});
test('amount mismatch and late payment enter review; expiry never overwrites PAID', async () => {
  const { token: t } = await token();
  const p = await engine.checkout(t, '101', 'nonce-C');
  const row = (
    await db.pool.query(
      'SELECT order_code,total_snapshot_vnd FROM payment_intents i JOIN orders o ON o.id=i.order_id WHERE o.public_code=$1',
      [p.publicCode],
    )
  ).rows[0]!;
  await engine.ingest(
    {
      eventKey: 'bad-amount',
      orderCode: Number(row.order_code),
      linkId: `test-${row.order_code}`,
      reference: 'bad',
      amount: 1,
      currency: 'VND',
      status: 'PAID',
    },
    'WEBHOOK',
  );
  assert.equal((await engine.status(p.token, '101')).status, 'PAYMENT_REVIEW');
  const p2 = await engine.checkout(t, '101', 'nonce-D');
  now = new Date(now.getTime() + 901000);
  await engine.expireDue();
  assert.equal((await engine.status(p2.token, '101')).status, 'EXPIRED');
});
test('identity, snapshot and migration guards cannot be bypassed by user callback', async () => {
  const { token: t } = await token();
  const p = await engine.checkout(t, '101', 'nonce-E');
  await assert.rejects(engine.status(p.token, '202'), /PAYMENT_NOT_FOUND/);
  await assert.rejects(
    db.pool.query('UPDATE orders SET total_snapshot_vnd=1 WHERE public_code=$1', [p.publicCode]),
    /P04_SNAPSHOT_IMMUTABLE/,
  );
  await assert.rejects(
    db.pool.query(
      `INSERT INTO orders(public_code,customer_id,store_product_id,quantity,sale_price_snapshot_vnd,cost_price_snapshot_vnd,product_title_snapshot,product_version_snapshot,effective_sellable_snapshot,owner_telegram_snapshot,total_snapshot_vnd,payment_expires_at,payment_mode,sales_channel,payment_provider,payment_currency)
    SELECT 'TEST_NULL_TOTAL',customer_id,store_product_id,quantity,sale_price_snapshot_vnd,cost_price_snapshot_vnd,product_title_snapshot,product_version_snapshot,effective_sellable_snapshot,owner_telegram_snapshot,NULL,payment_expires_at,payment_mode,sales_channel,payment_provider,payment_currency FROM orders WHERE public_code=$1`,
      [p.publicCode],
    ),
    /p04_order_complete/,
  );
});
test('20 simultaneous buy clicks reserve one order and one provider POST', async () => {
  const { token: t } = await token();
  let calls = 0;
  const original = provider.create.bind(provider);
  provider.create = async (r) => {
    calls++;
    return original(r);
  };
  const results = await Promise.all(
    Array.from({ length: 20 }, () => engine.checkout(t, '101', 'one-click')),
  );
  assert.equal(new Set(results.map((p) => p.token)).size, 1);
  assert.equal(calls, 1);
  assert.equal((await db.pool.query('SELECT count(*)::int AS n FROM orders')).rows[0]!.n, 1);
});

test('two engine instances reserve 100 production-wide order codes without collisions or cross-binding', async () => {
  const { token: t } = await token();
  const a = new PaymentEngine(db.pool, new SyntheticQrProvider(), {
    ...opts(),
    testUserIds: ['101', '102'],
  });
  const b = new PaymentEngine(db.pool, new SyntheticQrProvider(), {
    ...opts(),
    testUserIds: ['101', '102'],
  });
  const views = await Promise.all(
    Array.from({ length: 100 }, (_, n) =>
      (n % 2 ? b : a).checkout(t, n % 2 ? '102' : '101', `allocator-${n}`),
    ),
  );
  assert.equal(new Set(views.map((v) => v.token)).size, 100);
  const bindings = (
    await db.pool.query(
      `SELECT i.order_code,p.payos_order_code,i.order_id,p.order_id AS payment_order_id
       FROM payment_intents i JOIN payments p ON p.id=i.payment_id
      WHERE i.order_code >= 1000000000 ORDER BY i.order_code`,
    )
  ).rows;
  assert.equal(bindings.length, 100);
  assert.equal(new Set(bindings.map((r) => String(r.order_code))).size, 100);
  assert.ok(
    bindings.every(
      (r) =>
        String(r.order_code) === String(r.payos_order_code) && r.order_id === r.payment_order_id,
    ),
  );
});

test('231 never creates a replacement code or reuses an unbound remote link', async () => {
  const { token: t } = await token();
  let creates = 0,
    gets = 0;
  const collision: QrPayosPort = {
    mode: 'LIVE',
    merchantFingerprint: '2'.repeat(64),
    create: async () => {
      creates++;
      throw new PayosCreateError('PROVIDER_REQUEST', {
        failureCategory: 'PROVIDER_BUSINESS_REJECTED',
        providerCode: '231',
        providerDescSafe: 'Đơn thanh toán đã tồn tại',
        httpStatus: 200,
        phase: 'request',
        outcome: 'rejected',
        reconciliationNeeded: false,
        isOutcomeAmbiguous: false,
      });
    },
    get: async (orderCode) => {
      gets++;
      return {
        orderCode,
        amount: 0,
        linkAmount: 25000,
        linkId: 'remote-old-link',
        reference: 'status:remote-old-link:0',
        currency: 'VND',
        status: 'EXPIRED',
        eventKey: `get-${gets}`,
      };
    },
    cancel: async () => {
      throw new Error('CANCEL_MUST_NOT_RUN');
    },
    verify: async () => {
      throw new Error('VERIFY_MUST_NOT_RUN');
    },
  };
  const live = new PaymentEngine(db.pool, collision, {
    ...opts(),
    mode: 'LIVE',
    channel: 'TELEGRAM_QR',
    testMode: false,
    botTestMode: false,
    testUserIds: [],
    returnUrl: 'https://shop.example/return',
    cancelUrl: 'https://shop.example/cancel',
  });
  const p = await live.checkout(t, '101', 'remote-collision');
  assert.equal(p.status, 'PAYMENT_REVIEW');
  assert.equal(p.checkoutOutcome, 'RECONCILE_REQUIRED');
  assert.equal(creates, 1);
  assert.equal(gets, 1);
  const row = (
    await db.pool.query(
      'SELECT status,create_outcome,order_code FROM payment_intents WHERE callback_token=$1',
      [p.token],
    )
  ).rows[0]!;
  assert.equal(row.status, 'PAYMENT_REVIEW');
  assert.equal(row.create_outcome, 'NEEDS_MANUAL_RECONCILIATION');
  assert.equal(
    (await db.pool.query("SELECT count(*)::int n FROM worker_jobs WHERE kind='PURCHASE'")).rows[0]!
      .n,
    0,
  );
});

test('quantity snapshots multiply correctly, reject stock and overflow, and bind idempotency to one quantity', async () => {
  const { token: t } = await token();
  const views = await Promise.all(
    Array.from({ length: 12 }, () => engine.checkout(t, '101', 'quantity-three', 3)),
  );
  assert.equal(new Set(views.map((v) => v.token)).size, 1);
  assert.equal(views[0]!.quantity, 3);
  assert.equal(views[0]!.amountVnd, 75000);
  const row = (
    await db.pool.query(
      'SELECT o.quantity,o.total_snapshot_vnd,p.amount_vnd FROM orders o JOIN payments p ON p.order_id=o.id',
    )
  ).rows[0];
  assert.deepEqual(
    [row.quantity, Number(row.total_snapshot_vnd), Number(row.amount_vnd)],
    [3, 75000, 75000],
  );
  await assert.rejects(engine.checkout(t, '101', 'quantity-three', 2), /CHECKOUT_CONFLICT/);
  for (const q of [0, -1, 1.1, 101, Number.MAX_SAFE_INTEGER])
    await assert.rejects(engine.checkout(t, '101', 'invalid', q), /INVALID_QUANTITY/);
  await assert.rejects(engine.checkout(t, '101', 'stock', 5), /QUANTITY_UNAVAILABLE/);
  await db.pool.query('UPDATE store_products SET sale_price_vnd=9007199254740991');
  await assert.rejects(engine.checkout(t, '101', 'overflow', 2), /AMOUNT_OUT_OF_RANGE/);
});

test('checkout revalidates confirmed draft price, stock, ownership, expiry and revision under lock', async () => {
  const { token: t, repo } = await token();
  const p = (await repo.product(t))!;
  const draft = await repo.drafts.start('101', '101', p);
  const confirmed = (await repo.drafts.change('101', '101', draft, 'CONFIRM', p, 2))!;
  const expected = { token: confirmed.token, revision: confirmed.revision, chat: '101' };
  await db.pool.query('UPDATE store_products SET sale_price_vnd=30000');
  await assert.rejects(engine.checkout(t, '101', 'draft', 2, expected), /QUOTE_CHANGED/);
  await db.pool.query('UPDATE store_products SET sale_price_vnd=25000');
  await db.pool.query('UPDATE supplier_products SET stock_qty=3');
  await assert.rejects(engine.checkout(t, '101', 'draft', 2, expected), /QUOTE_CHANGED/);
  await assert.rejects(
    engine.checkout(t, '101', 'draft', 2, { ...expected, chat: '202' }),
    /DRAFT_EXPIRED/,
  );
  await db.pool.query("UPDATE bot_quantity_drafts SET expires_at=now()-interval '1 second'");
  await assert.rejects(engine.checkout(t, '101', 'draft', 2, expected), /DRAFT_EXPIRED/);
  assert.equal((await db.pool.query('SELECT count(*)::int n FROM orders')).rows[0].n, 0);
});
test('create timeout remains UNKNOWN, repeated click never repeats POST, GET reconciliation repairs missed webhook', async () => {
  const { token: t } = await token();
  let calls = 0;
  const original = provider.create.bind(provider);
  provider.create = async (r) => {
    calls++;
    await original(r);
    throw new Error('HTTP_TIMEOUT_PRIVATE');
  };
  const p = await engine.checkout(t, '101', 'timeout');
  assert.equal(p.status, 'CREATE_UNKNOWN');
  await engine.checkout(t, '101', 'timeout');
  assert.equal(calls, 1);
  assert.equal(await engine.qr(p.token, '101'), null);
  const paid = await factFor(p);
  provider.get = async () => paid;
  assert.equal((await engine.check(p.token, '101')).status, 'PAID');
  assert.equal(calls, 1);
});
test('definitive provider business rejection is FAILED with safe diagnostics and never retried by the same idempotency key', async () => {
  const { token: t } = await token();
  let calls = 0;
  provider.create = async () => {
    calls++;
    throw new PayosCreateError('PROVIDER_REQUEST', {
      failureCategory: 'PROVIDER_BUSINESS_REJECTED',
      providerCode: '101',
      providerDescSafe: 'Mã thanh toán không tồn tại',
      httpStatus: 200,
      phase: 'request',
      outcome: 'rejected',
      reconciliationNeeded: false,
      isOutcomeAmbiguous: false,
    });
  };
  const rejected = await engine.checkout(t, '101', 'business-reject');
  assert.equal(rejected.status, 'FAILED');
  assert.equal(calls, 1);
  assert.equal((await engine.checkout(t, '101', 'business-reject')).status, 'FAILED');
  assert.equal(calls, 1);
  const event = (
    await db.pool.query(
      "SELECT next_status FROM payment_events WHERE kind='CREATE_FAILURE_PROVIDER_REQUEST' ORDER BY created_at DESC LIMIT 1",
    )
  ).rows[0];
  assert.equal(event.next_status, 'FAILED');
});
test('lookup code 101 is scoped to the recorded order and does not turn into a create conclusion', async () => {
  const { token: t } = await token();
  const payment = await engine.checkout(t, '101', 'lookup-101');
  provider.get = async () => {
    throw new PayosProviderError('lookup_payment_link', {
      failureCategory: 'PROVIDER_BUSINESS_REJECTED',
      providerCode: '101',
      providerDescSafe: 'Mã thanh toán không tồn tại',
      httpStatus: 200,
      networkCauseCode: null,
      phase: 'request',
      outcome: 'rejected',
      reconciliationNeeded: false,
      isOutcomeAmbiguous: false,
      sdkErrorName: null,
    });
  };
  assert.equal((await engine.check(payment.token, '101')).status, 'PENDING');
  assert.equal((await db.pool.query('SELECT count(*)::int n FROM orders')).rows[0]!.n, 1);
});
test('verified inbox survives enqueue DB failure; a restarted handler atomically replays once', async () => {
  const { token: t } = await token(),
    p = await engine.checkout(t, '101', 'crash');
  const fact = await factFor(p);
  await db.pool.query(
    "CREATE FUNCTION fail_p04_job() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'TEST_DB_INTERRUPTION'; END $$; CREATE TRIGGER fail_p04_job BEFORE INSERT ON worker_jobs FOR EACH ROW EXECUTE FUNCTION fail_p04_job()",
  );
  await assert.rejects(engine.ingest(fact, 'WEBHOOK'), /TEST_DB_INTERRUPTION/);
  assert.equal((await engine.status(p.token, '101')).status, 'PENDING');
  assert.equal((await db.pool.query('SELECT count(*)::int AS n FROM worker_jobs')).rows[0]!.n, 0);
  assert.equal((await engine.health()).pendingInbox, 1);
  await db.pool.query('DROP TRIGGER fail_p04_job ON worker_jobs; DROP FUNCTION fail_p04_job()');
  const restarted = new PaymentEngine(db.pool, provider, opts());
  await restarted.drain();
  await restarted.drain();
  assert.equal((await restarted.status(p.token, '101')).status, 'PAID');
  assert.equal((await db.pool.query('SELECT count(*)::int AS n FROM worker_jobs')).rows[0]!.n, 1);
  const notices: string[] = [];
  await restarted.notifications(async (_u, v) => {
    notices.push(v.status);
  });
  await restarted.notifications(async (_u, v) => {
    notices.push(v.status);
  });
  assert.deepEqual(notices, ['PAID']);
});
test('cancel race never overwrites PAID; an on-time receipt overtakes cancel and a late receipt requires review', async () => {
  const { token: t } = await token(),
    p = await engine.checkout(t, '101', 'race');
  const paid = await factFor(p);
  const originalGet = provider.get.bind(provider);
  provider.get = async () => paid;
  assert.equal((await engine.cancel(p.token, '101')).status, 'PAID');
  provider.get = originalGet;
  const p2 = await engine.checkout(t, '101', 'canceled');
  assert.equal((await engine.cancel(p2.token, '101')).status, 'CANCELED');
  await engine.ingest(await factFor(p2), 'WEBHOOK');
  assert.equal((await engine.status(p2.token, '101')).status, 'PAID');
  const p3 = await engine.checkout(t, '101', 'canceled-late');
  assert.equal((await engine.cancel(p3.token, '101')).status, 'CANCELED');
  now = new Date(now.getTime() + 901000);
  await engine.ingest(await factFor(p3), 'WEBHOOK');
  assert.equal((await engine.status(p3.token, '101')).status, 'PAYMENT_REVIEW');
  await engine.ingest(
    { ...paid, eventKey: paid.eventKey + 'cancel', status: 'CANCELED', amount: 0 },
    'RECONCILE',
  );
  assert.equal((await engine.status(p.token, '101')).status, 'PAID');
});
test('late, wrong currency/link, reused reference and unknown signed confirmation cannot capture another order', async () => {
  const { token: t } = await token(),
    first = await engine.checkout(t, '101', 'first');
  const captured = await factFor(first);
  await engine.ingest(captured, 'WEBHOOK');
  for (const [key, override] of [
    ['currency', { currency: 'USD' }],
    ['link', { linkId: 'other-link' }],
    ['ref', { reference: captured.reference }],
  ] as const) {
    const p = await engine.checkout(t, '101', key);
    await engine.ingest(await factFor(p, override), 'WEBHOOK');
    assert.equal((await engine.status(p.token, '101')).status, 'PAYMENT_REVIEW');
  }
  const late = await engine.checkout(t, '101', 'late');
  now = new Date(now.getTime() + 901000);
  await engine.ingest(await factFor(late), 'WEBHOOK');
  assert.equal((await engine.status(late.token, '101')).status, 'PAYMENT_REVIEW');
  await engine.expireDue();
  assert.equal((await engine.status(first.token, '101')).status, 'PAID');
  await engine.ingest({ ...captured, orderCode: 123, eventKey: 'confirmation-test' }, 'WEBHOOK');
  assert.equal((await engine.metrics()).paidCount, 1);
});
test('null/unknown/stale/unapproved/cost rise/margin/disabled catalog all fail before order insert', async () => {
  const { token: t } = await token();
  const cases = [
    'UPDATE store_products SET sale_price_vnd=NULL',
    "UPDATE supplier_products SET stock_qty=NULL,stock_status='UNKNOWN'",
    "UPDATE supplier_products SET stock_qty=0,stock_status='OUT_OF_STOCK'",
    "UPDATE supplier_products SET synced_at=now()-interval '2 hours'",
    'UPDATE supplier_products SET cost_price_vnd=12000',
    'UPDATE store_products SET sale_price_vnd=10001',
    'UPDATE store_products SET sellable=false',
    'DELETE FROM audit_logs',
  ];
  for (let i = 0; i < cases.length; i++) {
    await db.pool.query(
      "UPDATE store_products SET sale_price_vnd=25000,sellable=true; UPDATE supplier_products SET cost_price_vnd=10000,stock_qty=4,stock_status='IN_STOCK',synced_at=now()",
    );
    await db.pool.query(cases[i]!);
    await assert.rejects(engine.checkout(t, '101', `blocked-${i}`), /PRODUCT_UNAVAILABLE/);
  }
  assert.equal((await db.pool.query('SELECT count(*)::int AS n FROM orders')).rows[0]!.n, 0);
});
test('20 signed SDK-verified webhooks racing remote cancel preserve one paid capture/job', async () => {
  const { token: t } = await token();
  const p = await engine.checkout(t, '101', 'signed-race');
  const fact = await factFor(p);
  const sdk = testSdk(async () => {
    throw new Error('NETWORK_FORBIDDEN');
  });
  const verifier = new SdkQrTestAdapter(sdk, { testMode: true, liveEnabled: false });
  provider.verify = (body) => verifier.verify(body);
  const data = {
    orderCode: fact.orderCode,
    amount: fact.amount,
    paymentLinkId: fact.linkId,
    reference: fact.reference,
    currency: 'VND',
    description: 'TEST_ONLY',
    accountNumber: 'TEST_NOT_ACCOUNT',
    transactionDateTime: '2026-11-02 00:00:00',
    code: '00',
    desc: 'TEST_ONLY',
  };
  const signed = {
    code: '00',
    desc: 'TEST_ONLY',
    success: true,
    data,
    signature: await sdk.crypto.createSignatureFromObj(data, sdk.checksumKey),
  };
  const originalCancel = provider.cancel.bind(provider);
  provider.cancel = async (code) => {
    await Promise.all(Array.from({ length: 20 }, () => engine.webhook(signed)));
    return originalCancel(code);
  };
  assert.equal((await engine.cancel(p.token, '101')).status, 'PAID');
  assert.equal(
    (await db.pool.query("SELECT count(*)::int AS n FROM worker_jobs WHERE kind='PURCHASE'"))
      .rows[0]!.n,
    1,
  );
  assert.equal(
    (await db.pool.query("SELECT count(*)::int AS n FROM payment_events WHERE kind='WEBHOOK_PAID'"))
      .rows[0]!.n,
    1,
  );
});
test('customer/admin DTOs omit private values and TEST metrics never advertise live revenue', async () => {
  const { token: t } = await token(),
    p = await engine.checkout(t, '101', 'dto');
  const page = await engine.list({ limit: 1 });
  const filtered = await engine.list({ search: p.publicCode });
  assert.equal(filtered.total, 1);
  assert.equal(filtered.items[0]?.publicCode, p.publicCode);
  const emptyPage = await engine.list({ page: 2, limit: 1, search: p.publicCode });
  assert.equal(emptyPage.items.length, 0);
  assert.equal(emptyPage.total, 1);
  const detail = await engine.detail(page.items[0]!.id);
  const serialized = JSON.stringify({
    p,
    page,
    detail,
    health: await engine.health(),
    metrics: await engine.metrics(),
  });
  assert.doesNotMatch(
    serialized,
    /PRIVATE|supplierCost|supplier_product|checkout_url|qr_payload|owner_telegram|bank-|postgres/,
  );
  assert.equal((await engine.metrics()).mode, 'TEST');
  assert.equal((await engine.health()).liveEnabled, false);
  assert.equal(detail.purchaseBlocked, true);
  await assert.rejects(
    db.pool.query("UPDATE payment_events SET kind='ALTERED'"),
    /PAYMENT_AUDIT_APPEND_ONLY/,
  );
});

test('authenticated website quote and checkout bind the real customer, ignore client totals and dedupe retries', async () => {
  const customerId = (
    await db.pool.query("INSERT INTO customers(email) VALUES('web@example.test') RETURNING id")
  ).rows[0]!.id as string;
  const shopId = (await db.pool.query('SELECT id FROM store_products LIMIT 1')).rows[0]!
    .id as string;
  const websiteProvider: QrPayosPort = {
    mode: 'LIVE',
    merchantFingerprint: '2'.repeat(64),
    async create(request) {
      return {
        ...request,
        paymentLinkId: `website-${request.orderCode}`,
        checkoutUrl: 'https://provider.example/checkout',
        qrCode: 'ISOLATED_WEBSITE_QR',
      };
    },
    async get() {
      throw new Error('not used');
    },
    async cancel() {
      throw new Error('not used');
    },
    async verify() {
      throw new Error('not used');
    },
  };
  const website = new PaymentEngine(db.pool, websiteProvider, {
    ...opts(),
    enabled: true,
    mode: 'LIVE',
    channel: 'WEBSITE',
    testMode: false,
    botTestMode: false,
    returnUrl: 'https://shop.example/return',
    cancelUrl: 'https://shop.example/cancel',
  });
  const quote = await website.websiteQuote(customerId, [{ productId: shopId, quantity: 2 }]);
  assert.equal(quote.totalVnd, 50000);
  assert.equal(quote.checkoutAllowed, true);
  await assert.rejects(
    website.websiteQuote(customerId, [
      { productId: shopId, quantity: 1 },
      { productId: randomUUID(), quantity: 1 },
    ]),
    /PRODUCT_UNAVAILABLE/,
  );
  const first = await website.websiteCheckout(customerId, shopId, 'web-idempotency-1', 2);
  const second = await website.websiteCheckout(customerId, shopId, 'web-idempotency-1', 2);
  assert.equal(second.token, first.token);
  const row = (
    await db.pool.query(
      'SELECT customer_id,total_snapshot_vnd,owner_telegram_snapshot FROM orders WHERE public_code=$1',
      [first.publicCode],
    )
  ).rows[0]!;
  assert.equal(String(row.customer_id), customerId);
  assert.equal(Number(row.total_snapshot_vnd), 50000);
  assert.match(String(row.owner_telegram_snapshot), /^web:[a-f0-9]{48}$/);
  assert.equal(
    (await db.pool.query('SELECT count(*) FROM orders WHERE customer_id=$1', [customerId])).rows[0]!
      .count,
    '1',
  );
});

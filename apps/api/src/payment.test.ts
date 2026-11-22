import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pino from 'pino';
import { isolatedTestDatabase } from '@sumistore/database';
import { PaymentEngine } from '@sumistore/payments';
import {
  DisabledQrPayosPort,
  LiveQrPayosAdapter,
  SdkQrTestAdapter,
  liveSdk,
  testSdk,
} from '@sumistore/payos';
import type { PaymentHealth, PaymentPage } from '@sumistore/contracts';
import { createApi } from './server.js';
import { parseRateLimitConfig, RateLimitService } from './rate-limit-service.js';
let db: Awaited<ReturnType<typeof isolatedTestDatabase>>;
before(async () => {
  db = await isolatedTestDatabase();
});
after(async () => {
  await db?.close();
});
const sdk = testSdk(async () => {
  throw new Error('NO_PRODUCTION_NETWORK');
});
function engine() {
  return new PaymentEngine(
    db.pool,
    new SdkQrTestAdapter(sdk, { testMode: true, liveEnabled: false }),
    {
      enabled: true,
      testMode: true,
      botTestMode: true,
      testUserIds: ['101'],
      liveEnabled: false,
      customer: { callbackSecret: 'p04-test-only-at-least-32-characters', maxAgeSeconds: 60 },
    },
  );
}

test('wallet routes enforce customer scope, admin membership and private responses', async () => {
  const customer = randomUUID();
  const other = randomUUID();
  await db.pool.query('INSERT INTO customers(id,telegram_user_id) VALUES($1,$3),($2,$4)', [
    customer, other, customer, other,
  ]);
  await db.pool.query('INSERT INTO customer_wallets(customer_id) VALUES($1)', [customer]);
  const topup = (await db.pool.query(
    `INSERT INTO wallet_topups(customer_id,amount_vnd,status,idempotency_key,payos_order_code,description,expires_at,mode,reconciliation_reason)
     VALUES($1,10000,'RECONCILIATION_REQUIRED','admin-fixture',2,'WT0123456789ABCDEF',now(),'TEST','TEST_MISMATCH') RETURNING id`,
    [customer],
  )).rows[0];
  const app = createApi({
    logger: pino({ level: 'silent' }),
    payments: engine(),
    databasePool: db.pool,
    verifyCustomer: async ({ headers }) =>
      headers.authorization === 'Bearer customer' ? { customerId: customer, subject: customer, email: null }
        : headers.authorization === 'Bearer other' ? { customerId: other, subject: other, email: null } : null,
    verifyAdmin: async ({ headers }) =>
      headers.authorization === 'Bearer admin' ? { subject: 'test:admin', role: 'admin' }
        : headers.authorization === 'Bearer readonly' ? { denied: 'FORBIDDEN' } : null,
  });
  const get = (url: string, role: string) => app.inject({ url, headers: { authorization: `Bearer ${role}` } });
  try {
    const own = await get(`/customer/wallet/topups/${topup.id}`, 'customer');
    assert.equal(own.statusCode, 200);
    assert.equal(own.headers['cache-control'], 'no-store, private');
    assert.equal((await get(`/customer/wallet/topups/${topup.id}`, 'other')).statusCode, 404);
    assert.equal((await get('/admin/wallet-accounts', 'readonly')).statusCode, 403);
    assert.equal((await get('/admin/wallet-transactions', 'customer')).statusCode, 401);
    const detail = await get(`/admin/wallet-accounts/${customer}`, 'admin');
    assert.equal(detail.statusCode, 200);
    assert.equal(detail.headers['cache-control'], 'no-store, private');
    assert.equal(detail.json().data.availableBalanceVnd, 0);
    assert.equal((await get(`/admin/wallet-accounts/${other}`, 'admin')).statusCode, 404);
    const filtered = await get(`/admin/wallets?status=RECONCILIATION_REQUIRED&customerId=${customer}&from=2025-01-01T00:00:00Z`, 'admin');
    assert.equal(filtered.statusCode, 200);
    assert.equal(filtered.json().data.topups[0].reconciliationReason, 'TEST_MISMATCH');
    assert.equal((await get('/admin/wallets?status=UNKNOWN', 'admin')).statusCode, 400);
    assert.equal((await get('/admin/wallet-transactions?operationType=TOPUP_CREDIT', 'admin')).statusCode, 200);
    const forbidden = await app.inject({
      method: 'POST', url: `/admin/wallet/orders/${randomUUID()}/refund`,
      headers: { authorization: 'Bearer admin' }, payload: { reason: 'test refund' },
    });
    assert.equal(forbidden.statusCode, 403);
    assert.equal(forbidden.json().error.code, 'OWNER_REQUIRED');
  } finally {
    await app.close();
    await db.pool.query('DELETE FROM wallet_topups WHERE id=$1', [topup.id]);
    await db.pool.query('DELETE FROM customer_wallets WHERE customer_id=$1', [customer]);
    await db.pool.query('DELETE FROM customers WHERE id=ANY($1::uuid[])', [[customer, other]]);
  }
});
test('payment admin reads require inherited auth, accept bounded filters and expose only TEST/null-safe DTO', async () => {
  const e = engine(),
    app = createApi({
      logger: pino({ level: 'silent' }),
      payments: e,
      verifyAdmin: async (req) =>
        req.headers.authorization === 'Bearer test-admin'
          ? { subject: 'test:owner', role: 'owner' }
          : null,
    });
  try {
    for (const path of [
      '/admin/payments',
      '/admin/payments/summary',
      '/admin/payments/health',
      '/admin/payments/reconciliation',
    ])
      assert.equal((await app.inject({ url: path })).statusCode, 401);
    const headers = { authorization: 'Bearer test-admin' };
    const page = await app.inject({ url: '/admin/payments?page=1&limit=1', headers });
    assert.equal(page.statusCode, 200);
    const paymentPage: PaymentPage = page.json().data;
    assert.deepEqual(paymentPage.items, []);
    assert.equal(paymentPage.total, 0);
    const page15 = await app.inject({ url: '/admin/payments?page=1&limit=15', headers });
    assert.equal(page15.statusCode, 200);
    assert.equal(page15.json().data.page, 1);
    assert.equal(page15.json().data.limit, 15);
    const health: PaymentHealth = (
      await app.inject({ url: '/admin/payments/health', headers })
    ).json().data;
    assert.equal(health.liveEnabled, false);
    assert.equal(health.policy, 'PLATFORM_COMPLIANCE_BLOCKED');
    assert.equal(health.lastEventAt, null);
    assert.equal((await app.inject({ url: '/admin/payments?limit=101', headers })).statusCode, 400);
    assert.equal(
      (await app.inject({ url: '/admin/payments?status=BOGUS', headers })).statusCode,
      400,
    );
    assert.equal((await app.inject({ url: '/admin/payments/not-uuid', headers })).statusCode, 400);
    assert.equal(
      (await app.inject({ method: 'POST', url: '/admin/payments/refund', headers, payload: {} }))
        .statusCode,
      404,
    );
    assert.equal((await app.inject({ url: '/payments' })).statusCode, 404);
    assert.doesNotMatch(page.body, /checksum|accountNumber|supplierCost|owner_telegram|qr_payload/);
  } finally {
    await app.close();
  }
});
test('disabled payment runtime keeps admin read routes available and reports capability state', async () => {
  const e = new PaymentEngine(db.pool, new DisabledQrPayosPort(), {
    enabled: false,
    testMode: false,
    botTestMode: false,
    testUserIds: [],
    mode: 'LIVE',
    channel: 'WEBSITE',
    customer: { callbackSecret: 'disabled-runtime-test-secret-at-least-32', maxAgeSeconds: 60 },
  });
  const app = createApi({
    logger: pino({ level: 'silent' }),
    payments: e,
    verifyAdmin: async (req) =>
      req.headers.authorization === 'Bearer test-admin'
        ? { subject: 'test:owner', role: 'owner' }
        : null,
  });
  try {
    const headers = { authorization: 'Bearer test-admin' };
    const health = await app.inject({ url: '/admin/payments/health', headers });
    assert.equal(health.statusCode, 200);
    assert.equal(health.json().data.mode, 'DISABLED');
    assert.equal(health.json().data.liveEnabled, false);
    assert.equal((await app.inject({ url: '/admin/payments', headers })).statusCode, 200);
    assert.equal((await app.inject({ url: '/admin/payments/summary', headers })).statusCode, 200);
  } finally {
    await app.close();
  }
});
test('signed payOS test confirmation commits before ack; invalid signature/body/oversized input rejected without paid writes', async () => {
  const e = engine(),
    app = createApi({ logger: pino({ level: 'silent' }), payments: e });
  const data = {
    orderCode: 123,
    amount: 0,
    description: 'TEST_ONLY',
    accountNumber: 'TEST',
    reference: 'TEST_CONFIRMATION',
    transactionDateTime: '2026-11-02 12:00:00',
    currency: 'VND',
    paymentLinkId: 'test-confirm',
    code: '00',
    desc: 'TEST',
  };
  const signature = await sdk.crypto.createSignatureFromObj(data, sdk.checksumKey);
  try {
    assert.equal(
      (
        await app.inject({
          method: 'POST',
          url: '/webhooks/payos',
          payload: { code: '00', desc: 'test', success: true, data, signature: '0'.repeat(64) },
        })
      ).statusCode,
      400,
    );
    const result = await app.inject({
      method: 'POST',
      url: '/webhooks/payos',
      payload: { code: '00', desc: 'test', success: true, data, signature },
    });
    assert.equal(result.statusCode, 200);
    assert.deepEqual(result.json(), { code: '00', desc: 'success' });
    assert.equal((await db.pool.query('SELECT count(*)::int AS n FROM orders')).rows[0]!.n, 0);
    assert.equal(
      (
        await app.inject({
          method: 'POST',
          url: '/webhooks/payos',
          payload: { data: 'x'.repeat(70000) },
        })
      ).statusCode,
      413,
    );
    const original = e.drain;
    e.drain = async () => {
      throw new Error('PRIVATE_DB_ERROR');
    };
    const next = { ...data, reference: 'TEST_RETRY' };
    const sig = await sdk.crypto.createSignatureFromObj(next, sdk.checksumKey);
    assert.equal(
      (
        await app.inject({
          method: 'POST',
          url: '/webhooks/payos',
          payload: { code: '00', desc: 'test', success: true, data: next, signature: sig },
        })
      ).statusCode,
      503,
    );
    e.drain = original;
    assert.equal((await e.health()).pendingInbox, 1);
    await e.drain();
    e.drain = async () => 0;
    const backlogData = { ...data, reference: 'TEST_BACKLOG' };
    const backlogSignature = await sdk.crypto.createSignatureFromObj(backlogData, sdk.checksumKey);
    assert.equal(
      (
        await app.inject({
          method: 'POST',
          url: '/webhooks/payos',
          payload: {
            code: '00',
            desc: 'test',
            success: true,
            data: backlogData,
            signature: backlogSignature,
          },
        })
      ).statusCode,
      503,
    );
    e.drain = original;
    await e.drain();
  } finally {
    await app.close();
  }
});
test('LIVE webhook confirmation accepts signed provider samples and replays without paid orders or purchase jobs', async () => {
  const checksumKey = 'live-webhook-confirmation-test-checksum';
  const live = liveSdk({
    clientId: 'test-client',
    apiKey: 'test-api',
    checksumKey,
    baseURL: 'https://payos.example',
    fetchImpl: async () => {
      throw new Error('NETWORK_FORBIDDEN');
    },
  });
  const e = new PaymentEngine(
    db.pool,
    new LiveQrPayosAdapter(live, { timeoutMs: 1000, maxRetries: 0 }),
    {
      enabled: true,
      mode: 'LIVE',
      channel: 'WEBSITE',
      testMode: false,
      botTestMode: false,
      testUserIds: [],
      returnUrl: 'https://shop.example/payment/success',
      cancelUrl: 'https://shop.example/payment/cancel',
      customer: { callbackSecret: 'live-webhook-test-secret-at-least-32', maxAgeSeconds: 60 },
    },
  );
  let limitCalls = 0;
  const limiter = new RateLimitService(
    { consumeRateLimit: async () => { limitCalls++; return { count: 1000, ttlSeconds: 10 }; } },
    parseRateLimitConfig({
      enabled: true, mode: 'enforce', environment: 'test', namespace: 'webhook-test',
      secret: 'fixture-key-at-least-32-characters', enforceGroups: 'checkout-create,admin-write',
    }),
  );
  const app = createApi({ logger: pino({ level: 'silent' }), payments: e, rateLimit: limiter });
  // Shape documented at https://payos.vn/docs/du-lieu-tra-ve/webhook/.
  const data = {
    orderCode: 123,
    amount: 3000,
    description: 'VQRIO123',
    accountNumber: '12345678',
    reference: 'TF230204212323',
    transactionDateTime: '2023-02-04 18:25:00',
    currency: 'VND',
    paymentLinkId: '124c33293c43417ab7879e14c8d9eb18',
    code: '00',
    desc: 'Thành công',
    counterAccountBankId: '',
    counterAccountBankName: '',
    counterAccountName: '',
    counterAccountNumber: '',
    virtualAccountName: '',
    virtualAccountNumber: '',
  };
  const body = {
    code: '00',
    desc: 'success',
    success: true,
    data,
    signature: await live.crypto.createSignatureFromObj(data, checksumKey),
  };
  try {
    for (const payload of [
      { ...body, signature: undefined },
      { ...body, signature: '0'.repeat(64) },
      { ...body, data: { ...data, amount: 5000 } },
    ]) {
      const rejected = await app.inject({ method: 'POST', url: '/webhooks/payos', payload });
      assert.equal(rejected.statusCode, 400);
    }
    assert.equal(
      (await db.pool.query("SELECT count(*)::int n FROM payment_event_inbox WHERE mode='LIVE'"))
        .rows[0]!.n,
      0,
    );
    for (const payload of [body, { ...body, success: undefined }, { ...body, success: 'true' }]) {
      const accepted = await app.inject({ method: 'POST', url: '/webhooks/payos', payload });
      assert.equal(accepted.statusCode, 200);
      assert.deepEqual(accepted.json(), { code: '00', desc: 'success' });
    }
    const events = await db.pool.query(
      "SELECT result,signature_verified FROM payment_event_inbox WHERE mode='LIVE'",
    );
    assert.deepEqual(events.rows, [{ result: 'UNKNOWN_ORDER', signature_verified: true }]);
    assert.equal(limitCalls, 0);
    for (const table of ['orders', 'payments', 'worker_jobs']) {
      assert.equal((await db.pool.query(`SELECT count(*)::int n FROM ${table}`)).rows[0]!.n, 0);
    }
  } finally {
    await app.close();
  }
});

test('webhook rate limit rejects a burst before signature/DB processing', async () => {
  const app = createApi({ logger: pino({ level: 'silent' }) });
  try {
    for (let i = 0; i < 120; i++)
      assert.equal(
        (await app.inject({ method: 'POST', url: '/webhooks/payos', payload: {} })).statusCode,
        503,
      );
    const response = await app.inject({ method: 'POST', url: '/webhooks/payos', payload: {} });
    assert.equal(response.statusCode, 429);
    assert.equal(response.headers['retry-after'], '60');
  } finally {
    await app.close();
  }
});

test('webhook rejection logs safe payload/signature diagnostics, preserves HTTP contract and makes no DB writes', async () => {
  const records: Record<string, unknown>[] = [];
  const logger = pino(
    { level: 'info' },
    {
      write(line: string) {
        records.push(JSON.parse(line));
      },
    },
  );
  const e = engine();
  const app = createApi({ logger, payments: e });
  const count = async () =>
    Number((await db.pool.query('SELECT count(*) n FROM payment_event_inbox')).rows[0]!.n);
  const before = await count();
  const data = {
    orderCode: 123,
    amount: 0,
    description: 'PRIVATE_DESCRIPTION',
    accountNumber: 'PRIVATE_ACCOUNT',
    reference: 'PRIVATE_REFERENCE',
    transactionDateTime: '2026-11-08 00:00:00',
    currency: 'VND',
    paymentLinkId: 'PRIVATE_LINK',
    code: '00',
    desc: 'PRIVATE_DESC',
  };
  const body = { code: '00', desc: 'PRIVATE_DESC', success: true, data, signature: 'f'.repeat(64) };
  try {
    for (const payload of [
      { ...body, data: { ...data, amount: -1 } },
      { ...body, success: undefined },
    ]) {
      const response = await app.inject({ method: 'POST', url: '/webhooks/payos', payload });
      assert.equal(response.statusCode, 400);
      assert.deepEqual(response.json(), {
        error: 'payment_webhook_rejected',
        requestId: response.headers['x-request-id'],
      });
    }
    const rejection = records.filter((record) => record.msg === 'payOS webhook rejected');
    assert.deepEqual(
      rejection.map((record) => ({
        stage: record.verificationStage,
        fields: record.invalidFields,
      })),
      [
        { stage: 'PAYLOAD_VALIDATION', fields: ['data.amount'] },
        { stage: 'SIGNATURE_VERIFICATION', fields: [] },
      ],
    );
    assert.ok(rejection.every((record) => typeof record.requestId === 'string'));
    assert.doesNotMatch(JSON.stringify(records), /PRIVATE_|ffffffffffffffff/);
    assert.equal(await count(), before);
    e.webhook = async () => {
      throw new Error('PRIVATE_DATABASE_ERROR');
    };
    assert.equal(
      (await app.inject({ method: 'POST', url: '/webhooks/payos', payload: body })).statusCode,
      503,
    );
    assert.equal(
      records.filter((record) => record.msg === 'payOS webhook rejected').at(-1)!.code,
      'PAYMENT_WEBHOOK_PROCESSING_FAILED',
    );
    assert.doesNotMatch(JSON.stringify(records), /PRIVATE_/);
  } finally {
    await app.close();
  }
});

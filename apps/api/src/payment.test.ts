import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import pino from 'pino';
import { isolatedTestDatabase } from '@sumistore/database';
import { PaymentEngine } from '@sumistore/payments';
import { DisabledQrPayosPort, SdkQrTestAdapter, testSdk } from '@sumistore/payos';
import type { PaymentHealth, PaymentPage } from '@sumistore/contracts';
import { createApi } from './server.js';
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

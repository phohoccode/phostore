import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import pino from 'pino';
import { isolatedTestDatabase } from '@sumistore/database';
import {
  FulfillmentReadRepository,
  TestFulfillmentEngine,
  InterceptedTelegramTransport,
} from '@sumistore/fulfillment';
import { syntheticPaidFixture, syntheticOptions } from '@sumistore/fulfillment/testing';
import { FakePartnerPurchaseProvider } from '@sumistore/sumistore';
import type {
  FulfillmentDetail,
  FulfillmentHealth,
  FulfillmentMetrics,
  FulfillmentPage,
} from '@sumistore/contracts';
import { createApi } from './server.js';
let db: Awaited<ReturnType<typeof isolatedTestDatabase>>;
before(async () => {
  db = await isolatedTestDatabase();
});
after(async () => {
  await db?.close();
});
test('P05 admin routes require inherited bearer/member auth; expose bounded safe DTOs and reject all mutations', async () => {
  const options = syntheticOptions(),
    f = await syntheticPaidFixture(db.pool, options);
  const engine = new TestFulfillmentEngine(
    db.pool,
    new FakePartnerPurchaseProvider(),
    new InterceptedTelegramTransport(),
    options,
  );
  await engine.purchaseTick();
  await engine.deliveryTick();
  const app = createApi({
    logger: pino({ level: 'silent' }),
    fulfillment: new FulfillmentReadRepository(db.pool),
    verifyAdmin: async (req) =>
      req.headers.authorization === 'Bearer test-owner'
        ? { subject: 'test:owner', role: 'owner' }
        : req.headers.authorization === 'Bearer test-admin'
          ? { subject: 'test:admin', role: 'admin' }
          : null,
  });
  try {
    for (const path of [
      '/admin/fulfillment',
      `/admin/fulfillment/${f.orderId}`,
      '/admin/fulfillment/reconciliation',
      '/admin/fulfillment/health',
      '/admin/fulfillment/metrics',
    ]) {
      assert.equal((await app.inject({ url: path })).statusCode, 401);
      assert.equal(
        (
          await app.inject({
            url: path,
            headers: { 'x-admin-role': 'OWNER', 'x-auth-subject': 'test:owner' },
          })
        ).statusCode,
        401,
      );
      const r = await app.inject({ url: path, headers: { authorization: 'Bearer test-owner' } });
      assert.equal(r.statusCode, 200);
      assert.equal(r.headers['cache-control'], 'no-store');
      assert.doesNotMatch(
        r.body,
        /TEST_PASSWORD|test-user|SUPPLIER_SOURCE|ciphertext|unit_price|remaining_balance|partner_ref|owner_telegram|TEST_REF_/,
      );
    }
    const headers = { authorization: 'Bearer test-owner' };
    const detail: FulfillmentDetail = (
      await app.inject({ url: `/admin/fulfillment/${f.orderId}`, headers })
    ).json().data;
    assert.equal(detail.purchaseStatus, 'DELIVERED');
    assert.equal(detail.mode, 'TEST');
    assert.equal(detail.secretsRedacted, true);
    assert.ok(detail.events.length > 2);
    const page: FulfillmentPage = (
      await app.inject({ url: '/admin/fulfillment?page=1&limit=25', headers })
    ).json().data;
    assert.equal(page.page, 1);
    const page15: FulfillmentPage = (
      await app.inject({ url: '/admin/fulfillment?page=1&limit=15', headers })
    ).json().data;
    assert.equal(page15.page, 1);
    assert.equal(page15.limit, 15);
    const health: FulfillmentHealth = (
      await app.inject({ url: '/admin/fulfillment/health', headers })
    ).json().data;
    assert.equal(health.livePurchaseEnabled, false);
    const metrics: FulfillmentMetrics = (
      await app.inject({ url: '/admin/fulfillment/metrics', headers })
    ).json().data;
    assert.equal(metrics.mode, 'TEST');
    assert.equal(
      (await app.inject({ url: '/admin/fulfillment?limit=101', headers })).statusCode,
      400,
    );
    assert.equal(
      (await app.inject({ url: '/admin/fulfillment?status=FAKE', headers })).statusCode,
      400,
    );
    assert.equal(
      (await app.inject({ url: '/admin/fulfillment?search=secret', headers })).statusCode,
      400,
    );
    assert.equal(
      (await app.inject({ url: '/admin/fulfillment/not-a-uuid', headers })).statusCode,
      400,
    );
    assert.equal(
      (
        await app.inject({
          url: '/admin/fulfillment/00000000-0000-4000-8000-000000000001',
          headers,
        })
      ).statusCode,
      404,
    );
    for (const method of ['POST', 'PATCH', 'DELETE'] as const)
      assert.equal(
        (
          await app.inject({
            method,
            url: `/admin/fulfillment/${f.orderId}`,
            headers: { ...headers, 'if-match': 'stale-version' },
            payload: { forcePaid: true, retryPurchase: true, decrypt: true },
          })
        ).statusCode,
        404,
      );
    assert.equal((await app.inject({ url: '/fulfillment' })).statusCode, 404);
    for (const action of ['retry-delivery', 'manual-review']) {
      const url = `/admin/fulfillment/${f.orderId}/${action}`;
      assert.equal((await app.inject({ method: 'POST', url })).statusCode, 401);
      assert.equal(
        (await app.inject({ method: 'POST', url, headers: { authorization: 'Bearer test-admin' } }))
          .statusCode,
        403,
      );
      assert.equal(
        (
          await app.inject({
            method: 'POST',
            url,
            headers,
            payload: { recipient: '202', retryPurchase: true },
          })
        ).statusCode,
        400,
      );
      assert.equal((await app.inject({ method: 'POST', url, headers })).statusCode, 409);
    }
  } finally {
    await app.close();
  }
});

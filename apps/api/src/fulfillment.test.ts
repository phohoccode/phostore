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
import { OrderResolutionService } from './order-resolution.js';
import { requestOrderRefund } from '@sumistore/customer';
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
    const searched = await app.inject({ url: '/admin/fulfillment?search=TEST%20approved', headers });
    assert.equal(searched.statusCode, 200);
    assert.equal((searched.json().data as FulfillmentPage).total, 1);
    assert.equal(
      (await app.inject({ url: `/admin/fulfillment?search=${'x'.repeat(201)}`, headers })).statusCode,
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

test('P17 refund outcome fences the existing delivery engine before Telegram dispatch', async () => {
  const options = syntheticOptions();
  const fixture = await syntheticPaidFixture(db.pool, options);
  const transport = new InterceptedTelegramTransport();
  const engine = new TestFulfillmentEngine(
    db.pool,
    new FakePartnerPurchaseProvider(),
    transport,
    options,
  );
  assert.equal(await engine.purchaseTick(), true);
  await db.pool.query("UPDATE orders SET refund_state='REFUND_PENDING' WHERE id=$1", [fixture.orderId]);
  assert.equal(await engine.deliveryTick(), false);
  assert.equal(transport.sent.length, 0);
  const state = (await db.pool.query('SELECT fulfillment_state FROM orders WHERE id=$1', [fixture.orderId])).rows[0]!.fulfillment_state;
  assert.equal(state, 'NOT_READY');
  const job = (await db.pool.query("SELECT state,last_error_code FROM worker_jobs WHERE aggregate_id=$1 AND kind='DELIVERY'", [fixture.orderId])).rows[0]!;
  assert.equal(job.state, 'FAILED');
  assert.equal(job.last_error_code, 'DELIVERY_INELIGIBLE');
});

test('P17 Owner pending confirmation is blocked after the delivery engine acquires its lease', async () => {
  const options = syntheticOptions();
  const fixture = await syntheticPaidFixture(db.pool, options);
  const transport = new InterceptedTelegramTransport();
  const engine = new TestFulfillmentEngine(db.pool, new FakePartnerPurchaseProvider(), transport, options);
  await engine.purchaseTick();
  const claim = await engine.claimDelivery();
  assert.ok(claim);
  await db.pool.query(`INSERT INTO refund_requests(order_id,owner_telegram_snapshot,amount_vnd)
    SELECT id,owner_telegram_snapshot,total_snapshot_vnd FROM orders WHERE id=$1`, [fixture.orderId]);
  const service = new OrderResolutionService(db.pool);
  await service.ownerAction(fixture.orderId, 'REVIEW', 'owner', 1);
  await assert.rejects(
    service.ownerAction(fixture.orderId, 'PENDING_CONFIRMATION', 'owner', 2,
      { reference: 'isolated', hash: 'e'.repeat(64) }),
    /REFUND_(DELIVERY_CONFLICT|OUTCOME_UNCERTAIN)/,
  );
  assert.equal((await db.pool.query('SELECT refund_state FROM orders WHERE id=$1', [fixture.orderId])).rows[0]!.refund_state, 'NONE');
  assert.equal(transport.sent.length, 0);
});

test('P17 simultaneous delivery claim and Owner refund recording serialize on the order', async () => {
  const isolated = await isolatedTestDatabase();
  try {
    const options = syntheticOptions();
    const fixture = await syntheticPaidFixture(isolated.pool, options);
    const transport = new InterceptedTelegramTransport();
    const engine = new TestFulfillmentEngine(isolated.pool, new FakePartnerPurchaseProvider(), transport, options);
    await engine.purchaseTick();
    const code = (await isolated.pool.query('SELECT public_code FROM orders WHERE id=$1', [fixture.orderId])).rows[0]!.public_code;
    await requestOrderRefund(isolated.pool, '101', code);
    const service = new OrderResolutionService(isolated.pool);
    await service.ownerAction(fixture.orderId, 'REVIEW', 'owner', 1);
    const [delivery, refund] = await Promise.allSettled([
      engine.claimDelivery(),
      service.ownerAction(fixture.orderId, 'PENDING_CONFIRMATION', 'owner', 2,
        { reference: 'isolated-race', hash: 'f'.repeat(64) }),
    ]);
    assert.equal(delivery.status, 'fulfilled');
    if (delivery.value) {
      assert.equal(refund.status, 'rejected');
      if (refund.status === 'rejected')
        assert.match(refund.reason.code, /^REFUND_(OUTCOME_UNCERTAIN|DELIVERY_CONFLICT|SUPPLIER_UNCERTAIN)$/);
      await engine.processDelivery(delivery.value);
      const final = await service.get(fixture.orderId);
      assert.equal(final!.fulfillmentState, 'DELIVERED');
      assert.equal(final!.refundState, 'NONE');
      assert.equal(transport.sent.length, 1);
      await assert.rejects(requestOrderRefund(isolated.pool, '101', code), /REFUND_NOT_ELIGIBLE/);
    } else {
      assert.equal(refund.status, 'fulfilled');
      assert.equal((await service.get(fixture.orderId))!.refundState, 'REFUND_PENDING');
      assert.equal(transport.sent.length, 0);
    }
  } finally { await isolated.close(); }
});

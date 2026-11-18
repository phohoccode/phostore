import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pino from 'pino';
import { isolatedTestDatabase } from '@sumistore/database';
import { DiscountService, type PaymentEngine } from '@sumistore/payments';
import { createApi } from './server.js';

test('discount HTTP routes enforce auth, strict payloads, revision and private listing', async () => {
  const db = await isolatedTestDatabase();
  await db.pool.query(
    "INSERT INTO admin_users(auth_subject,role) VALUES('discount-http-admin','ADMIN')",
  );
  const app = createApi({
    logger: pino({ level: 'silent' }),
    discounts: new DiscountService(db.pool),
    verifyAdmin: async (r) =>
      r.headers.authorization === 'Bearer admin'
        ? { subject: 'discount-http-admin', role: 'admin' }
        : null,
  });
  const rules = {
    code: 'PRIVATE_HTTP',
    discountType: 'FIXED_VND',
    discountValue: 1000,
    startsAt: new Date(Date.now() - 10000).toISOString(),
    isActive: true,
  };
  const headers = { authorization: 'Bearer admin' };
  try {
    for (const method of ['GET', 'POST'] as const)
      assert.equal(
        (
          await app.inject({
            method,
            url: '/admin/discount-codes',
            ...(method === 'POST' ? { payload: rules } : {}),
          })
        ).statusCode,
        401,
      );
    const created = await app.inject({
      method: 'POST',
      url: '/admin/discount-codes',
      headers,
      payload: rules,
    });
    assert.equal(created.statusCode, 201);
    const d = created.json().data;
    assert.equal(created.headers['cache-control'], 'no-store, private');
    assert.equal(
      (
        await app.inject({
          method: 'POST',
          url: '/admin/discount-codes',
          headers,
          payload: { ...rules, code: 'private_http' },
        })
      ).statusCode,
      409,
    );
    assert.equal(
      (await app.inject({ method: 'GET', url: '/public/promotions' })).body.includes(
        'PRIVATE_HTTP',
      ),
      false,
    );
    assert.equal(
      (await app.inject({ method: 'GET', url: '/public/promotions?code=PRIVATE_HTTP' })).statusCode,
      400,
    );
    assert.equal(
      (
        await app.inject({
          method: 'GET',
          url: '/admin/discount-codes?visibility=PRIVATE&page=1&limit=10',
          headers,
        })
      ).json().data.total,
      1,
    );
    const updated = await app.inject({
      method: 'PUT',
      url: `/admin/discount-codes/${d.id}`,
      headers,
      payload: { revision: d.revision, rules: { ...rules, discountValue: 500 } },
    });
    assert.equal(updated.statusCode, 200);
    assert.equal(
      (
        await app.inject({
          method: 'PATCH',
          url: `/admin/discount-codes/${d.id}`,
          headers,
          payload: { revision: updated.json().data.revision, visibility: 'PUBLIC' },
        })
      ).statusCode,
      200,
    );
    assert.equal(
      (await app.inject({ method: 'GET', url: '/public/promotions' })).json().data.items[0].code,
      'PRIVATE_HTTP',
    );
    assert.equal(
      (
        await app.inject({
          method: 'PATCH',
          url: `/admin/discount-codes/${d.id}`,
          headers,
          payload: { revision: 1, isActive: false },
        })
      ).statusCode,
      409,
    );
    assert.equal(
      (
        await app.inject({
          method: 'POST',
          url: '/admin/discount-codes',
          headers,
          payload: { ...rules, code: 'MORE', totalVnd: 1 },
        })
      ).statusCode,
      400,
    );
    const audit = (
      await db.pool.query("SELECT metadata FROM audit_logs WHERE aggregate_type='DISCOUNT'")
    ).rows;
    assert.doesNotMatch(JSON.stringify(audit), /PRIVATE_HTTP/);
  } finally {
    await app.close();
    await db.close();
  }
});

test('checkout discount contract rejects spoofed money, stacking and unauthenticated identity', async () => {
  const customerId = randomUUID(),
    productId = randomUUID();
  let received: unknown[] = [];
  const payments = {
    publicWebsiteCheckoutEnabled: true,
    websiteQuote: async (...args: unknown[]) => {
      received = args;
      return { totalVnd: 9000 };
    },
    websiteCheckout: async (...args: unknown[]) => {
      received = args;
      return { amountVnd: 9000 };
    },
  } as unknown as PaymentEngine;
  const app = createApi({
    logger: pino({ level: 'silent' }),
    payments,
    verifyCustomer: async (r) =>
      r.headers.authorization === 'Bearer customer'
        ? { customerId, subject: 'verified', email: null }
        : null,
  });
  try {
    const payload = { items: [{ productId, quantity: 1 }], discountCode: 'PRIVATE_HTTP' };
    assert.equal(
      (await app.inject({ method: 'POST', url: '/checkout/quote', payload })).statusCode,
      401,
    );
    const headers = { authorization: 'Bearer customer' };
    const q = await app.inject({ method: 'POST', url: '/checkout/quote', headers, payload });
    assert.equal(q.statusCode, 200);
    assert.equal(q.headers['cache-control'], 'no-store, private');
    assert.equal(received[0], customerId);
    assert.equal(received[2], 'PRIVATE_HTTP');
    for (const extra of [
      { totalVnd: 1 },
      { discountVnd: 9000 },
      { customerId: randomUUID() },
      { discountCodes: ['A', 'B'] },
    ])
      assert.equal(
        (
          await app.inject({
            method: 'POST',
            url: '/checkout/quote',
            headers,
            payload: { ...payload, ...extra },
          })
        ).statusCode,
        400,
      );
    const checkout = {
      productId,
      quantity: 1,
      idempotencyKey: 'discount-http-key',
      quoteToken: 'signed-quote',
      discountCode: 'PRIVATE_HTTP',
    };
    assert.equal(
      (await app.inject({ method: 'POST', url: '/checkout', headers, payload: checkout }))
        .statusCode,
      200,
    );
    assert.equal(received[0], customerId);
    assert.equal(received[6], 'PRIVATE_HTTP');
    assert.equal(
      (
        await app.inject({
          method: 'POST',
          url: '/checkout',
          headers,
          payload: { ...checkout, final_amount: 1 },
        })
      ).statusCode,
      400,
    );
  } finally {
    await app.close();
  }
});

import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { isolatedTestDatabase, createLocalPool } from '@sumistore/database';
import { CatalogRepository } from '@sumistore/catalog';
import type { CreateQrRequest, PayosFact, QrPayosPort } from '@sumistore/payos';
import { PayosCreateError } from '@sumistore/payos';
import { PaymentEngine, websiteCheckoutOwner, type PaymentOptions } from './index.js';
import { DiscountService } from './discount-admin.js';
import type { DiscountCodeInput } from '@sumistore/contracts';

let db: Awaited<ReturnType<typeof isolatedTestDatabase>>;
let now: Date;
let productId: string;
let customerId: string;
let port: Fixture;
let engine: PaymentEngine;
const customer = {
  callbackSecret: 'checkout-safety-isolated-secret-at-least-32',
  maxAgeSeconds: 3600,
};
const options = (): PaymentOptions => ({
  enabled: true,
  mode: 'LIVE',
  channel: 'WEBSITE',
  testMode: false,
  botTestMode: false,
  testUserIds: [],
  customer,
  now: () => now,
  returnUrl: 'https://shop.example/return',
  cancelUrl: 'https://shop.example/cancel',
  logger: { info() {}, warn() {}, error() {} },
});
class Fixture implements QrPayosPort {
  readonly mode = 'LIVE' as const;
  readonly merchantFingerprint = 'c'.repeat(64);
  requests: CreateQrRequest[] = [];
  gets = 0;
  unknown = false;
  async create(request: CreateQrRequest) {
    this.requests.push(request);
    if (this.unknown) throw new Error('ISOLATED_LOST_RESPONSE');
    return {
      ...request,
      paymentLinkId: `link-${request.orderCode}`,
      qrCode: 'ISOLATED_QR',
      checkoutUrl: 'https://provider.example/checkout',
    };
  }
  receipt(index = 0, status: PayosFact['status'] = 'PAID', reference?: string): PayosFact {
    const request = this.requests[index]!;
    const ref = reference ?? `receipt-${request.orderCode}`;
    return {
      orderCode: request.orderCode,
      linkId: `link-${request.orderCode}`,
      amount: status === 'PAID' ? request.amount : 0,
      linkAmount: request.amount,
      currency: 'VND',
      status,
      reference: ref,
      eventKey: `${request.orderCode}-${status}-${ref}`,
      description: request.description,
    };
  }
  async get(code: number) {
    this.gets++;
    if (this.unknown) throw new Error('ISOLATED_LOOKUP_TIMEOUT');
    return this.receipt(
      this.requests.findIndex((r) => r.orderCode === code),
      'PENDING',
    );
  }
  async cancel(code: number) {
    return this.receipt(
      this.requests.findIndex((r) => r.orderCode === code),
      'CANCELED',
    );
  }
  // Signature verification itself is covered by the signed SDK adapter suites.
  async verify(body: unknown) {
    return body as PayosFact;
  }
}
const newCustomer = async () =>
  String((await db.pool.query('INSERT INTO customers DEFAULT VALUES RETURNING id')).rows[0]!.id);
before(async () => {
  db = await isolatedTestDatabase();
});
after(async () => {
  await db?.close();
});
beforeEach(async () => {
  await db.pool.query(
    'TRUNCATE customers,categories,orders,payments,payment_intents,payment_event_inbox,payment_events,payment_notifications,worker_jobs,payos_code_authority,audit_logs CASCADE',
  );
  now = new Date();
  const supplier = (
    await db.pool.query(
      "INSERT INTO supplier_products(supplier_product_id,name,cost_price_vnd,stock_qty,stock_status,supplier_active) VALUES($1,'Fixture',1000,100,'IN_STOCK',true) RETURNING id",
      [randomUUID()],
    )
  ).rows[0]!.id;
  productId = String(
    (
      await db.pool.query(
        "INSERT INTO store_products(supplier_product_id,display_name) VALUES($1,'Fixture') RETURNING id",
        [supplier],
      )
    ).rows[0]!.id,
  );
  await new CatalogRepository(db.pool, {
    minMarginBps: 1000,
    maxAgeSeconds: 3600,
    lowBalanceVnd: 1,
  }).update(
    productId,
    {
      version: 1,
      title: 'Approved fixture',
      description: 'Fixture',
      salePriceVnd: 10000,
      isPublished: true,
    },
    'test:owner',
  );
  customerId = await newCustomer();
  port = new Fixture();
  engine = new PaymentEngine(db.pool, port, options());
  await db.pool.query('TRUNCATE discount_codes CASCADE');
  await db.pool.query(
    "INSERT INTO admin_users(auth_subject,role) VALUES('discount-owner','OWNER') ON CONFLICT(auth_subject) DO UPDATE SET active=true",
  );
  await db.pool.query(
    `INSERT INTO settings(key,value) VALUES('discount_payment_policy','{"minimumPaymentVnd":2000}') ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value`,
  );
});

const rules = (extra: Partial<DiscountCodeInput> = {}): DiscountCodeInput => ({
  code: 'SAVE10',
  discountType: 'PERCENT',
  discountValue: 10,
  startsAt: new Date(Date.now() - 60000).toISOString(),
  isActive: true,
  ...extra,
});
const service = () => new DiscountService(db.pool);
const apply = async (
  cid = customerId,
  code = 'SAVE10',
  key = randomUUID(),
  product = productId,
) => {
  const quote = await engine.websiteQuote(cid, [{ productId: product, quantity: 1 }], code);
  return engine.websiteCheckout(cid, product, key, 1, quote.quoteToken, undefined, code);
};
const state = async () =>
  (await db.pool.query('SELECT state FROM discount_reservations ORDER BY created_at')).rows.map(
    (r) => r.state,
  );

test('admin authorization, normalized unique, scope validation, private listing and rule freeze', async () => {
  await assert.rejects(service().save(rules(), 'stranger'), /ADMIN_FORBIDDEN/);
  const d = await service().save(rules({ code: ' save10 ' }), 'discount-owner');
  assert.equal(d.code, 'SAVE10');
  await assert.rejects(service().save(rules(), 'discount-owner'), /DISCOUNT_CODE_EXISTS/);
  await assert.rejects(
    service().save(
      rules({ code: 'BAD_SCOPE', scope: 'PRODUCTS', scopeIds: [randomUUID()] }),
      'discount-owner',
    ),
    /DISCOUNT_SCOPE_INVALID/,
  );
  assert.deepEqual(await service().publicList(), []);
  const edited = await service().save(
    rules({ discountValue: 15 }),
    'discount-owner',
    d.id,
    d.revision,
  );
  assert.equal(edited.discountValue, 15);
  const published = await service().patch(
    d.id,
    { revision: edited.revision, visibility: 'PUBLIC' },
    'discount-owner',
  );
  assert.equal((await service().publicList()).length, 1);
  await apply();
  await assert.rejects(
    service().save(rules(), 'discount-owner', d.id, published.revision),
    /DISCOUNT_RULES_LOCKED/,
  );
  await assert.rejects(
    db.pool.query('UPDATE discount_codes SET discount_value=20 WHERE id=$1', [d.id]),
    /DISCOUNT_RULES_LOCKED/,
  );
  await service().patch(d.id, { revision: published.revision, isActive: false }, 'discount-owner');
  await assert.rejects(
    engine.websiteQuote(customerId, [{ productId, quantity: 1 }], 'SAVE10'),
    /DISCOUNT_UNAVAILABLE/,
  );
});

test('signed quote, snapshot and provider use server total; duplicate checkout/webhook redeem once', async () => {
  await service().save(rules(), 'discount-owner');
  const q = await engine.websiteQuote(customerId, [{ productId, quantity: 2 }], 'save10');
  assert.equal(q.subtotalVnd, 20000);
  assert.equal(q.discountVnd, 2000);
  assert.equal(q.totalVnd, 18000);
  assert.deepEqual(await state(), []);
  const key = randomUUID();
  const views = await Promise.all(
    Array.from({ length: 6 }, () =>
      engine.websiteCheckout(customerId, productId, key, 2, q.quoteToken, undefined, 'SAVE10'),
    ),
  );
  assert.equal(new Set(views.map((v) => v.publicCode)).size, 1);
  assert.equal(port.requests.length, 1);
  assert.equal(port.requests[0]!.amount, 18000);
  assert.deepEqual(await state(), ['RESERVED']);
  await assert.rejects(engine.websiteCheckout(customerId, productId, key, 2), /CHECKOUT_CONFLICT/);
  await assert.rejects(
    engine.websiteCheckout(
      customerId,
      productId,
      randomUUID(),
      2,
      q.quoteToken,
      undefined,
      'OTHER',
    ),
    /INVALID_QUOTE/,
  );
  await assert.rejects(
    db.pool.query('UPDATE orders SET discount_snapshot=NULL'),
    /DISCOUNT_SNAPSHOT_IMMUTABLE/,
  );
  await Promise.all(Array.from({ length: 5 }, () => engine.webhook(port.receipt())));
  assert.deepEqual(await state(), ['REDEEMED']);
  assert.equal(
    (await db.pool.query("SELECT count(*)::int n FROM worker_jobs WHERE kind='PURCHASE'")).rows[0]!
      .n,
    1,
  );
  await db.pool.query("UPDATE orders SET purchase_state='QUEUED'");
  await db.pool.query("UPDATE orders SET purchase_state='PURCHASING'");
  await db.pool.query("UPDATE orders SET purchase_state='PURCHASE_FAILED'");
  assert.deepEqual(await state(), ['REDEEMED']);
});

test('independent pools serialize last slot; expiration releases and cannot redeem a late receipt', async () => {
  await service().save(rules({ totalUsageLimit: 1 }), 'discount-owner');
  const other = await newCustomer();
  const q1 = await engine.websiteQuote(customerId, [{ productId, quantity: 1 }], 'SAVE10');
  const q2 = await engine.websiteQuote(other, [{ productId, quantity: 1 }], 'SAVE10');
  const pool = createLocalPool(process.env, { options: `-c search_path=${db.schema},public` });
  try {
    const second = new PaymentEngine(pool, port, options());
    const result = await Promise.allSettled([
      engine.websiteCheckout(
        customerId,
        productId,
        randomUUID(),
        1,
        q1.quoteToken,
        undefined,
        'SAVE10',
      ),
      second.websiteCheckout(other, productId, randomUUID(), 1, q2.quoteToken, undefined, 'SAVE10'),
    ]);
    assert.equal(result.filter((r) => r.status === 'fulfilled').length, 1);
    assert.match(
      String((result.find((r) => r.status === 'rejected') as PromiseRejectedResult).reason),
      /DISCOUNT_LIMIT_REACHED/,
    );
    assert.equal(port.requests.length, 1);
    now = new Date(now.getTime() + 901000);
    await engine.expireDue();
    await engine.expireDue();
    assert.deepEqual(await state(), ['RELEASED']);
    await engine.webhook(port.receipt());
    assert.deepEqual(await state(), ['RELEASED']);
    assert.equal((await db.pool.query('SELECT count(*)::int n FROM worker_jobs')).rows[0]!.n, 0);
  } finally {
    await pool.end();
  }
});

test('UNKNOWN survives restart and expiry without freeing quota; no second provider create', async () => {
  await service().save(rules({ totalUsageLimit: 1 }), 'discount-owner');
  port.unknown = true;
  const q = await engine.websiteQuote(customerId, [{ productId, quantity: 1 }], 'SAVE10');
  const key = randomUUID();
  const view = await engine.websiteCheckout(
    customerId,
    productId,
    key,
    1,
    q.quoteToken,
    undefined,
    'SAVE10',
  );
  assert.equal(view.status, 'CREATE_UNKNOWN');
  engine = new PaymentEngine(db.pool, port, options());
  now = new Date(now.getTime() + 901000);
  await engine.expireDue();
  const retry = await engine.websiteCheckout(
    customerId,
    productId,
    key,
    1,
    q.quoteToken,
    undefined,
    'SAVE10',
  );
  assert.equal(retry.publicCode, view.publicCode);
  assert.equal(port.requests.length, 1);
  assert.deepEqual(await state(), ['RESERVED']);
  await assert.rejects(
    engine.websiteQuote(await newCustomer(), [{ productId, quantity: 1 }], 'SAVE10'),
    /DISCOUNT_LIMIT_REACHED/,
  );
});

test('per-customer limit counts paid and pending orders; customer cancellation retains slot until deadline', async () => {
  await service().save(rules({ perCustomerLimit: 1 }), 'discount-owner');
  const view = await apply();
  await engine.requestCustomerOrderCancellation(websiteCheckoutOwner(customerId), view.publicCode);
  assert.deepEqual(await state(), ['RESERVED']);
  await assert.rejects(
    engine.websiteQuote(customerId, [{ productId, quantity: 1 }], 'SAVE10'),
    /DISCOUNT_LIMIT_REACHED/,
  );
  await engine.webhook(port.receipt());
  assert.deepEqual(await state(), ['REDEEMED']);
  await assert.rejects(
    engine.websiteQuote(customerId, [{ productId, quantity: 1 }], 'SAVE10'),
    /DISCOUNT_LIMIT_REACHED/,
  );
  assert.ok(
    (await engine.websiteQuote(await newCustomer(), [{ productId, quantity: 1 }], 'SAVE10'))
      .quoteToken,
  );
});

test('canceled reservation releases after deadline and quote date boundaries, scope, stale rules fail safely', async () => {
  const category = (
    await db.pool.query(
      "INSERT INTO categories(supplier_category_id,name) VALUES('discount-test','Discount') RETURNING id",
    )
  ).rows[0]!.id;
  await service().save(rules({ scope: 'CATEGORIES', scopeIds: [category] }), 'discount-owner');
  await assert.rejects(
    engine.websiteQuote(customerId, [{ productId, quantity: 1 }], 'SAVE10'),
    /DISCOUNT_NOT_APPLICABLE/,
  );
  await db.pool.query('UPDATE supplier_products SET category_id=$1', [category]);
  const q = await engine.websiteQuote(customerId, [{ productId, quantity: 1 }], 'SAVE10');
  now = new Date(now.getTime() + 30001);
  await assert.rejects(
    engine.websiteCheckout(
      customerId,
      productId,
      randomUUID(),
      1,
      q.quoteToken,
      undefined,
      'SAVE10',
    ),
    /QUOTE_CHANGED/,
  );
  const v = await apply();
  await engine.requestCustomerOrderCancellation(websiteCheckoutOwner(customerId), v.publicCode);
  now = new Date(now.getTime() + 901000);
  await engine.expireDue();
  assert.deepEqual(await state(), ['RELEASED']);
  await service().save(
    rules({ code: 'FUTURE', startsAt: new Date(now.getTime() + 1).toISOString() }),
    'discount-owner',
  );
  await assert.rejects(
    engine.websiteQuote(customerId, [{ productId, quantity: 1 }], 'FUTURE'),
    /DISCOUNT_UNAVAILABLE/,
  );
  now = new Date(now.getTime() + 1);
  assert.equal(
    (await engine.websiteQuote(customerId, [{ productId, quantity: 1 }], 'FUTURE')).discountVnd,
    1000,
  );
  await service().save(rules({ code: 'EXPIRED', expiresAt: now.toISOString() }), 'discount-owner');
  await assert.rejects(
    engine.websiteQuote(customerId, [{ productId, quantity: 1 }], 'EXPIRED'),
    /DISCOUNT_UNAVAILABLE/,
  );
});

test('missing minimum policy fails closed for coupons only; quantity cost margin and rate limits enforced', async () => {
  await service().save(rules({ discountValue: 90 }), 'discount-owner');
  await assert.rejects(
    engine.websiteQuote(customerId, [{ productId, quantity: 2 }], 'SAVE10'),
    /DISCOUNT_NOT_APPLICABLE/,
  );
  await db.pool.query("DELETE FROM settings WHERE key='discount_payment_policy'");
  await assert.rejects(
    engine.websiteQuote(customerId, [{ productId, quantity: 1 }], 'SAVE10'),
    /DISCOUNTS_UNAVAILABLE/,
  );
  assert.equal(
    (await engine.websiteQuote(customerId, [{ productId, quantity: 1 }])).totalVnd,
    10000,
  );
  for (let i = 0; i < 18; i++)
    await assert.rejects(
      engine.websiteQuote(customerId, [{ productId, quantity: 1 }], 'UNKNOWN'),
      /DISCOUNT_UNAVAILABLE/,
    );
  await assert.rejects(
    engine.websiteQuote(customerId, [{ productId, quantity: 1 }], 'UNKNOWN'),
    /DISCOUNT_RATE_LIMITED/,
  );
});

test('definitive provider rejection frees quota but retry keeps the failed order', async () => {
  await service().save(rules({ totalUsageLimit: 1 }), 'discount-owner');
  port.create = async (request) => {
    port.requests.push(request);
    throw new PayosCreateError('PROVIDER_REQUEST', {
      outcome: 'rejected',
      isOutcomeAmbiguous: false,
      reconciliationNeeded: false,
      providerCode: '400',
    });
  };
  const q = await engine.websiteQuote(customerId, [{ productId, quantity: 1 }], 'SAVE10');
  const key = randomUUID();
  const view = await engine.websiteCheckout(
    customerId,
    productId,
    key,
    1,
    q.quoteToken,
    undefined,
    'SAVE10',
  );
  assert.equal(view.status, 'FAILED');
  assert.deepEqual(await state(), ['RELEASED']);
  assert.equal(
    (await engine.websiteCheckout(customerId, productId, key, 1, q.quoteToken, undefined, 'SAVE10'))
      .publicCode,
    view.publicCode,
  );
  assert.equal(port.requests.length, 1);
  assert.equal(
    (await engine.websiteQuote(await newCustomer(), [{ productId, quantity: 1 }], 'SAVE10'))
      .totalVnd,
    9000,
  );
});

test('quota lock spans different products and fresh quote can recover its own held slot', async () => {
  const supplier = (
    await db.pool.query(
      "INSERT INTO supplier_products(supplier_product_id,name,cost_price_vnd,stock_qty,stock_status,supplier_active) VALUES($1,'Other',1000,100,'IN_STOCK',true) RETURNING id",
      [randomUUID()],
    )
  ).rows[0]!.id;
  const otherProduct = (
    await db.pool.query(
      "INSERT INTO store_products(supplier_product_id,display_name) VALUES($1,'Other') RETURNING id",
      [supplier],
    )
  ).rows[0]!.id as string;
  await new CatalogRepository(db.pool, {
    minMarginBps: 1000,
    maxAgeSeconds: 3600,
    lowBalanceVnd: 1,
  }).update(
    otherProduct,
    {
      version: 1,
      title: 'Approved other',
      description: 'Other',
      salePriceVnd: 10000,
      isPublished: true,
    },
    'test:owner',
  );
  await service().save(
    rules({ scope: 'PRODUCTS', scopeIds: [productId, otherProduct], totalUsageLimit: 1 }),
    'discount-owner',
  );
  const other = await newCustomer();
  const quotes = await Promise.all([
    engine.websiteQuote(customerId, [{ productId, quantity: 1 }], 'SAVE10'),
    engine.websiteQuote(other, [{ productId: otherProduct, quantity: 1 }], 'SAVE10'),
  ]);
  const results = await Promise.allSettled([
    engine.websiteCheckout(
      customerId,
      productId,
      randomUUID(),
      1,
      quotes[0]!.quoteToken,
      undefined,
      'SAVE10',
    ),
    engine.websiteCheckout(
      other,
      otherProduct,
      randomUUID(),
      1,
      quotes[1]!.quoteToken,
      undefined,
      'SAVE10',
    ),
  ]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal((await state()).length, 1);
  const winner = results[0]!.status === 'fulfilled' ? 0 : 1;
  const q = await engine.websiteQuote(
    winner === 0 ? customerId : other,
    [{ productId: winner === 0 ? productId : otherProduct, quantity: 1 }],
    'SAVE10',
  );
  assert.equal(q.totalVnd, 9000);
});

test('rule revision, live stock, and product price changes invalidate coupon checkout', async () => {
  const d = await service().save(rules(), 'discount-owner');
  let q = await engine.websiteQuote(customerId, [{ productId, quantity: 1 }], 'SAVE10');
  await service().save(rules({ discountValue: 15 }), 'discount-owner', d.id, d.revision);
  await assert.rejects(
    engine.websiteCheckout(
      customerId,
      productId,
      randomUUID(),
      1,
      q.quoteToken,
      undefined,
      'SAVE10',
    ),
    /QUOTE_CHANGED/,
  );
  q = await engine.websiteQuote(customerId, [{ productId, quantity: 1 }], 'SAVE10');
  await db.pool.query('UPDATE store_products SET sale_price_vnd=11000 WHERE id=$1', [productId]);
  await assert.rejects(
    engine.websiteCheckout(
      customerId,
      productId,
      randomUUID(),
      1,
      q.quoteToken,
      undefined,
      'SAVE10',
    ),
    /QUOTE_CHANGED/,
  );
  q = await engine.websiteQuote(customerId, [{ productId, quantity: 1 }], 'SAVE10');
  await db.pool.query("UPDATE supplier_products SET stock_qty=0,stock_status='OUT_OF_STOCK'");
  await assert.rejects(
    engine.websiteCheckout(
      customerId,
      productId,
      randomUUID(),
      1,
      q.quoteToken,
      undefined,
      'SAVE10',
    ),
    /PRODUCT_UNAVAILABLE/,
  );
  assert.equal(port.requests.length, 0);
});

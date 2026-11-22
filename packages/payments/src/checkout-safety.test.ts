import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { isolatedTestDatabase, createLocalPool } from '@sumistore/database';
import { CatalogRepository } from '@sumistore/catalog';
import { CustomerRepository } from '@sumistore/customer';
import type { CreateQrRequest, PayosFact, QrPayosPort } from '@sumistore/payos';
import { PaymentEngine, websiteCheckoutOwner, type PaymentOptions } from './index.js';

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
      "INSERT INTO supplier_products(supplier_product_id,name,cost_price_vnd,stock_qty,stock_status,supplier_active) VALUES($1,'Fixture',1000,3,'IN_STOCK',true) RETURNING id",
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
});

test('UUID casing and opaque product references with changed keys share one checkout, and keys cannot change context', async () => {
  const opaque = (await new CustomerRepository(db.pool, customer).products(null, 1)).items[0]!.id;
  const views = await Promise.all(
    Array.from({ length: 12 }, (_, n) =>
      n % 2
        ? engine.websiteCheckout(
            customerId.toUpperCase(),
            productId.toUpperCase(),
            `case-key-${n}`,
            1,
          )
        : engine.checkout(
            opaque,
            websiteCheckoutOwner(customerId),
            `token-key-${n}`,
            1,
            undefined,
            customerId,
          ),
    ),
  );
  assert.equal(new Set(views.map((v) => v.token)).size, 1);
  assert.equal(port.requests.length, 1);
  await assert.rejects(
    engine.websiteCheckout(customerId, productId, 'case-key-1', 2),
    /CHECKOUT_CONFLICT/,
  );
  await assert.rejects(
    engine.websiteCheckout(customerId, randomUUID(), 'case-key-1', 1),
    /CHECKOUT_CONFLICT/,
  );
  const quote = await engine.websiteQuote(customerId, [
    { productId: productId.toUpperCase(), quantity: 1 },
    { productId, quantity: 1 },
  ]);
  assert.equal(quote.lines.length, 1);
  assert.equal(quote.lines[0]!.quantity, 2);
});

test('new-attempt admission leaves active QR reuse and replays available', async () => {
  let admissions = 0;
  const admit = async () => {
    if (++admissions > 1) throw new Error('ADMISSION_LIMITED');
  };
  const checkout = (id: string, key: string) =>
    engine.websiteCheckout(id, productId, key, 1, undefined, undefined, undefined, 'PAYOS_QR', admit);
  const payment = await checkout(customerId, 'rate-test-key');
  assert.equal((await checkout(customerId, 'rate-test-key')).token, payment.token);
  assert.equal((await checkout(customerId, 'rate-test-reopen')).token, payment.token);
  assert.equal((await engine.websiteStatusForCustomer(payment.token, customerId)).status, 'PENDING');
  await assert.rejects(checkout(await newCustomer(), 'rate-test-new'), /ADMISSION_LIMITED/);
  assert.equal(port.requests.length, 1);
  assert.equal(admissions, 2);
  assert.equal((await db.pool.query('SELECT count(*)::int AS n FROM orders')).rows[0]!.n, 1);
});

test('quote signatures bind customer, product, quantity, price, version and expiry', async () => {
  const quote = await engine.websiteQuote(customerId, [{ productId, quantity: 1 }]);
  assert.ok(quote.quoteToken);
  const [payload, signature] = quote.quoteToken!.split('.');
  await assert.rejects(
    engine.websiteCheckout(
      customerId,
      productId,
      'quote-test-key',
      1,
      `${payload}.${signature!.slice(0, -2)}xx`,
    ),
    /INVALID_QUOTE/,
  );
  await assert.rejects(
    engine.websiteCheckout(await newCustomer(), productId, 'quote-test-key', 1, quote.quoteToken),
    /INVALID_QUOTE/,
  );
  await assert.rejects(
    engine.websiteCheckout(customerId, productId, 'quote-test-key', 2, quote.quoteToken),
    /INVALID_QUOTE/,
  );
  await db.pool.query(
    'UPDATE store_products SET sale_price_vnd=11000,version=version+1 WHERE id=$1',
    [productId],
  );
  await assert.rejects(
    engine.websiteCheckout(customerId, productId, 'quote-test-key', 1, quote.quoteToken),
    /QUOTE_CHANGED/,
  );
  const refreshed = await engine.websiteQuote(customerId, [{ productId, quantity: 1 }]);
  now = new Date(now.getTime() + 31000);
  await assert.rejects(
    engine.websiteCheckout(customerId, productId, 'quote-test-key', 1, refreshed.quoteToken),
    /QUOTE_CHANGED/,
  );
  assert.equal(port.requests.length, 0);
  const valid = await engine.websiteQuote(customerId, [{ productId, quantity: 1 }]);
  assert.equal(
    (await engine.websiteCheckout(customerId, productId, 'quote-test-key', 1, valid.quoteToken))
      .amountVnd,
    11000,
  );
});

test('independent pools serialize stock reservations; a buyer can retry its own hold and cancellation releases stock', async () => {
  const other = createLocalPool(process.env, { options: `-c search_path=${db.schema},public` });
  try {
    const second = new PaymentEngine(other, port, options());
    const buyers = await Promise.all(Array.from({ length: 6 }, () => newCustomer()));
    const results = await Promise.allSettled(
      buyers.map((id, n) =>
        (n % 2 ? second : engine).websiteCheckout(id, productId, `stock-key-${n}`, 1),
      ),
    );
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 3);
    assert.equal(port.requests.length, 3);
    for (const result of results)
      if (result.status === 'rejected') assert.match(String(result.reason), /QUANTITY_UNAVAILABLE/);
    const winner = results.findIndex((r) => r.status === 'fulfilled');
    const loser = results.findIndex((r) => r.status === 'rejected');
    const quote = await engine.websiteQuote(buyers[winner]!, [{ productId, quantity: 1 }]);
    assert.equal(quote.lines[0]!.availableStock, 1);
    const winning = results[winner]!;
    if (winning.status !== 'fulfilled') throw new Error('MISSING_WINNER');
    assert.equal(
      (
        await engine.websiteCheckout(
          buyers[winner]!,
          productId,
          'lost-response-retry',
          1,
          quote.quoteToken,
        )
      ).token,
      winning.value.token,
    );
    await engine.cancel(winning.value.token, websiteCheckoutOwner(buyers[winner]!));
    assert.equal(
      (await engine.websiteCheckout(buyers[loser]!, productId, 'released-stock-key', 1)).status,
      'PENDING',
    );
    assert.equal(
      (
        await db.pool.query(
          "SELECT sum(quantity)::int n FROM checkout_stock_reservations WHERE state='HELD'",
        )
      ).rows[0]!.n,
      3,
    );
  } finally {
    await other.end();
  }
});

test('ambiguous create and expired local TTL retain one order and its stock hold', async () => {
  port.unknown = true;
  const first = await engine.websiteCheckout(customerId, productId, 'unknown-create-key', 1);
  assert.ok(['CREATE_UNKNOWN', 'PAYMENT_REVIEW'].includes(first.status));
  now = new Date(now.getTime() + 901000);
  await engine.expireDue();
  assert.equal(
    (await engine.websiteCheckout(customerId, productId, 'new-key-after-timeout', 1)).token,
    first.token,
  );
  await assert.rejects(
    engine.websiteCheckout(customerId, productId, 'unknown-quantity-key', 2),
    /PAYMENT_RECONCILIATION_REQUIRED/,
  );
  await engine.recoverPending();
  assert.equal(port.requests.length, 1);
  assert.equal((await db.pool.query('SELECT count(*)::int n FROM orders')).rows[0]!.n, 1);
  assert.equal(
    (await db.pool.query('SELECT state FROM checkout_stock_reservations')).rows[0]!.state,
    'HELD',
  );
});

test('webhook and reconcile share replay identity; additional receipts enter review without a second capture/job', async () => {
  const view = await engine.websiteCheckout(customerId, productId, 'receipt-test-key', 1);
  const pending = port.receipt(0, 'PENDING');
  await engine.ingest(pending, 'RECONCILE');
  await engine.webhook(pending);
  assert.equal(
    (await db.pool.query('SELECT count(*)::int n FROM payment_event_inbox')).rows[0]!.n,
    1,
  );
  assert.equal(
    (await db.pool.query('SELECT signature_verified FROM payment_event_inbox')).rows[0]!
      .signature_verified,
    true,
  );
  const paid = port.receipt();
  await Promise.all(Array.from({ length: 20 }, () => engine.webhook(paid)));
  await engine.webhook({ ...paid, eventKey: 'same-receipt-new-envelope' });
  assert.equal(
    (await db.pool.query('SELECT count(*)::int n FROM payment_receipt_reviews')).rows[0]!.n,
    0,
  );
  await engine.webhook(port.receipt(0, 'PAID', 'second-bank-transaction'));
  assert.equal((await engine.websiteStatusForCustomer(view.token, customerId)).status, 'PAID');
  assert.equal(
    (await db.pool.query("SELECT count(*)::int n FROM worker_jobs WHERE kind='PURCHASE'")).rows[0]!
      .n,
    1,
  );
  assert.equal(
    (await db.pool.query('SELECT reason FROM payment_receipt_reviews')).rows[0]!.reason,
    'ADDITIONAL_PAYMENT',
  );
  assert.equal((await engine.list({ attentionOnly: true })).total, 1);
});

test('status recovery uses a shared durable claim across instances and respects its backoff', async () => {
  const view = await engine.websiteCheckout(customerId, productId, 'recovery-test-key', 1);
  now = new Date(now.getTime() + 16000);
  const second = new PaymentEngine(db.pool, port, options());
  await Promise.all([engine.recoverPending(), second.recoverPending()]);
  assert.equal(port.gets, 1);
  await engine.websiteStatusForCustomer(view.token, customerId);
  assert.equal(port.gets, 1);
  now = new Date(now.getTime() + 31000);
  await second.recoverPending();
  assert.equal(port.gets, 2);
});

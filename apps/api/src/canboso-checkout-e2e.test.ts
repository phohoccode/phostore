/** Real isolated PostgreSQL + Fastify + payOS verifier + Worker + registered adapter.
 * All provider HTTP is intercepted in this test file. No live money or delivery.
 */
import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import pino from 'pino';
import { isolatedTestDatabase } from '@sumistore/database';
import { CatalogRepository } from '@sumistore/catalog';
import { PaymentEngine } from '@sumistore/payments';
import { LiveQrPayosAdapter, liveSdk, type CreateQrRequest } from '@sumistore/payos';
import { FulfillmentEngine } from '@sumistore/fulfillment';
import { createCanbosoSupplierAdapter, SupplierRegistry } from '@sumistore/sumistore';
import { decryptUtf8 } from '@sumistore/security';
import type { PurchaseInputs, PurchaseRequirements } from '@sumistore/contracts';
import { createApi } from './server.js';

let db: Awaited<ReturnType<typeof isolatedTestDatabase>>;
let app: ReturnType<typeof createApi>;
let payment: PaymentEngine;
let worker: FulfillmentEngine;
let customerId: string;
let productId: string;
let offerId: string;
let sourceId: string;
let sourceType: string;
let requests: CreateQrRequest[];
let supplierPosts: Array<{ body: Record<string, unknown>; key: string | null }>;
let sdk: ReturnType<typeof liveSdk>;
let scenario: 'completed' | 'paid' | 'missing' | 'timeout' | '409' | '503' | 'malformed';
let quoteTime: Date | undefined;
const encryption = randomBytes(32).toString('base64');
const previousMode = process.env.PURCHASE_RUNTIME_MODE;
const previousNode = process.env.NODE_ENV;
const customer = { callbackSecret: 'p04-1-isolated-callback-secret-at-least-32', maxAgeSeconds: 60 };
const quiet = { info() {}, warn() {}, error() {} };

before(async () => {
  process.env.NODE_ENV = 'test';
  db = await isolatedTestDatabase();
  // Only the isolated harness uses LIVE-mode contracts with fake transports.
  // This does not change .env or construct the production runtime.
  process.env.PURCHASE_RUNTIME_MODE = 'live';
});
after(async () => {
  await app?.close();
  await db?.close();
  if (previousMode === undefined) delete process.env.PURCHASE_RUNTIME_MODE;
  else process.env.PURCHASE_RUNTIME_MODE = previousMode;
  if (previousNode === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = previousNode;
});
beforeEach(async () => {
  await app?.close();
  await db.pool.query('TRUNCATE customers,store_products,supplier_offers,orders,payments,payment_intents,payment_event_inbox,payment_events,worker_jobs,audit_logs CASCADE');
  await db.pool.query("UPDATE suppliers SET status='ENABLED' WHERE id='canboso'");
  await db.pool.query('UPDATE canboso_purchase_control SET enabled=true');
  requests = [];
  supplierPosts = [];
  scenario = 'completed';
  quoteTime = undefined;
  customerId = String((await db.pool.query('INSERT INTO customers DEFAULT VALUES RETURNING id')).rows[0]!.id);
  sdk = liveSdk({ clientId: 'isolated', apiKey: 'isolated', checksumKey: 'isolated-signing-fixture',
    baseURL: 'https://payment.example', fetchImpl: async (_url, init) => {
      const request = JSON.parse(String(init?.body)) as CreateQrRequest;
      requests.push(request);
      const data = { ...request, currency: 'VND', status: 'PENDING', paymentLinkId: `link-${request.orderCode}`,
        checkoutUrl: 'https://payment.example/checkout', qrCode: 'P04_1_INTERCEPTED_QR' };
      return new Response(JSON.stringify({ code: '00', desc: 'isolated', data,
        signature: await sdk.crypto.createSignatureFromObj(data, sdk.checksumKey) }));
    } });
  payment = new PaymentEngine(db.pool, new LiveQrPayosAdapter(sdk, { timeoutMs: 1000, maxRetries: 0 }), {
    enabled: true, mode: 'LIVE', channel: 'WEBSITE', testMode: false, botTestMode: false, testUserIds: [],
    customer, now: () => quoteTime ?? new Date(), returnUrl: 'https://shop.example/return', cancelUrl: 'https://shop.example/cancel',
    canbosoPurchaseEnabled: true, purchaseInputKeys: { currentKeyVersion: 'test_v1', keyring: { test_v1: encryption } }, logger: quiet,
  });
  const adapter = createCanbosoSupplierAdapter({ buyerKey: 'p04-1-fixture-key', purchaseEnabled: true,
    fetchImpl: async (_url, init) => {
      supplierPosts.push({ body: JSON.parse(String(init?.body)), key: new Headers(init?.headers).get('Idempotency-Key') });
      if (scenario === 'timeout') throw new Error('ISOLATED_LOST_RESPONSE');
      if (scenario === '409' || scenario === '503') return new Response(JSON.stringify({ success: false }), {
        status: Number(scenario), headers: { 'content-type': 'application/json' },
      });
      if (scenario === 'malformed') return new Response('{}', { headers: { 'content-type': 'application/json' } });
      const quantity = Number(supplierPosts.at(-1)!.body.quantity);
      return new Response(JSON.stringify({ success: true, lang: 'vi', order: {
        orderCode: 'ORDER_ISOLATED', status: scenario === 'paid' ? 'paid' : 'completed', productId: sourceId,
        productName: 'Test product', productType: sourceType, quantity, bonusQuantity: 0, finalQuantity: quantity,
      }, payment: { amount: 1000 * quantity, currency: 'VND', originalAmount: 1000 * quantity,
        amountText: 'isolated', originalAmountText: 'isolated', discountPercent: 0, discountAmount: 0,
        discountAmountText: 'isolated', balance: 100000, balanceText: 'isolated' },
      ...(scenario === 'missing' || scenario === 'paid' ? {} : { delivery: { accounts: Array.from({ length: quantity }, (_, n) => ({
        user: `isolated-user-${n}`, password: `isolated-secret-${n}`,
      })) } }),
      }), { headers: { 'content-type': 'application/json' } });
    } });
  worker = new FulfillmentEngine(db.pool, new SupplierRegistry().register(adapter), {
    mode: 'LIVE', async sendPrivate() { throw new Error('WEBSITE_MUST_NOT_SEND_TELEGRAM'); },
  }, { enabled: true, mode: 'LIVE', fixtureTag: 'P08_LIVE', testOwnerIds: [],
    currentKeyVersion: 'test_v1', keyring: { test_v1: encryption }, customer });
  app = createApi({ databasePool: db.pool, payments: payment, logger: pino({ level: 'silent' }),
    verifyCustomer: async (request) => request.headers.authorization === 'Bearer fixture-owner'
      ? { customerId, subject: 'isolated-owner', email: null } : null,
  });
});

async function product(type: string, requirements: PurchaseRequirements = {}, externalId?: string) {
  sourceType = type;
  sourceId = externalId || `source_${randomUUID().replaceAll('-', '')}`;
  offerId = String((await db.pool.query(`INSERT INTO supplier_offers(supplier_id,external_product_id,enabled,
    product_type,title,price_amount,price_currency,stock_count,stock_status,last_synced_at,metadata)
    VALUES('canboso',$1,true,$2,'Test',1000,'VND',100,'IN_STOCK',now(),$3) RETURNING id`,
  [sourceId, type, JSON.stringify({ purchaseRequirements: requirements })])).rows[0]!.id);
  productId = String((await db.pool.query("INSERT INTO store_products(supplier_offer_id,display_name) VALUES($1,'Test') RETURNING id", [offerId])).rows[0]!.id);
  await new CatalogRepository(db.pool, { minMarginBps: 1000, maxAgeSeconds: 60, lowBalanceVnd: 1 }).update(productId,
    { version: 1, title: 'Approved isolated product', salePriceVnd: 2000, isPublished: true }, 'test:owner');
}
const post = (url: string, payload: unknown) => app.inject({ method: 'POST', url, headers: { authorization: 'Bearer fixture-owner' }, payload: payload as Record<string, unknown> });
async function checkout(inputs?: PurchaseInputs, quantity = 1, key = 'p04-1-checkout-key') {
  const quote = await post('/checkout/quote', { items: [{ productId, quantity, ...(inputs ? { purchaseInputs: inputs } : {}) }] });
  assert.equal(quote.statusCode, 200);
  const result = await post('/checkout', { productId, quantity, idempotencyKey: key, quoteToken: quote.json().data.quoteToken,
    ...(inputs ? { purchaseInputs: inputs } : {}) });
  return result;
}
async function paid() {
  const request = requests[0]!;
  const data = { orderCode: request.orderCode, amount: request.amount, paymentLinkId: `link-${request.orderCode}`,
    reference: `receipt-${request.orderCode}`, currency: 'VND', description: request.description,
    accountNumber: 'ISOLATED', transactionDateTime: '2026-11-16 00:00:00', code: '00', desc: 'isolated' };
  const body = { code: '00', desc: 'isolated', success: true, data,
    signature: await sdk.crypto.createSignatureFromObj(data, sdk.checksumKey) };
  const bad = await post('/webhooks/payos', { ...body, signature: 'invalid-signature' });
  assert.equal(bad.statusCode, 400);
  for (let n = 0; n < 3; n++) assert.equal((await post('/webhooks/payos', body)).statusCode, 200);
  assert.equal((await db.pool.query("SELECT count(*)::int n FROM worker_jobs WHERE kind='PURCHASE'")).rows[0]!.n, 1);
}

test('slot input traverses strict Fastify, encrypted immutable order, signed PAID, one Worker and exact adapter fields', async () => {
  await product('slot', { customerEmail: true, quantityFixed: 1 });
  const inputs = { customerEmail: 'activation@example.invalid' };
  const settled = await Promise.allSettled(Array.from({ length: 8 }, () => checkout(inputs)));
  const responses = settled.map((result) => {
    if (result.status === 'rejected') throw result.reason;
    return result.value;
  });
  assert.ok(responses.every((response) => response.statusCode === 200));
  assert.equal(requests.length, 1);
  assert.equal(new Set(responses.map((r) => r.json().data.token)).size, 1);
  assert.doesNotMatch(responses[0]!.body, /activation|purchaseInputs|ciphertext/);
  assert.equal(await worker.claimPurchase(), null, 'unpaid cannot purchase');
  const order = (await db.pool.query('SELECT * FROM orders')).rows[0]!;
  assert.doesNotMatch(JSON.stringify(order), /activation@example|customerEmail":"/);
  assert.deepEqual(JSON.parse(decryptUtf8(order.supplier_purchase_snapshot.inputs, encryption,
    `checkout-inputs:${order.id}:${order.owner_telegram_snapshot}`)), inputs);
  await assert.rejects(db.pool.query("UPDATE orders SET supplier_purchase_snapshot='{}' WHERE id=$1", [order.id]), /SUPPLIER_TERMS_IMMUTABLE/);
  await paid();
  const claims = await Promise.all([worker.claimPurchase(), worker.claimPurchase()]);
  const claim = claims.find(Boolean)!;
  assert.equal(claims.filter(Boolean).length, 1);
  assert.equal(claim.input.customerEmail, inputs.customerEmail);
  await worker.processPurchase(claim);
  assert.deepEqual(supplierPosts[0]!.body, { key: 'p04-1-fixture-key', product_id: sourceId, quantity: 1, customer_email: inputs.customerEmail });
  assert.ok(supplierPosts[0]!.key);
  for (;;) {
    const delivery = await worker.claimDelivery();
    if (!delivery) break;
    await worker.processDelivery(delivery);
  }
  assert.equal((await db.pool.query('SELECT fulfillment_state FROM orders')).rows[0]!.fulfillment_state, 'DELIVERED');
  await worker.recover();
  assert.equal(await worker.claimPurchase(), null);
  assert.equal(supplierPosts.length, 1);
});

test('upgrade N accounts stay encrypted and use snapshot even after source requirements change; conflicting input cannot reuse payment', async () => {
  await product('upgrade_account', { customerAccounts: true });
  const inputs = { customerAccounts: ['first@example.invalid', 'second@example.invalid'] };
  assert.equal((await checkout(inputs, 2)).statusCode, 200);
  assert.equal((await checkout({ customerAccounts: ['other@example.invalid', 'second@example.invalid'] }, 2)).statusCode, 409);
  assert.equal(requests.length, 1);
  await paid();
  await db.pool.query("UPDATE supplier_offers SET metadata='{}',product_type='unknown' WHERE id=$1", [offerId]);
  const claim = await worker.claimPurchase();
  assert.ok(claim);
  assert.deepEqual(claim.input.customerAccounts, inputs.customerAccounts);
  await worker.processPurchase(claim);
  assert.deepEqual(supplierPosts[0]!.body.customer_accounts, inputs.customerAccounts);
  assert.equal(supplierPosts[0]!.body.customer_email, undefined);
  assert.equal(supplierPosts.length, 1);
});

test('business monthly price remains unverified: valid inputs cannot issue QR or an orphan order', async () => {
  await product('slot', { customerEmail: true, slotMonths: true, allowedMonths: [1, 3], quantityFixed: 1 }, 'slot_chatgpt_business');
  const response = await post('/checkout/quote', { items: [{ productId, quantity: 1,
    purchaseInputs: { customerEmail: 'business@example.invalid', slotMonths: 3 } }] });
  assert.equal(response.statusCode, 422);
  assert.equal(response.json().error?.code ?? response.json().error, 'CANBOSO_VARIANT_PRICE_UNVERIFIED');
  assert.equal(requests.length, 0);
  assert.equal((await db.pool.query('SELECT count(*)::int n FROM orders')).rows[0]!.n, 0);
});

test('quote binds customer, exact inputs, expiry, price and source terms before creating any payment', async () => {
  await product('slot', { customerEmail: true });
  const inputs = { customerEmail: 'fixture@example.invalid' };
  const quote = (await post('/checkout/quote', { items: [{ productId, quantity: 1, purchaseInputs: inputs }] })).json().data;
  const payload = { productId, quantity: 1, purchaseInputs: inputs, quoteToken: quote.quoteToken, idempotencyKey: 'stale-quote-test-key' };
  assert.equal((await post('/checkout', { ...payload, purchaseInputs: { customerEmail: 'different@example.invalid' } })).statusCode, 400);
  quoteTime = new Date(Date.parse(quote.expiresAt) + 1);
  assert.equal((await post('/checkout', payload)).statusCode, 409);
  quoteTime = undefined;
  await db.pool.query('UPDATE supplier_offers SET metadata=$2 WHERE id=$1', [offerId, JSON.stringify({ purchaseRequirements: { customerEmail: true, quantityFixed: 1 } })]);
  assert.equal((await post('/checkout', payload)).statusCode, 400);
  await db.pool.query("UPDATE supplier_offers SET price_currency='USD' WHERE id=$1", [offerId]);
  assert.equal((await post('/checkout/quote', { items: [{ productId, quantity: 1, purchaseInputs: inputs }] })).statusCode, 422);
  assert.equal(requests.length, 0);
  assert.equal((await db.pool.query('SELECT count(*)::int n FROM orders')).rows[0]!.n, 0);
});

test('database failure rolls back order, envelope and stock hold before issuing QR', async () => {
  await product('slot', { customerEmail: true });
  await db.pool.query(`CREATE FUNCTION isolated_reject_payment() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'ISOLATED_PAYMENT_REJECTED'; END $$;
    CREATE TRIGGER isolated_payment_failure BEFORE INSERT ON payments FOR EACH ROW EXECUTE FUNCTION isolated_reject_payment()`);
  try {
    assert.equal((await checkout({ customerEmail: 'fixture@example.invalid' })).statusCode, 503);
    for (const table of ['orders', 'payments', 'payment_intents', 'checkout_stock_reservations', 'worker_jobs'])
      assert.equal((await db.pool.query(`SELECT count(*)::int n FROM ${table}`)).rows[0]!.n, 0);
    assert.equal(requests.length, 0);
    assert.equal(supplierPosts.length, 0);
  } finally {
    await db.pool.query('DROP TRIGGER isolated_payment_failure ON payments; DROP FUNCTION isolated_reject_payment()');
  }
});

test('unknown fields, oversized input, missing/invalid input, unsupported type, stock and wrong quote fail before payment', async () => {
  await product('slot', { customerEmail: true });
  for (const inputs of [undefined, { customerEmail: 'bad' }, { customer_email: 'x@example.invalid' },
    { customerEmail: 'x@example.invalid', supplierId: 'sumistore' }, { customerEmail: 'a'.repeat(321) }]) {
    const response = await post('/checkout/quote', { items: [{ productId, quantity: 1, ...(inputs ? { purchaseInputs: inputs } : {}) }] });
    assert.ok([400, 422].includes(response.statusCode));
  }
  const validInputs = { customerEmail: 'valid@example.invalid' };
  const quote = await post('/checkout/quote', { items: [{ productId, quantity: 1, purchaseInputs: validInputs }] });
  const response = await post('/checkout', { productId, quantity: 1, idempotencyKey: 'tampered-quote-key',
    purchaseInputs: validInputs, quoteToken: `${quote.json().data.quoteToken}x` });
  assert.equal(response.statusCode, 400);
  await db.pool.query("UPDATE supplier_offers SET product_type='future' WHERE id=$1", [offerId]);
  assert.equal((await post('/checkout/quote', { items: [{ productId, quantity: 1, purchaseInputs: validInputs }] })).statusCode, 422);
  await db.pool.query("UPDATE supplier_offers SET stock_count=0,stock_status='OUT_OF_STOCK' WHERE id=$1", [offerId]);
  assert.equal((await post('/checkout/quote', { items: [{ productId, quantity: 1, purchaseInputs: validInputs }] })).statusCode, 422);
  assert.equal(requests.length, 0);
  assert.equal(supplierPosts.length, 0);
});

test('pending/manual/missing credentials and uncertain responses never create ZIP or retry POST', async () => {
  for (const outcome of ['paid', 'missing', 'timeout', '409', '503', 'malformed'] as const) {
    await product('account');
    scenario = outcome;
    const response = await checkout(undefined, 1, `outcome-${outcome}-key`);
    assert.equal(response.statusCode, 200);
    // Select this order's signed request while preserving the prior ambiguous orders.
    const current = requests.shift()!;
    requests.unshift(current);
    await paid();
    const claim = await worker.claimPurchase();
    assert.ok(claim);
    const beforePosts = supplierPosts.length;
    await worker.processPurchase(claim);
    await worker.recover();
    assert.equal(await worker.claimPurchase(), null);
    const row = (await db.pool.query('SELECT purchase_state,fulfillment_state FROM orders WHERE id=$1', [claim.orderId])).rows[0]!;
    assert.deepEqual(row, { purchase_state: 'RECONCILING', fulfillment_state: 'NOT_READY' });
    assert.equal((await db.pool.query('SELECT id FROM fulfillments WHERE order_id=$1', [claim.orderId])).rowCount, 0);
    assert.equal(supplierPosts.length, beforePosts + 1);
    // Keep each scenario in its own DB schema lifecycle, with fresh order/product.
    requests.length = 0;
    await db.pool.query("DELETE FROM worker_jobs WHERE kind='PURCHASE'");
  }
});

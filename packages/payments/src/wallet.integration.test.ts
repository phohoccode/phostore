import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test, { after, before } from 'node:test';
import { isolatedTestDatabase } from '@sumistore/database';
import { CatalogRepository } from '@sumistore/catalog';
import { LiveQrPayosAdapter, liveSdk, type PayosFact, type QrPayosPort } from '@sumistore/payos';
import { PaymentEngine, type PaymentOptions } from './index.js';
import { debitWalletForOrder } from './wallet.js';

let db: Awaited<ReturnType<typeof isolatedTestDatabase>>;

const walletOptions = (): PaymentOptions => ({
  enabled: true,
  mode: 'TEST',
  testMode: true,
  botTestMode: true,
  testUserIds: ['101'],
  liveEnabled: false,
  channel: 'WEBSITE',
  walletTopupEnabled: true,
  walletCheckoutEnabled: true,
  customer: { callbackSecret: 'wallet-integration-secret-at-least-32', maxAgeSeconds: 60 },
});

before(async () => { db = await isolatedTestDatabase(); });
after(async () => { await db?.close(); });

test('top-up replay credits once and keeps QR ownership bound to the customer', async () => {
  const customerId = randomUUID();
  await db.pool.query('INSERT INTO customers(id,telegram_user_id) VALUES($1,$2)', [customerId, `wallet-${customerId}`]);
  let request: { orderCode: number; amount: number; description: string } | undefined;
  let creates = 0;
  const sdk = liveSdk({
    clientId: 'isolated-wallet-client',
    apiKey: 'isolated-wallet-api',
    checksumKey: 'isolated-wallet-checksum',
    baseURL: 'https://payment.example',
    fetchImpl: async () => { throw new Error('NETWORK_FORBIDDEN'); },
  });
  const verifier = new LiveQrPayosAdapter(sdk, { timeoutMs: 1000, maxRetries: 0 });
  const reconciliation: { fact?: PayosFact } = {};
  const provider: QrPayosPort = {
    mode: 'LIVE',
    merchantFingerprint: verifier.merchantFingerprint,
    async create(input) {
      creates += 1;
      request = input;
      return { ...input, paymentLinkId: `wallet-${input.orderCode}`, qrCode: 'isolated-qr', checkoutUrl: 'https://payment.example/checkout' };
    },
    async get() { return reconciliation.fact!; },
    async cancel() { throw new Error('unused'); },
    verify: (body) => verifier.verify(body),
  };
  const options: PaymentOptions = { ...walletOptions(), mode: 'LIVE', testMode: false,
    returnUrl: 'https://shop.example/return', cancelUrl: 'https://shop.example/cancel' };
  const engine = new PaymentEngine(db.pool, provider, options);
  const topups = await Promise.all(Array.from({ length: 5 }, () => engine.createWalletTopup(customerId, 25_000, 'wallet-integration-1')));
  const topup = topups[0]!;
  assert.equal(creates, 1);
  assert.equal(topup.status, 'PENDING');
  assert.ok(request);
  const data = {
    orderCode: request.orderCode,
    amount: 25_000,
    currency: 'VND',
    reference: 'wallet-integration-reference',
    paymentLinkId: `wallet-${request.orderCode}`,
    description: request.description,
    accountNumber: 'ISOLATED',
    transactionDateTime: '2026-11-22 10:00:00',
    code: '00',
    desc: 'isolated',
  };
  const payload = { data, code: '00', desc: 'isolated', success: true,
    signature: await sdk.crypto.createSignatureFromObj(data, sdk.checksumKey) };
  await assert.rejects(engine.webhook({ ...payload, signature: '0'.repeat(64) }), { code: 'INVALID_WEBHOOK_SIGNATURE' });
  assert.equal((await engine.walletBalance(customerId)).availableBalanceVnd, 0);
  reconciliation.fact = { ...await verifier.verify(payload), eventKey: 'reconciliation-wallet-integration',
    linkAmount: 25_000, signedMerchantFingerprint: verifier.merchantFingerprint };
  await db.pool.query('UPDATE wallet_topups SET reconcile_after=now() WHERE id=$1', [topup.id]);
  const restarted = new PaymentEngine(db.pool, provider, { ...options, walletTopupEnabled: false });
  await Promise.all([
    restarted.reconcileWalletTopups(),
    ...Array.from({ length: 100 }, () => engine.webhook(payload)),
  ]);
  await assert.rejects(restarted.createWalletTopup(customerId, 25000, 'disabled-topup'), { code: 'WALLET_DISABLED' });
  assert.equal((await engine.walletBalance(customerId)).availableBalanceVnd, 25_000);
  assert.equal((await db.pool.query("SELECT count(*)::int AS n FROM wallet_ledger_entries WHERE customer_id=$1 AND operation_type='TOPUP_CREDIT'", [customerId])).rows[0].n, 1);
  assert.equal((await engine.walletTopupStatus(customerId, topup.id)).status, 'PAID_CREDITED');
  const otherCustomerId = randomUUID();
  await db.pool.query('INSERT INTO customers(id,telegram_user_id) VALUES($1,$2)', [otherCustomerId, `other-${otherCustomerId}`]);
  await assert.rejects(
    engine.walletTopupStatus(otherCustomerId, topup.id),
    (error: unknown) => error instanceof Error && 'code' in error && (error as { code: string }).code === 'TOPUP_NOT_FOUND',
  );
});

test('concurrent wallet debits serialize without overspending', async () => {
  const customerId = randomUUID();
  await db.pool.query('INSERT INTO customers(id,telegram_user_id) VALUES($1,$2)', [customerId, `debit-${customerId}`]);
  await db.pool.query('INSERT INTO customer_wallets(customer_id,available_balance_vnd) VALUES($1,25000)', [customerId]);
  const debit = async (orderId: string, amount: number) => {
    const client = await db.pool.connect();
    try {
      await client.query('BEGIN');
      await debitWalletForOrder(client, customerId, orderId, amount);
      await client.query('COMMIT');
      return true;
    } catch {
      await client.query('ROLLBACK');
      return false;
    } finally { client.release(); }
  };
  const results = await Promise.all([debit(randomUUID(), 20_000), debit(randomUUID(), 20_000)]);
  assert.equal(results.filter(Boolean).length, 1);
  const retryOrder = randomUUID();
  assert.equal(await debit(retryOrder, 1_000), true);
  assert.equal(await debit(retryOrder, 1_000), true);
  assert.equal(Number((await db.pool.query('SELECT available_balance_vnd FROM customer_wallets WHERE customer_id=$1', [customerId])).rows[0].available_balance_vnd), 4_000);
});

test('WALLET checkout rolls back a failed outbox write and refunds a definitive purchase failure once', async () => {
  const category = (await db.pool.query("INSERT INTO categories(supplier_category_id,name) VALUES($1,'Wallet Checkout') RETURNING id", [randomUUID()])).rows[0].id;
  const supplierProduct = (await db.pool.query("INSERT INTO supplier_products(supplier_product_id,category_id,name,description,cost_price_vnd,stock_qty,stock_status,supplier_active) VALUES($1,$2,'Wallet product','Wallet product',10000,5,'IN_STOCK',true) RETURNING id", [randomUUID(), category])).rows[0].id;
  const shop = (await db.pool.query("INSERT INTO store_products(supplier_product_id,display_name) VALUES($1,'Wallet product') RETURNING id", [supplierProduct])).rows[0].id;
  await new CatalogRepository(db.pool, { minMarginBps: 1000, maxAgeSeconds: 3600, lowBalanceVnd: 1 }).update(shop, { version: 1, title: 'Wallet product', description: 'Wallet product', salePriceVnd: 25000, isPublished: true }, 'wallet-test');
  const customerId = randomUUID();
  await db.pool.query('INSERT INTO customers(id,telegram_user_id) VALUES($1,$2)', [customerId, `checkout-${customerId}`]);
  await db.pool.query('INSERT INTO customer_wallets(customer_id,available_balance_vnd) VALUES($1,50000)', [customerId]);
  const provider: QrPayosPort = {
    mode: 'LIVE',
    merchantFingerprint: 'b'.repeat(64),
    async create() { throw new Error('WALLET checkout must not create QR'); },
    async get() { throw new Error('unused'); },
    async cancel() { throw new Error('unused'); },
    async verify() { throw new Error('unused'); },
  };
  const engine = new PaymentEngine(db.pool, provider, {
    ...walletOptions(), mode: 'LIVE', testMode: false, liveEnabled: false,
    returnUrl: 'https://example.com/payment-return', cancelUrl: 'https://example.com/payment-cancel',
  });
  const checkout = () => engine.websiteCheckout(customerId, shop, 'wallet-checkout-1', 1, undefined, undefined, undefined, 'WALLET');
  await db.pool.query("ALTER TABLE worker_jobs ADD CONSTRAINT test_fail_wallet_outbox CHECK (payload->>'source' IS DISTINCT FROM 'wallet') NOT VALID");
  try {
    await assert.rejects(checkout, { constraint: 'test_fail_wallet_outbox' });
    assert.equal((await engine.walletBalance(customerId)).availableBalanceVnd, 50_000);
    assert.equal((await engine.walletTransactions(customerId)).items.length, 0);
    assert.equal((await engine.walletPayments(customerId)).items.length, 0);
  } finally {
    await db.pool.query('ALTER TABLE worker_jobs DROP CONSTRAINT test_fail_wallet_outbox');
  }
  const [first, retry] = await Promise.all([checkout(), checkout()]);
  assert.equal(first.status, 'PAID');
  assert.equal(first.paymentMethod, 'WALLET');
  assert.equal(retry.publicCode, first.publicCode);
  assert.equal(Number((await db.pool.query('SELECT available_balance_vnd FROM customer_wallets WHERE customer_id=$1', [customerId])).rows[0].available_balance_vnd), 25000);
  assert.equal((await db.pool.query("SELECT count(*)::int AS n FROM wallet_ledger_entries WHERE customer_id=$1 AND operation_type='WALLET_PAYMENT'", [customerId])).rows[0].n, 1);
  assert.equal((await db.pool.query("SELECT count(*)::int AS n FROM orders WHERE customer_id=$1 AND payment_provider='WALLET'", [customerId])).rows[0].n, 1);
  const order = (await db.pool.query('SELECT id,supplier_product_snapshot FROM orders WHERE customer_id=$1', [customerId])).rows[0];
  const refund = () => engine.refundWalletOrder(order.id, 'test-owner', 'Supplier confirmed no purchase');
  await db.pool.query("UPDATE orders SET purchase_state='QUEUED' WHERE id=$1", [order.id]);
  await db.pool.query("UPDATE orders SET purchase_state='PURCHASING' WHERE id=$1", [order.id]);
  await db.pool.query("UPDATE orders SET purchase_state='RECONCILING' WHERE id=$1", [order.id]);
  await db.pool.query(
    "INSERT INTO supplier_purchases(order_id,supplier_product_id,partner_ref,state,quantity) VALUES($1,$2,$3,'RECONCILING',1)",
    [order.id, order.supplier_product_snapshot, `test-${order.id}`],
  );
  await assert.rejects(refund, { code: 'REFUND_NOT_ELIGIBLE' });
  await db.pool.query("UPDATE supplier_purchases SET state='FAILED' WHERE order_id=$1", [order.id]);
  await db.pool.query("UPDATE orders SET purchase_state='PURCHASE_FAILED' WHERE id=$1", [order.id]);
  const refunds = await Promise.all(Array.from({ length: 5 }, refund));
  assert.equal(new Set(refunds.map((result) => result.id)).size, 1);
  assert.equal((await engine.walletBalance(customerId)).availableBalanceVnd, 50_000);
  const page = await engine.walletTransactions(customerId, 1);
  assert.equal(page.items[0]?.operationType, 'WALLET_REFUND');
  assert.ok(page.nextCursor);
  const next = await engine.walletTransactions(customerId, 1, page.nextCursor);
  assert.equal(next.items[0]?.operationType, 'WALLET_PAYMENT');
  assert.equal(next.nextCursor, null);
  await assert.rejects(engine.walletTransactions(customerId, 1, 'not-a-cursor'), { code: 'INVALID_WALLET_CURSOR' });
});

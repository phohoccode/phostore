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
  ownsWalletPayments: true,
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
  let createTimesOut = false;
  let beforeCreateResponse: ((input: NonNullable<typeof request>) => Promise<void>) | undefined;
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
      if (createTimesOut) throw new Error('ISOLATED_PROVIDER_TIMEOUT_AFTER_CREATE');
      await beforeCreateResponse?.(input);
      return { ...input, paymentLinkId: `wallet-${input.orderCode}`, qrCode: 'isolated-qr', checkoutUrl: 'https://payment.example/checkout' };
    },
    async get() { return reconciliation.fact!; },
    async cancel() { throw new Error('unused'); },
    verify: (body) => verifier.verify(body),
  };
  const options: PaymentOptions = { ...walletOptions(), mode: 'LIVE', testMode: false,
    returnUrl: 'https://shop.example/return', cancelUrl: 'https://shop.example/cancel' };
  const engine = new PaymentEngine(db.pool, provider, options);
  let admissions = 0;
  const admit = async () => {
    if (++admissions > 1) throw new Error('ADMISSION_LIMITED');
  };
  const topups = await Promise.all(Array.from({ length: 5 }, () => engine.createWalletTopup(customerId, 25_000, 'wallet-integration-1', admit)));
  const topup = topups[0]!;
  assert.equal(creates, 1);
  assert.equal(topup.status, 'PENDING');
  assert.equal(admissions, 1);
  assert.equal((await engine.walletTopupStatus(customerId, topup.id)).id, topup.id);
  await assert.rejects(engine.createWalletTopup(customerId, 25_000, 'wallet-limited-new', admit), /ADMISSION_LIMITED/);
  assert.equal(creates, 1);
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
  const v1Topup = await engine.createWalletTopup(customerId, 10_000, 'v2-owner-fence');
  assert.ok(request);
  const v2Event = {
    ...data,
    orderCode: v1Topup.payosOrderCode,
    amount: 10_000,
    reference: 'v2-owner-fence-reference',
    paymentLinkId: 'wallet-' + v1Topup.payosOrderCode,
    description: request.description,
  };
  const v2Webhook = new PaymentEngine(db.pool, provider, { ...options, ownsWalletPayments: false });
  await assert.rejects(
    v2Webhook.webhook({
      ...payload,
      data: v2Event,
      signature: await sdk.crypto.createSignatureFromObj(v2Event, sdk.checksumKey),
    }),
    { code: 'WALLET_EVENT_OWNER_REQUIRED' },
  );
  assert.equal((await engine.walletTopupStatus(customerId, v1Topup.id)).status, 'PENDING');
  const drain = engine.drain.bind(engine);
  engine.drain = async () => {
    assert.equal(await v2Webhook.drain(), 0);
    return drain();
  };
  await engine.webhook({
    ...payload,
    data: v2Event,
    signature: await sdk.crypto.createSignatureFromObj(v2Event, sdk.checksumKey),
  });
  engine.drain = drain;
  assert.equal((await engine.walletTopupStatus(customerId, v1Topup.id)).status, 'PAID_CREDITED');
  const otherCustomerId = randomUUID();
  await db.pool.query('INSERT INTO customers(id,telegram_user_id) VALUES($1,$2)', [otherCustomerId, `other-${otherCustomerId}`]);
  await assert.rejects(
    engine.walletTopupStatus(otherCustomerId, topup.id),
    (error: unknown) => error instanceof Error && 'code' in error && (error as { code: string }).code === 'TOPUP_NOT_FOUND',
  );
  await assert.rejects(engine.createWalletTopup(otherCustomerId, 9_999, 'invalid-minimum'), { code: 'INVALID_TOPUP_AMOUNT' });
  await assert.rejects(engine.createWalletTopup(otherCustomerId, 10_000_001, 'invalid-maximum'), { code: 'INVALID_TOPUP_AMOUNT' });
  for (const [index, variant] of [
    [0, { amount: 24_999 }],
    [1, { orderCode: 1 }],
    [2, { description: 'UNRELATED BANK TEXT' }],
  ] as const) {
    const candidate = await engine.createWalletTopup(otherCustomerId, 25_000, `negative-topup-${index}`);
    assert.ok(request);
    const wrongData = {
      ...data,
      orderCode: candidate.payosOrderCode,
      paymentLinkId: `wallet-${candidate.payosOrderCode}`,
      description: request.description,
      reference: `wrong-${index}`,
      ...variant,
    };
    await engine.webhook({
      ...payload,
      data: wrongData,
      signature: await sdk.crypto.createSignatureFromObj(wrongData, sdk.checksumKey),
    });
    assert.equal((await engine.walletTopupStatus(otherCustomerId, candidate.id)).status,
      index === 1 ? 'PENDING' : 'RECONCILIATION_REQUIRED');
  }
  const merchantTopup = await engine.createWalletTopup(otherCustomerId, 25_000, 'wrong-merchant');
  const otherMerchant = new PaymentEngine(db.pool, { ...provider, merchantFingerprint: 'a'.repeat(64) }, options);
  const merchantData = {
    ...data,
    orderCode: merchantTopup.payosOrderCode,
    paymentLinkId: `wallet-${merchantTopup.payosOrderCode}`,
    description: request!.description,
    reference: 'wrong-merchant-reference',
  };
  await otherMerchant.webhook({
    ...payload,
    data: merchantData,
    signature: await sdk.crypto.createSignatureFromObj(merchantData, sdk.checksumKey),
  });
  assert.equal((await engine.walletTopupStatus(otherCustomerId, merchantTopup.id)).status, 'RECONCILIATION_REQUIRED');
  assert.equal((await engine.walletBalance(otherCustomerId)).availableBalanceVnd, 0);
  assert.equal((await engine.walletTransactions(otherCustomerId)).items.length, 0);
  await engine.createWalletTopup(otherCustomerId, 10_000, 'fifth-topup');
  await assert.rejects(engine.createWalletTopup(otherCustomerId, 10_000, 'sixth-topup'), { code: 'WALLET_TOPUP_RATE_LIMITED' });

  createTimesOut = true;
  const ambiguous = await engine.createWalletTopup(customerId, 20_000, 'unknown-create-outcome');
  assert.equal(ambiguous.status, 'RECONCILIATION_REQUIRED');
  const countAfterTimeout = creates;
  const recoveringEngine = new PaymentEngine(db.pool, provider, options);
  assert.equal((await recoveringEngine.createWalletTopup(customerId, 20_000, 'unknown-create-outcome')).id, ambiguous.id);
  assert.equal(creates, countAfterTimeout);
  assert.ok(request);
  const recoveredData = {
    ...data,
    orderCode: ambiguous.payosOrderCode,
    amount: 20_000,
    reference: 'recovered-transaction',
    paymentLinkId: `wallet-${ambiguous.payosOrderCode}`,
    description: request.description,
  };
  const recoveredFact = await verifier.verify({
    ...payload,
    data: recoveredData,
    signature: await sdk.crypto.createSignatureFromObj(recoveredData, sdk.checksumKey),
  });
  reconciliation.fact = { ...recoveredFact, linkAmount: 20_000, signedMerchantFingerprint: verifier.merchantFingerprint };
  await db.pool.query('UPDATE wallet_topups SET reconcile_after=now() WHERE id=$1', [ambiguous.id]);
  await recoveringEngine.reconcileWalletTopups();
  assert.equal((await recoveringEngine.walletTopupStatus(customerId, ambiguous.id)).status, 'PAID_CREDITED');
  assert.equal((await recoveringEngine.walletBalance(customerId)).availableBalanceVnd, 55_000);

  const deliverReceipt = async (
    input: NonNullable<typeof request>,
    reference: string,
  ) => {
    const receipt = {
      ...data,
      orderCode: input.orderCode,
      amount: input.amount,
      description: input.description,
      reference,
      paymentLinkId: 'wallet-' + input.orderCode,
    };
    await engine.webhook({
      ...payload,
      data: receipt,
      signature: await sdk.crypto.createSignatureFromObj(receipt, sdk.checksumKey),
    });
  };
  createTimesOut = false;
  beforeCreateResponse = (input) => deliverReceipt(input, 'receipt-before-create-response');
  const early = await engine.createWalletTopup(customerId, 10_000, 'early-wallet-receipt');
  assert.equal(early.status, 'PAID_CREDITED');
  assert.equal(early.qrPayload, undefined);
  beforeCreateResponse = undefined;
  const late = await engine.createWalletTopup(customerId, 10_000, 'late-wallet-receipt');
  await db.pool.query("UPDATE wallet_topups SET expires_at=now()-interval '1 second' WHERE id=$1", [late.id]);
  await deliverReceipt(request!, 'receipt-after-expiry');
  assert.equal((await engine.walletTopupStatus(customerId, late.id)).status, 'RECONCILIATION_REQUIRED');
  assert.equal((await engine.walletBalance(customerId)).availableBalanceVnd, 65_000);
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
  const catalog = new CatalogRepository(db.pool, { minMarginBps: 1000, maxAgeSeconds: 3600, lowBalanceVnd: 1 });
  async function createProduct(title: string) {
    const supplierProduct = (await db.pool.query(
      `INSERT INTO supplier_products(supplier_product_id,category_id,name,description,cost_price_vnd,stock_qty,stock_status,supplier_active)
       VALUES($1,$2,$3,$3,10000,5,'IN_STOCK',true) RETURNING id`,
      [randomUUID(), category, title],
    )).rows[0].id;
    const product = (await db.pool.query(
      'INSERT INTO store_products(supplier_product_id,display_name) VALUES($1,$2) RETURNING id',
      [supplierProduct, title],
    )).rows[0].id;
    await catalog.update(product, {
      version: 1, title, description: title, salePriceVnd: 25_000, isPublished: true,
    }, 'wallet-test');
    return product;
  }
  const shop = await createProduct('Wallet product');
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
  const walletLogs: Record<string, unknown>[] = [];
  const capture = (fields: Record<string, unknown>) => {
    if (String(fields.event).startsWith('wallet_')) walletLogs.push(fields);
  };
  const options: PaymentOptions = {
    ...walletOptions(), mode: 'LIVE', testMode: false, liveEnabled: false,
    returnUrl: 'https://example.com/payment-return', cancelUrl: 'https://example.com/payment-cancel',
    logger: { info: capture, warn: capture, error() {} },
  };
  const engine = new PaymentEngine(db.pool, provider, options);
  const checkout = (instance = engine) => instance.websiteCheckout(customerId, shop, 'wallet-checkout-1', 1, undefined, undefined, undefined, 'WALLET');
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
  const afterRestart = await checkout(new PaymentEngine(db.pool, provider, options));
  assert.equal(afterRestart.publicCode, first.publicCode);
  assert.deepEqual(walletLogs, [{ event: 'wallet_payment_success' }]);
  assert.equal(Number((await db.pool.query('SELECT available_balance_vnd FROM customer_wallets WHERE customer_id=$1', [customerId])).rows[0].available_balance_vnd), 25000);
  assert.equal((await db.pool.query("SELECT count(*)::int AS n FROM wallet_ledger_entries WHERE customer_id=$1 AND operation_type='WALLET_PAYMENT'", [customerId])).rows[0].n, 1);
  assert.equal((await db.pool.query("SELECT count(*)::int AS n FROM orders WHERE customer_id=$1 AND payment_provider='WALLET'", [customerId])).rows[0].n, 1);
  const order = (await db.pool.query('SELECT id,public_code,supplier_product_snapshot FROM orders WHERE customer_id=$1', [customerId])).rows[0];
  const refund = () => engine.refundWalletOrder(order.id, 'test-owner', 'Supplier confirmed no purchase');
  await assert.rejects(engine.refundWalletOrder(randomUUID(), 'test-owner', 'Missing order'), { code: 'ORDER_NOT_FOUND' });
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
  const refunds = await Promise.all([
    engine.refundWalletOrder(String(order.public_code).toLowerCase(), 'test-owner', 'Supplier confirmed no purchase'),
    ...Array.from({ length: 4 }, refund),
  ]);
  assert.equal(new Set(refunds.map((result) => result.id)).size, 1);
  assert.equal((await db.pool.query(
    "SELECT count(*)::int AS n FROM audit_logs WHERE action='WALLET_REFUND' AND aggregate_id=$1",
    [order.id],
  )).rows[0].n, 1);
  assert.equal((await engine.walletBalance(customerId)).availableBalanceVnd, 50_000);
  const page = await engine.walletTransactions(customerId, 1);
  assert.equal(page.items[0]?.operationType, 'WALLET_REFUND');
  assert.ok(page.nextCursor);
  const next = await engine.walletTransactions(customerId, 1, page.nextCursor);
  assert.equal(next.items[0]?.operationType, 'WALLET_PAYMENT');
  assert.equal(next.nextCursor, null);
  const legacyCursor = await engine.walletTransactions(customerId, 1, page.items[0]!.createdAt);
  assert.equal(legacyCursor.items[0]?.operationType, 'WALLET_PAYMENT');
  const reconciliation = await engine.walletReconciliation();
  assert.equal(reconciliation.refundMismatchCount, 0);
  assert.equal(reconciliation.topupMismatchCount, 0);
  await assert.rejects(engine.walletTransactions(customerId, 1, 'not-a-cursor'), { code: 'INVALID_WALLET_CURSOR' });

  const limited = randomUUID();
  const anotherProduct = await createProduct('Another wallet product');
  await db.pool.query('INSERT INTO customers(id,telegram_user_id) VALUES($1,$2)', [limited, limited]);
  await db.pool.query('INSERT INTO customer_wallets(customer_id,available_balance_vnd) VALUES($1,45000)', [limited]);
  const outcomes = await Promise.allSettled([
    engine.websiteCheckout(limited, shop, 'wallet-next-order-one', 1, undefined, undefined, undefined, 'WALLET'),
    engine.websiteCheckout(limited, anotherProduct, 'wallet-next-order-two', 1, undefined, undefined, undefined, 'WALLET'),
  ]);
  const failed = outcomes.filter((result) => result.status === 'rejected');
  assert.equal(failed.length, 1);
  assert.equal(failed[0]?.reason.code, 'INSUFFICIENT_BALANCE');
  assert.equal((await engine.walletBalance(limited)).availableBalanceVnd, 20_000);
  assert.equal((await engine.walletPayments(limited)).items.length, 1);
  assert.equal((await engine.walletTransactions(limited)).items.length, 1);
  const unfunded = randomUUID();
  await db.pool.query('INSERT INTO customers(id,telegram_user_id) VALUES($1,$2)', [unfunded, unfunded]);
  await assert.rejects(
    engine.websiteCheckout(unfunded, shop, 'unfunded-wallet', 1, undefined, undefined, undefined, 'WALLET'),
    { code: 'INSUFFICIENT_BALANCE' },
  );
  assert.deepEqual((await engine.walletPayments(unfunded)).items, []);
  assert.deepEqual((await engine.walletTransactions(unfunded)).items, []);
  assert.deepEqual(walletLogs.slice(-2), [
    { event: 'wallet_insufficient_balance' },
    { event: 'wallet_insufficient_balance' },
  ]);
  assert.equal((await db.pool.query(
    `SELECT count(*)::int AS n FROM worker_jobs j
     JOIN orders o ON o.id=j.aggregate_id WHERE o.customer_id=ANY($1::uuid[]) AND j.kind='PURCHASE'`,
    [[limited, unfunded]],
  )).rows[0].n, 1);
});

/** TEST fixtures only: never imported by API/bot runtime. All writes require an isolated local schema. */
import { randomUUID, randomBytes } from 'node:crypto';
import type { Pool } from 'pg';
import { CatalogRepository } from '@sumistore/catalog';
import { CustomerRepository } from '@sumistore/customer';
import { PaymentEngine } from '@sumistore/payments';
import {
  SyntheticQrProvider,
  SdkQrTestAdapter,
  testSdk,
  LiveQrPayosAdapter,
  liveSdk,
  type CreateQrRequest,
} from '@sumistore/payos';
import type { TestFulfillmentOptions } from './index.js';
import { assertIsolatedTestPool } from './boundary.js';
export function syntheticOptions(): TestFulfillmentOptions {
  return {
    enabled: true,
    mode: 'TEST',
    fixtureTag: 'P05_SYNTHETIC_V1',
    testOwnerIds: ['101', '202'],
    currentKeyVersion: 'test_v1',
    keyring: { test_v1: randomBytes(32).toString('base64') },
    customer: {
      callbackSecret: 'p05-test-only-callback-secret-32-characters',
      maxAgeSeconds: 3600,
      minMarginBps: 1000,
    },
  };
}

/** Real LIVE-mode payment contract, isolated DB and intercepted SDK HTTP only. */
export async function isolatedLivePaidFixture(
  pool: Pool,
  quantity: number,
  paid = true,
  metadata: { description?: string; usageInstructions?: string; warrantyPolicy?: string } = {},
  salesChannel: 'TELEGRAM_QR' | 'WEBSITE' = 'TELEGRAM_QR',
  paymentMethod: 'PAYOS_QR' | 'WALLET' = 'PAYOS_QR',
) {
  if (process.env.NODE_ENV !== 'test') throw new Error('ISOLATED_TEST_REQUIRED');
  await assertIsolatedTestPool(pool);
  const id = randomUUID().replaceAll('-', '');
  const category = (
    await pool.query(
      "INSERT INTO categories(supplier_category_id,name) VALUES($1,'Fixture') RETURNING id",
      [id],
    )
  ).rows[0]!.id;
  const source = (
    await pool.query(
      "INSERT INTO supplier_products(supplier_product_id,category_id,name,cost_price_vnd,stock_qty,stock_status,supplier_active) VALUES($1,$2,'Private',10000,100,'IN_STOCK',true) RETURNING id",
      [`sku_${id}`, category],
    )
  ).rows[0]!.id;
  const shop = (
    await pool.query(
      "INSERT INTO store_products(supplier_product_id,display_name) VALUES($1,'Approved') RETURNING id",
      [source],
    )
  ).rows[0]!.id;
  await new CatalogRepository(pool, {
    minMarginBps: 1000,
    maxAgeSeconds: 3600,
    lowBalanceVnd: 1,
  }).update(
    shop,
    {
      version: 1,
      title: `Approved ${id}`,
      description: 'Isolated contract fixture',
      ...metadata,
      salePriceVnd: 25000,
      isPublished: true,
    },
    'test:owner',
  );
  const customer = {
    callbackSecret: 'p08-isolated-callback-secret-32-characters',
    maxAgeSeconds: 3600,
    minMarginBps: 1000,
    quantityMax: 100,
    pageSize: 20,
  };
  const repository = new CustomerRepository(pool, customer);
  let product;
  for (let page = 1; page <= 100; page++) {
    const products = await repository.products(null, page);
    product = products.items.find((p) => p.title === `Approved ${id}`);
    if (product || !products.hasNext) break;
  }
  if (!product) throw new Error('ISOLATED_FIXTURE_PRODUCT_NOT_VISIBLE');
  let request: CreateQrRequest;
  const sdk = liveSdk({
    clientId: 'isolated-client',
    apiKey: 'isolated-api',
    checksumKey: 'isolated-checksum',
    baseURL: 'https://payment.example',
    fetchImpl: async (_url, init) => {
      request = JSON.parse(String(init?.body)) as CreateQrRequest;
      const data = {
        ...request,
        currency: 'VND',
        status: 'PENDING',
        paymentLinkId: `link-${id}`,
        checkoutUrl: 'https://payment.example/checkout',
        qrCode: `FIXTURE_QR_${id}`,
      };
      return new Response(
        JSON.stringify({
          code: '00',
          desc: 'isolated',
          data,
          signature: await sdk.crypto.createSignatureFromObj(data, sdk.checksumKey),
        }),
      );
    },
  });
  const payment = new PaymentEngine(
    pool,
    new LiveQrPayosAdapter(sdk, { timeoutMs: 1000, maxRetries: 0 }),
    {
      enabled: true,
      mode: 'LIVE',
      channel: salesChannel,
      testMode: false,
      botTestMode: false,
      testUserIds: [],
      customer,
      returnUrl: 'https://shop.example/return',
      cancelUrl: 'https://shop.example/cancel',
      walletCheckoutEnabled: paymentMethod === 'WALLET',
      ownsWalletPayments: paymentMethod === 'WALLET',
    },
  );
  const webCustomerId = salesChannel === 'WEBSITE'
    ? String((await pool.query('INSERT INTO customers DEFAULT VALUES RETURNING id')).rows[0]!.id)
    : null;
  if (paymentMethod === 'WALLET') {
    if (!webCustomerId || !paid) throw new Error('INVALID_WALLET_FIXTURE');
    await pool.query(
      'INSERT INTO customer_wallets(customer_id,available_balance_vnd) VALUES($1,$2)',
      [webCustomerId, quantity * 25000],
    );
    const view = await payment.websiteCheckout(
      webCustomerId, shop, id, quantity, undefined, undefined, undefined, 'WALLET',
    );
    if (request!) throw new Error('WALLET_CHECKOUT_CALLED_PAYOS');
    const orderId = String((await pool.query('SELECT id FROM orders WHERE public_code=$1', [view.publicCode])).rows[0]!.id);
    return {
      orderId, payment, view, sku: `sku_${id}`, customer,
      get body(): never { throw new Error('WALLET_HAS_NO_PAYOS_RECEIPT'); },
      sign: (_value: unknown): never => { throw new Error('WALLET_HAS_NO_PAYOS_RECEIPT'); },
    };
  }
  const view = webCustomerId
    ? await payment.websiteCheckout(webCustomerId, shop, id, quantity)
    : await payment.checkout(product.id, '101', id, quantity);
  const data = {
    orderCode: request!.orderCode,
    amount: view.amountVnd,
    paymentLinkId: `link-${id}`,
    reference: `REF_${id}`,
    currency: 'VND',
    description: view.publicCode,
    accountNumber: 'ISOLATED',
    transactionDateTime: '2026-11-06 00:00:00',
    code: '00',
    desc: 'isolated',
  };
  const body = {
    code: '00',
    desc: 'isolated',
    success: true,
    data,
    signature: await sdk.crypto.createSignatureFromObj(data, sdk.checksumKey),
  };
  if (paid) await payment.webhook(body);
  const orderId = (
    await pool.query('SELECT id FROM orders WHERE public_code=$1', [view.publicCode])
  ).rows[0]!.id as string;
  return {
    orderId,
    payment,
    body,
    view,
    sku: `sku_${id}`,
    customer,
    sign: (value: typeof data) => sdk.crypto.createSignatureFromObj(value, sdk.checksumKey),
  };
}
export async function syntheticPaidFixture(
  pool: Pool,
  options: TestFulfillmentOptions,
  owner = '101',
  status: 'PAID' | 'PENDING' | 'REVIEW' | 'EXPIRED' = 'PAID',
) {
  if (process.env.NODE_ENV === 'production' || process.env.PURCHASE_RUNTIME_MODE === 'live')
    throw new Error('P05_FIXTURE_PRODUCTION_FORBIDDEN');
  await assertIsolatedTestPool(pool);
  const category = (
    await pool.query(
      "INSERT INTO categories(supplier_category_id,name) VALUES($1,'TEST category') RETURNING id",
      [randomUUID()],
    )
  ).rows[0]!.id;
  const source = (
    await pool.query(
      "INSERT INTO supplier_products(supplier_product_id,category_id,name,description,cost_price_vnd,stock_qty,stock_status,supplier_active) VALUES($1,$2,'SUPPLIER_SOURCE_SENTINEL','PRIVATE',10000,10,'IN_STOCK',true) RETURNING id",
      [`p_TEST_${randomUUID().replaceAll('-', '')}`, category],
    )
  ).rows[0]!.id;
  const shop = (
    await pool.query(
      "INSERT INTO store_products(supplier_product_id,display_name) VALUES($1,'TEST approved item') RETURNING id",
      [source],
    )
  ).rows[0]!.id;
  await new CatalogRepository(pool, {
    minMarginBps: 1000,
    maxAgeSeconds: 3600,
    lowBalanceVnd: 1,
  }).update(
    shop,
    {
      version: 1,
      title: 'TEST approved item',
      description: 'Synthetic fixture only',
      salePriceVnd: 25000,
      isPublished: true,
    },
    'test:admin',
  );
  const customer = new CustomerRepository(pool, options.customer);
  let product;
  for (let page = 1; page <= 100; page++) {
    const products = await customer.products(null, page);
    for (const p of products.items)
      if ((await customer.checkoutSnapshot(p.id))?.shopId === shop) product = p;
    if (product || !products.hasNext) break;
  }
  if (!product) throw new Error('FIXTURE_PRODUCT_NOT_VISIBLE');
  const provider = new SyntheticQrProvider();
  const sdk = testSdk(async () => {
    throw new Error('NETWORK_FORBIDDEN');
  });
  const verifier = new SdkQrTestAdapter(sdk, { testMode: true, liveEnabled: false });
  provider.verify = (body) => verifier.verify(body);
  const payment = new PaymentEngine(pool, provider, {
    enabled: true,
    testMode: true,
    botTestMode: true,
    testUserIds: options.testOwnerIds,
    liveEnabled: false,
    customer: options.customer,
  });
  const view = await payment.checkout(product.id, owner, randomUUID());
  const row = (
    await pool.query(
      'SELECT o.id,i.order_code,p.payos_payment_link_id FROM orders o JOIN payment_intents i ON i.order_id=o.id AND i.superseded_by IS NULL JOIN payments p ON p.id=i.payment_id WHERE o.public_code=$1',
      [view.publicCode],
    )
  ).rows[0]!;
  const data = {
    orderCode: Number(row.order_code),
    amount: status === 'REVIEW' ? 1 : view.amountVnd,
    paymentLinkId: row.payos_payment_link_id,
    reference: `TEST_REF_${row.order_code}`,
    currency: 'VND',
    description: 'TEST_ONLY',
    accountNumber: 'TEST_NOT_ACCOUNT',
    transactionDateTime: '2026-11-02 00:00:00',
    code: '00',
    desc: 'TEST_ONLY',
  };
  const body = {
    code: '00',
    desc: 'TEST',
    success: true,
    data,
    signature: await sdk.crypto.createSignatureFromObj(data, sdk.checksumKey),
  };
  if (status === 'PAID' || status === 'REVIEW') await payment.webhook(body);
  if (status === 'EXPIRED')
    await payment.ingest(
      {
        orderCode: data.orderCode,
        amount: 0,
        linkId: data.paymentLinkId,
        reference: data.reference,
        currency: 'VND',
        status: 'EXPIRED',
        eventKey: randomUUID(),
      },
      'RECONCILE',
    );
  await pool.query(
    "INSERT INTO synthetic_purchase_authorizations(order_id,fixture_tag) VALUES($1,'P05_SYNTHETIC_V1')",
    [row.id],
  );
  return { orderId: String(row.id), view, body, payment, customer, shopId: String(shop) };
}

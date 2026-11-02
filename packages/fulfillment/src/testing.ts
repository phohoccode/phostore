/** TEST fixtures only: never imported by API/bot runtime. All writes require an isolated local schema. */
import { randomUUID, randomBytes } from 'node:crypto';
import type { Pool } from 'pg';
import { CatalogRepository } from '@sumistore/catalog';
import { CustomerRepository } from '@sumistore/customer';
import { PaymentEngine } from '@sumistore/payments';
import { SyntheticQrProvider, SdkQrTestAdapter, testSdk } from '@sumistore/payos';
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
export async function syntheticPaidFixture(
  pool: Pool,
  options: TestFulfillmentOptions,
  owner = '101',
  status: 'PAID' | 'PENDING' | 'REVIEW' | 'EXPIRED' = 'PAID',
) {
  if (process.env.NODE_ENV === 'production' || process.env.LIVE_PURCHASE_ENABLED === 'true')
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
      'SELECT o.id,i.order_code,p.payos_payment_link_id FROM orders o JOIN payment_intents i ON i.order_id=o.id JOIN payments p ON p.id=i.payment_id WHERE o.public_code=$1',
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

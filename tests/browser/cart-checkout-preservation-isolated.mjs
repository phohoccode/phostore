import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
import { isolatedStack } from './isolated-stack.mjs';

// Browser-only contract test. All checkout responses are test fixtures and no
// request is allowed to reach a payment provider or a production database.
const db = await isolatedStack();
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await context.newPage();
const origin = 'http://localhost:3100';
const productA = '00000000-0000-4000-8000-000000000001';
const productB = '00000000-0000-4000-8000-000000000002';
const token = 'ABCDEFGHIJKLMNOPQRSTUVWX';
let paymentStatus = 'PENDING';
let createCalls = 0;
let timeoutStatusCalls = 0;
const network = [];

const cart = [
  { productId: productA, slug: 'one', title: 'One', priceVnd: 100, quantity: 2 },
  { productId: productB, slug: 'two', title: 'Two', priceVnd: 200, quantity: 4 },
];

page.on('request', (request) => {
  if (request.url().includes('/api/checkout'))
    network.push({ method: request.method(), url: new URL(request.url()).pathname });
});

await page.route('**/api/customer/auth/session', (route) =>
  route.fulfill({
    contentType: 'application/json',
    body: JSON.stringify({ data: { authenticated: true, customerId: 'qa-customer', email: 'qa@example.test', csrfToken: 'qa-csrf' } }),
  }),
);
await page.route('**/api/checkout/quote', async (route) => {
  const body = JSON.parse(route.request().postData() || '{}');
  const line = body.items?.[0] || { productId: productA, quantity: 2 };
  await route.fulfill({
    contentType: 'application/json',
    body: JSON.stringify({
      data: {
        currency: 'VND',
        lines: [{ productId: line.productId, title: 'One', quantity: line.quantity, unitPriceVnd: 100, lineTotalVnd: 100 * line.quantity, availableStock: 20, version: 1 }],
        totalVnd: 100 * line.quantity,
        quotedAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 60000).toISOString(),
        checkoutAllowed: true,
        checkoutBlockReason: null,
      },
    }),
  });
});
await page.route('**/api/checkout', async (route) => {
  if (route.request().method() !== 'POST') return route.continue();
  createCalls += 1;
  await route.fulfill({
    contentType: 'application/json',
    body: JSON.stringify({
      data: {
        token,
        publicCode: 'QA-0001',
        productId: productA,
        title: 'One',
        unitPriceVnd: 100,
        quantity: 2,
        amountVnd: 200,
        expiresAt: new Date(Date.now() + 60000).toISOString(),
        status: 'PENDING',
        mode: 'TEST',
        policy: 'NONE',
        qrPayload: 'fixture-qr',
        checkoutUrl: 'https://provider.example/fixture',
      },
    }),
  });
});
await page.route(`**/api/checkout/${token}`, async (route) => {
  await route.fulfill({
    contentType: 'application/json',
    body: JSON.stringify({
      data: {
        token,
        publicCode: 'QA-0001',
        productId: productA,
        title: 'One',
        unitPriceVnd: 100,
        quantity: 2,
        amountVnd: 200,
        expiresAt: new Date(Date.now() + 60000).toISOString(),
        status: paymentStatus,
        mode: 'TEST',
        policy: 'NONE',
        ...(paymentStatus === 'PENDING' ? { qrPayload: 'fixture-qr', checkoutUrl: 'https://provider.example/fixture' } : {}),
      },
    }),
  });
});
await page.route('**/api/checkout/expiredtoken', (route) =>
  route.fulfill({
    contentType: 'application/json',
    body: JSON.stringify({
      data: {
        token: 'expiredtoken', publicCode: 'QA-0002', productId: productA, title: 'One',
        unitPriceVnd: 100, quantity: 2, amountVnd: 200,
        expiresAt: new Date(Date.now() - 1000).toISOString(), status: 'EXPIRED', mode: 'TEST', policy: 'NONE',
      },
    }),
  }),
);
await page.route('**/api/checkout/TIMEOUTABCDEFGHIJKLMNOPQ', async (route) => {
  timeoutStatusCalls += 1;
  if (timeoutStatusCalls === 1) return route.abort('timedout');
  await route.fulfill({
    contentType: 'application/json',
    body: JSON.stringify({
      data: {
        token: 'TIMEOUTABCDEFGHIJKLMNOPQ', publicCode: 'QA-0003', productId: productA,
        title: 'One', unitPriceVnd: 100, quantity: 2, amountVnd: 200,
        expiresAt: new Date(Date.now() + 60000).toISOString(), status: 'PENDING', mode: 'TEST', policy: 'NONE',
        qrPayload: 'fixture-qr', checkoutUrl: 'https://provider.example/fixture',
      },
    }),
  });
});

try {
  await page.goto(`${origin}/cart`, { waitUntil: 'domcontentloaded' });
  await page.evaluate((items) => {
    localStorage.setItem('phostore_cart_v1', JSON.stringify(items));
    sessionStorage.removeItem('phostore_checkout_draft_v1');
    localStorage.removeItem('phostore_reconciled_payments_v1');
  }, cart);
  await page.reload({ waitUntil: 'domcontentloaded' });

  await page.getByRole('button', { name: /Thanh toán riêng sản phẩm này/i }).first().click();
  await page.waitForURL('**/checkout');
  const beforeBack = await page.evaluate(() => JSON.parse(localStorage.getItem('phostore_cart_v1')));
  await page.getByRole('link', { name: /Quay lại giỏ hàng/i }).first().click();
  await page.waitForURL('**/cart');
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('phostore_cart_v1'))), beforeBack);

  await page.getByRole('button', { name: /Thanh toán riêng sản phẩm này/i }).first().click();
  await page.waitForURL('**/checkout');
  await page.getByRole('button', { name: /Tạo mã thanh toán VietQR/i }).dblclick();
  await page.waitForURL(`**/checkout/${token}`);
  assert.equal(createCalls, 1);
  await page.getByRole('link', { name: /Quay lại giỏ hàng/i }).click();
  await page.waitForURL('**/cart');
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('phostore_cart_v1'))), cart);

  // A quantity added while payment is pending survives exact paid reconciliation.
  await page.evaluate(() => {
    const current = JSON.parse(localStorage.getItem('phostore_cart_v1'));
    current[0].quantity = 5;
    localStorage.setItem('phostore_cart_v1', JSON.stringify(current));
    globalThis.dispatchEvent(new globalThis.Event('phostore_cart_change'));
  });
  paymentStatus = 'PAID';
  await page.goto(`${origin}/checkout/${token}`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1000);
  const paidCart = await page.evaluate(() => JSON.parse(localStorage.getItem('phostore_cart_v1')));
  assert.deepEqual(paidCart, [{ ...cart[0], quantity: 3 }, cart[1]]);

  // Polling/refresh of the same paid token is idempotent.
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(500);
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('phostore_cart_v1'))), paidCart);

  // Expired payment never reconciles the cart.
  await page.goto(`${origin}/checkout/expiredtoken`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(500);
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('phostore_cart_v1'))), paidCart);

  // Canceled and failed terminal states also leave the cart untouched.
  for (const terminalStatus of ['CANCELED', 'FAILED']) {
    paymentStatus = terminalStatus;
    await page.goto(`${origin}/checkout/${token}`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(500);
    assert.deepEqual(
      await page.evaluate(() => JSON.parse(localStorage.getItem('phostore_cart_v1'))),
      paidCart,
    );
  }

  // A transient status timeout is retried without changing the cart or creating a payment.
  await page.goto(`${origin}/checkout/TIMEOUTABCDEFGHIJKLMNOPQ`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3500);
  assert.equal(timeoutStatusCalls >= 2, true);
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('phostore_cart_v1'))), paidCart);

  // Two tabs observing the same verified payment reconcile at most once.
  paymentStatus = 'PAID';
  await page.evaluate((items) => {
    localStorage.setItem('phostore_cart_v1', JSON.stringify(items));
    localStorage.removeItem('phostore_reconciled_payments_v1');
    sessionStorage.removeItem('phostore_checkout_draft_v1');
  }, cart);
  const secondPage = await context.newPage();
  await secondPage.route('**/api/customer/auth/session', (route) =>
    route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ data: { authenticated: true, customerId: 'qa-customer', email: 'qa@example.test', csrfToken: 'qa-csrf' } }),
    }),
  );
  await secondPage.route(`**/api/checkout/${token}`, async (route) => {
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        data: {
          token,
          publicCode: 'QA-0001',
          productId: productA,
          title: 'One',
          unitPriceVnd: 100,
          quantity: 2,
          amountVnd: 200,
          expiresAt: new Date(Date.now() + 60000).toISOString(),
          status: paymentStatus,
          mode: 'TEST',
          policy: 'NONE',
        },
      }),
    });
  });
  await Promise.all([
    page.goto(`${origin}/checkout/${token}`, { waitUntil: 'domcontentloaded' }),
    secondPage.goto(`${origin}/checkout/${token}`, { waitUntil: 'domcontentloaded' }),
  ]);
  await Promise.all([page.waitForTimeout(700), secondPage.waitForTimeout(700)]);
  assert.deepEqual(
    await page.evaluate(() => JSON.parse(localStorage.getItem('phostore_cart_v1'))),
    [cart[1]],
  );
  await secondPage.close();

  assert.equal(network.filter((entry) => entry.method === 'POST' && entry.url === '/api/checkout').length, 1);
  console.log(JSON.stringify({ status: 'PASS', network, paidCart }));
} finally {
  await context.close();
  await browser.close();
  await db.close();
}

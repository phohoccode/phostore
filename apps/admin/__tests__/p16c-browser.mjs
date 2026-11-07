// Isolated PostgreSQL + real BFF/API/browser. External purchase/delivery are intercepted fixtures only.
import { expect } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { isolatedStack } from '../../../tests/browser/isolated-stack.mjs';
import { startQa } from '../../../tests/browser/harness.mjs';
import { isolatedLivePaidFixture } from '../../../packages/fulfillment/src/testing.ts';
import { FulfillmentEngine } from '../../../packages/fulfillment/src/index.ts';
import { CatalogSync } from '../../../packages/catalog/src/sync.ts';

process.env.APP_ENV = 'test';
process.env.NODE_ENV = 'development';
process.env.PAYMENT_RUNTIME_MODE = 'disabled';
process.env.PURCHASE_RUNTIME_MODE = 'disabled';
process.env.LIVE_READ_ONLY_CONSENT = 'false';
process.env.BOT_POLLING_ENABLED = 'false';
const db = await isolatedStack();
let qa;
try {
  process.env.NODE_ENV = 'test';
  process.env.PURCHASE_RUNTIME_MODE = 'live';
  const key = randomBytes(32).toString('base64');
  const fixtures = [];
  for (const outcome of ['RECONCILING', 'DELIVERY_FAILED', 'DELIVERED']) {
    const fixture = await isolatedLivePaidFixture(db.pool, 1);
    const engine = new FulfillmentEngine(db.pool, {
      mode: 'LIVE', findHistoricalPurchase: async () => ({ kind: 'NOT_SUPPORTED' }),
      purchase: async () => outcome === 'RECONCILING'
        ? { kind: 'AMBIGUOUS', httpStatus: null, reason: 'TRANSPORT_UNKNOWN' }
        : { kind: 'CONFIRMED', httpStatus: 201, supplierOrderCode: `QA_${fixture.orderId}`, items: [`QA_ONLY_${fixture.orderId}`] },
    }, { mode: 'LIVE', sendPrivate: async () => outcome === 'DELIVERY_FAILED'
      ? { kind: 'NOT_SENT', reason: 'BOT_BLOCKED' } : { kind: 'SENT', messageId: '123' } },
    { enabled: true, mode: 'LIVE', fixtureTag: 'P08_LIVE', testOwnerIds: [], keyring: { qa: key },
      currentKeyVersion: 'qa', customer: fixture.customer });
    await engine.purchaseTick();
    if (outcome !== 'RECONCILING') await engine.deliveryTick();
    fixtures.push({ ...fixture, outcome });
  }
  process.env.PURCHASE_RUNTIME_MODE = 'disabled';
  const products = [
    { externalId: 'qa-stock-positive', title: 'QA stock positive', stockCount: 8, stockStatus: 'IN_STOCK' },
    { externalId: 'qa-stock-zero', title: 'QA stock zero', stockCount: 0, stockStatus: 'OUT_OF_STOCK' },
    { externalId: 'qa-stock-unknown', title: 'QA stock unknown', stockCount: null, stockStatus: 'UNKNOWN' },
    { externalId: 'qa-stock-stale', title: 'QA stock stale', stockCount: 3, stockStatus: 'IN_STOCK' },
  ].map(p => ({ ...p, description: 'Isolated QA', categoryId: 'qa-stock', categoryName: 'QA Stock', costVnd: 10000, active: true }));
  const sync = new CatalogSync(db.pool, { products: async q => ({ page: q.page, limit: q.limit, total: products.length, products }), categories: async () => [{ externalId: 'qa-stock', name: 'QA Stock' }] },
    { batchSize: 25, maxPages: 2, timeoutMs: 5000, lowBalanceVnd: 1, maxMissingBps: 10000 });
  await sync.start({ kind: 'FULL' }, 'qa:p16c'); await sync.drain();
  await db.pool.query("UPDATE supplier_products SET synced_at=now()-interval '2 days' WHERE supplier_product_id='qa-stock-stale'");
  qa = await startQa('p16c-admin-stock-recovery');
  const { page, step } = qa;
  await step('login using authorized real session', () => qa.login());
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    for (const route of ['/', '/products', '/orders', '/fulfillment?status=RECONCILING']) {
      await step(`${width}px real PostgreSQL ${route}`, async () => {
        await page.goto(qa.origin + route); await qa.settle();
        await expect(page.locator('main')).toBeVisible();
        if (route.startsWith('/fulfillment')) {
          await expect(page.getByText(fixtures[0].view.publicCode, { exact: true }).first()).toBeVisible();
          await expect(page.getByText(fixtures[2].view.publicCode, { exact: true })).toHaveCount(0);
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
        await qa.screenshot(`${width}-${route.split('?')[0].replaceAll('/', '_') || 'home'}`);
      });
    }
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await step('stock filter matches database zero, unknown never empty/zero fallback', async () => {
    await page.goto(qa.origin + '/products?status=OUT_OF_STOCK'); await qa.settle();
    await expect(page.getByText('QA stock zero', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('QA stock positive', { exact: true })).toHaveCount(0);
    await page.goto(qa.origin + '/products'); await qa.settle();
    const row = page.getByRole('row').filter({ hasText: 'QA stock unknown' });
    await expect(row).toContainText('Chưa xác minh');
  });
  await step('Owner manual review persists and drawer refreshes', async () => {
    await page.goto(qa.origin + '/fulfillment?status=RECONCILING'); await qa.settle();
    await page.getByText(fixtures[0].view.publicCode, { exact: true }).first().click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByRole('button', { name: 'Đánh dấu cần xử lý', exact: true }).click();
    await expect.poll(async () => (await db.pool.query('SELECT reason_code FROM reconciliation_cases WHERE order_id=$1', [fixtures[0].orderId])).rows[0].reason_code).toBe('ADMIN_MANUAL_REVIEW');
    await qa.settle(); await qa.screenshot('manual-review');
  });
  await step('single product sync uses supplier ID and fails honestly when capability is disabled', async () => {
    await page.goto(qa.origin + '/products'); await qa.settle();
    const request = page.waitForRequest(r => r.url().endsWith('/api/admin/catalog/sync-runs') && r.method() === 'POST');
    const response = page.waitForResponse(r => r.url().endsWith('/api/admin/catalog/sync-runs') && r.request().method() === 'POST');
    await page.getByRole('row').filter({ hasText: 'QA stock positive' }).getByRole('button', { name: /Kiểm tra/ }).click();
    expect((await request).postDataJSON()).toEqual({ kind: 'PRODUCT', productId: 'qa-stock-positive' });
    expect((await response).status()).toBe(503);
    await qa.settle();
    await expect(page.locator('[data-toast="success"]')).toHaveCount(0);
  });
  await step('Owner retry queues DELIVERY only and preserves PAID', async () => {
    await page.goto(qa.origin + '/fulfillment?status=DELIVERY_FAILED'); await qa.settle();
    await page.getByText(fixtures[1].view.publicCode, { exact: true }).first().click();
    await page.getByRole('button', { name: 'Thử giao lại', exact: true }).click();
    await expect.poll(async () => (await db.pool.query("SELECT state FROM worker_jobs WHERE aggregate_id=$1 AND kind='DELIVERY'", [fixtures[1].orderId])).rows[0].state).toBe('QUEUED');
    expect((await db.pool.query('SELECT payment_state,fulfillment_state FROM orders WHERE id=$1', [fixtures[1].orderId])).rows[0]).toEqual({ payment_state: 'PAID', fulfillment_state: 'DELIVERY_FAILED' });
  });
  await step('409 conflict cannot report a successful duplicate retry', async () => {
    await qa.settle();
    const response = page.waitForResponse(r => r.url().endsWith('/retry-delivery') && r.request().method() === 'POST');
    await page.getByRole('button', { name: 'Thử giao lại', exact: true }).click();
    expect((await response).status()).toBe(409);
    await expect(page.locator('[data-toast="error"]')).toBeVisible();
  });
  await step('CSRF and malformed mutation rejected', async () => {
    const response = await page.evaluate(async id => {
      const r = await fetch(`/api/admin/fulfillment/${id}/manual-review`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
      return { status: r.status, code: (await r.json()).error?.code };
    }, fixtures[0].orderId);
    expect(response.status).toBe(403);
    const checks = await page.evaluate(async id => {
      const session = await (await fetch('/api/admin/auth/session')).json();
      const results = [];
      for (const body of ['[]', '{', '{"recipient":"202"}']) {
        const r = await fetch(`/api/admin/fulfillment/${id}/manual-review`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-csrf-token': session.data.csrfToken }, body });
        await r.json(); results.push(r.status);
      }
      return results;
    }, fixtures[0].orderId);
    expect(checks).toEqual([400, 400, 400]);
  });
  await step('API failure shows error then reload recovers', async () => {
    await page.route('**/api/admin/catalog/products?*', route => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'BACKEND_UNAVAILABLE' }, requestId: 'qa-p16c' }) }));
    await page.goto(qa.origin + '/products');
    await expect(page.getByRole('button', { name: 'Thử lại', exact: true }).first()).toBeVisible();
    await page.unroute('**/api/admin/catalog/products?*');
    await page.getByRole('button', { name: 'Thử lại', exact: true }).first().click();
    await expect(page.getByText('QA stock positive', { exact: true }).first()).toBeVisible();
  });
  await step('no request loop at rest', async () => {
    await qa.settle(); const count = qa.report.network.length;
    await page.waitForTimeout(2500); expect(qa.report.network.length - count).toBeLessThan(3);
    expect(qa.report.console.filter(e => e.type === 'pageerror')).toHaveLength(0);
  });
  await step('non-owner cannot mutate in UI or backend', async () => {
    await db.pool.query("UPDATE admin_users SET role='ADMIN'");
    await qa.context.clearCookies(); await qa.login();
    await page.goto(qa.origin + '/fulfillment?status=RECONCILING'); await qa.settle();
    await page.getByText(fixtures[0].view.publicCode, { exact: true }).first().click();
    await qa.settle();
    await expect(page.getByRole('button', { name: 'Đánh dấu cần xử lý', exact: true })).toHaveCount(0);
    const status = await page.evaluate(async id => {
      const session = await (await fetch('/api/admin/auth/session')).json();
      const response = await fetch(`/api/admin/fulfillment/${id}/manual-review`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-csrf-token': session.data.csrfToken }, body: '{}' });
      await response.json(); return response.status;
    }, fixtures[0].orderId);
    expect(status).toBe(403);
  });
} catch (error) {
  console.error(JSON.stringify({ code: 'P16C_BROWSER_FAILED', reason: /^[A-Z0-9_]+$/.test(error.message) ? error.message : 'SETUP_OR_ASSERTION_FAILED' }));
  console.error(JSON.stringify({ location: error.stack?.split('\n').slice(1, 4).map(line => line.match(/[a-z-]+\.(?:ts|mjs):\d+:\d+/)?.[0]) }));
  process.exitCode = 1;
} finally { await qa?.close(); await db.close(); }

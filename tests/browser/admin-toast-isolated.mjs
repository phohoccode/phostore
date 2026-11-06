// Test-only fixtures and controlled failures. No fixture is imported by Admin runtime.
import { expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { CatalogSync } from '../../packages/catalog/src/sync.ts';
import { isolatedStack } from './isolated-stack.mjs';
import { startQa } from './harness.mjs';

if (process.env.PURCHASE_RUNTIME_MODE !== 'disabled' || process.env.PAYMENT_RUNTIME_MODE !== 'disabled') throw new Error('QA_DISABLED_RUNTIMES_REQUIRED');
const db = await isolatedStack();
const qa = await startQa('admin-toast-isolated');
const { page, context, step } = qa;
const toast = page.locator('[data-toast]');
const productId = randomUUID();
const settingsUrl = '**/api/admin/settings';
const productUrl = '**/api/admin/catalog/products/*';
const syncUrl = '**/api/admin/catalog/sync-runs';
const syncRunUrl = '**/api/admin/catalog/sync-runs/*';
const envelope = (data) => ({ data, requestId: 'qa-only-request' });
const reply = (route, data, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
async function clearToasts() {
  for (let i = 0; i < 8; i++) {
    const item = toast.first();
    if (!(await item.count())) return;
    const close = item.locator('button');
    if (!(await close.count())) return;
    await close.click();
    await page.waitForTimeout(50);
  }
}
async function go(link) {
  const routes = { 'Sản phẩm': '/products', 'Đơn hàng': '/orders', 'Cài đặt': '/settings', 'Khách hàng': '/customers', 'Thanh toán': '/payments', 'Vận hành đơn': '/fulfillment' };
  await page.getByRole('link', { name: link, exact: true }).click();
  await expect(page).toHaveURL(qa.origin + routes[link]);
  await qa.settle();
  await clearToasts();
}
async function errorToast(expected) {
  await expect(page.locator('[data-toast="error"]')).toHaveCount(1);
  await expect(page.locator('[data-toast="success"]')).toHaveCount(0);
  await expect(page.locator('[data-toast="error"]')).toContainText(expected);
  await expect(toast).not.toContainText(/SQL_SECRET|qa-only-request|PUBLISH_VALIDATION_FAILED|INTERNAL_ERROR/);
}
try {
  const source = {
    async products(query) { return { page: query.page ?? 1, limit: 25, total: 1, products: [{ externalId: productId, title: 'QA Toast Product', description: 'QA only', categoryId: productId, categoryName: 'QA', costVnd: 10000, stockCount: 5, stockStatus: 'IN_STOCK', active: true }] }; },
    async categories() { return [{ externalId: productId, name: 'QA' }]; },
    async balance() { return 100000; },
  };
  const sync = new CatalogSync(db.pool, source, { batchSize: 25, maxPages: 2, timeoutMs: 5000, lowBalanceVnd: 10000, maxMissingBps: 6000 });
  await sync.start({ kind: 'FULL' }, 'qa:toast'); await sync.drain();
  const customer = randomUUID();
  await db.pool.query('INSERT INTO customers(id,telegram_user_id) VALUES($1,$2)', [customer, String(Date.now())]);
  const order = await db.pool.query(
    "INSERT INTO orders(public_code,customer_id,quantity,sale_price_snapshot_vnd,product_title_snapshot,payment_mode,sales_channel,payment_provider,payment_currency,payment_expires_at,product_version_snapshot,effective_sellable_snapshot,owner_telegram_snapshot,total_snapshot_vnd) VALUES('QA-TOAST-ORDER',$1,1,20000,'QA Toast Product','TEST','TELEGRAM_QR','PAYOS','VND',now()+interval '15 minutes',1,true,'900001',20000) RETURNING id",
    [customer],
  );
  const orderId = order.rows[0].id;
  const payment = await db.pool.query(
    "INSERT INTO payments(order_id,provider,payos_order_code,payos_payment_link_id,amount_vnd,currency,status) VALUES($1,'PAYOS',900001,'qa-link',20000,'VND','PENDING') RETURNING id",
    [orderId],
  );
  await db.pool.query(
    "INSERT INTO payment_intents(order_id,payment_id,idempotency_key,callback_token,product_token,status,mode,sales_channel,payment_provider,currency,order_code) VALUES($1,$2,$3,$4,$5,'PENDING','TEST','TELEGRAM_QR','PAYOS','VND',900001)",
    [orderId, payment.rows[0].id, `qa-toast-${productId}`, `qa-callback-${productId}`, `qa-product-${productId}`],
  );
  await db.pool.query(
    "INSERT INTO supplier_purchases(order_id,supplier_product_id,partner_ref,state,supplier_order_code,quantity) VALUES($1,$2,$3,'QUEUED','QA-SUPPLIER-REF',1)",
    [orderId, productId, `qa-partner-${productId}`],
  );

  await step('TEST_ONLY login success survives client redirect', async () => {
    await qa.login();
    await expect(page.locator('[data-toast="success"]')).toContainText('Đăng nhập thành công');
    await clearToasts();
  });
  await step('TEST_ONLY product field validation and real isolated save', async () => {
    await go('Sản phẩm');
    await page.getByRole('button', { name: 'Đặt giá', exact: true }).first().click();
    await page.locator('#custom-title-input').fill('');
    await page.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
    await expect(page.locator('#product-title-error')).toBeVisible();
    await expect(toast).toHaveCount(0);
    await page.locator('#custom-title-input').fill('QA Toast Saved');
    await page.locator('#sale-price-input').fill('20000');
    await page.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator('[data-toast="success"]')).toHaveCount(1);
    await expect(toast).toContainText('Đã lưu thay đổi sản phẩm');
    expect((await db.pool.query('SELECT display_name FROM store_products')).rows[0].display_name).toBe('QA Toast Saved');
  });
  await step('TEST_ONLY publish rejection keeps row and gives one safe domain toast', async () => {
    await clearToasts();
    let calls = 0;
    await context.route(productUrl, async (route) => {
      if (route.request().method() !== 'PATCH') return route.continue();
      calls++;
      await reply(route, { error: { code: 'PUBLISH_VALIDATION_FAILED', message: 'SQL_SECRET', reasonCodes: ['SUPPLIER_DATA_STALE', 'SQL_SECRET'] }, requestId: 'qa-only-request' }, 422);
    });
    await page.getByTitle('Bật bán trên bot', { exact: true }).first().click();
    await errorToast('Dữ liệu nhà cung cấp đã cũ');
    expect(calls).toBe(1);
    expect((await db.pool.query('SELECT sellable FROM store_products')).rows[0].sellable).toBe(false);
    await context.unroute(productUrl);
  });
  await step('TEST_ONLY settings confirmed save and duplicate-submit lock', async () => {
    await go('Cài đặt');
    const sw = page.getByRole('switch', { name: 'Bật tắt bảo trì bán hàng' });
    const before = await sw.getAttribute('aria-checked');
    await sw.click();
    const save = page.getByRole('button', { name: 'Lưu cấu hình', exact: true });
    let calls = 0;
    const handler = async (route) => {
      if (route.request().method() !== 'PATCH') return route.continue();
      calls++; await new Promise(resolve => setTimeout(resolve, 300)); await route.continue();
    };
    await context.route(settingsUrl, handler);
    await save.evaluate(el => { el.click(); el.click(); });
    await expect(page.locator('[data-toast="success"]')).toContainText('Đã lưu cấu hình');
    await expect(page.locator('[data-toast="success"]')).toHaveCount(1);
    expect(calls).toBe(1);
    await expect(save).toBeDisabled();
    await context.unroute(settingsUrl, handler);
    await page.reload();
    await expect(sw).toHaveAttribute('aria-checked', before === 'true' ? 'false' : 'true');
  });
  await step('TEST_ONLY settings network and HTTP errors never announce success', async () => {
    await clearToasts();
    await page.getByRole('switch', { name: 'Bật tắt bảo trì bán hàng' }).click();
    const cases = [
      [403, 'FORBIDDEN', 'không có quyền'], [409, 'CONFLICT', 'đã thay đổi'],
      [422, 'VALIDATION', 'chưa hợp lệ'], [429, 'RATE_LIMITED', 'quá nhanh'],
      [503, 'INTERNAL_ERROR', 'sự cố'], [0, 'NETWORK', 'kết nối'],
    ];
    for (const [status, code, text] of cases) {
      const handler = async (route) => {
        if (route.request().method() !== 'PATCH') return route.continue();
        if (status === 0) return route.abort('internetdisconnected');
        return reply(route, { error: { code, message: 'SQL_SECRET' }, requestId: 'qa-only-request' }, status);
      };
      await context.route(settingsUrl, handler);
      await page.getByRole('button', { name: 'Lưu cấu hình', exact: true }).click();
      await errorToast(text);
      await clearToasts();
      await context.unroute(settingsUrl, handler);
    }
  });
  await step('TEST_ONLY order clipboard confirms real clipboard, rejects denied clipboard', async () => {
    await go('Đơn hàng');
    await page.getByRole('button', { name: 'Xem chi tiết đơn QA-TOAST-ORDER', exact: true }).click();
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.getByTitle('Sao chép mã đơn', { exact: true }).click();
    await expect(page.locator('[data-toast="success"]')).toHaveCount(1);
    expect(await page.evaluate(() => globalThis.navigator.clipboard.readText())).toBe('QA-TOAST-ORDER');
    await clearToasts();
    await page.evaluate(() => { Object.defineProperty(globalThis.navigator, 'clipboard', { configurable: true, value: { writeText: async () => { throw new Error('QA_DENIED'); } } }); });
    await page.getByTitle('Sao chép mã đơn', { exact: true }).click();
    await errorToast('Không thể sao chép');
    await page.getByRole('button', { name: 'Đóng chi tiết đơn hàng' }).click();
    await clearToasts();
  });
  await step('TEST_ONLY customer clipboard and recent order clipboard', async () => {
    await page.reload(); await qa.settle(); await go('Khách hàng');
    await expect(page.locator('tbody tr[tabindex="0"]')).toHaveCount(1);
    await page.locator('tbody tr[tabindex="0"]').first().focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog', { name: 'Chi tiết khách hàng' })).toBeVisible();
    await page.getByTitle('Sao chép mã hồ sơ').click();
    await expect(toast).toContainText('Đã sao chép'); await clearToasts();
    await page.getByTitle('Sao chép mã đơn', { exact: true }).click();
    await expect(toast).toContainText('Đã sao chép');
    await page.getByRole('button', { name: 'Đóng chi tiết khách hàng', exact: true }).click();
  });
  await step('TEST_ONLY payment and fulfillment clipboard actions await browser confirmation', async () => {
    await go('Thanh toán');
    await page.locator('tbody tr').filter({ hasText: 'QA-TOAST-ORDER' }).click();
    await expect(page.getByRole('dialog', { name: 'Chi tiết thanh toán', exact: true })).toBeVisible();
    await page.getByTitle('Sao chép mã đơn', { exact: true }).click();
    await expect(toast).toContainText('Đã sao chép');
    await page.getByRole('button', { name: 'Đóng chi tiết thanh toán' }).click();
    await clearToasts();
    await go('Vận hành đơn');
    await page.locator('tbody tr').filter({ hasText: 'QA-TOAST-ORDER' }).click();
    await expect(page.getByRole('dialog', { name: 'Chi tiết vận hành đơn' })).toBeVisible();
    await page.getByTitle('Sao chép mã đơn', { exact: true }).click();
    await expect(toast).toContainText('Đã sao chép');
    await page.getByTitle('Sao chép mã đối tác', { exact: true }).click();
    await expect(toast).toContainText('Đã sao chép');
    await page.getByRole('button', { name: 'Đóng chi tiết vận hành' }).click();
  });
  await step('TEST_ONLY sync pending resolves once after terminal polling and refreshed screen', async () => {
    await go('Sản phẩm');
    let posts = 0, polls = 0;
    const run = randomUUID();
    await context.route(syncUrl, route => { if (route.request().method() !== 'POST') return route.continue(); posts++; return reply(route, envelope({ id: run, status: 'RUNNING' })); });
    await context.route(syncRunUrl, async route => {
      polls++;
      return reply(route, envelope({ id: run, status: polls < 2 ? 'RUNNING' : 'SUCCEEDED', pages: 1, productsSeen: 1, productsWritten: 1, completedAt: new Date().toISOString() }));
    });
    const syncButton = page.getByRole('button', { name: /Đồng bộ.*SumiStore|Đồng bộ ngay|Đồng bộ danh mục/ }).first();
    await syncButton.click();
    await expect(page.locator('[data-pending="true"]')).toHaveCount(1);
    await expect(page.locator('[data-toast="success"]')).toHaveCount(0);
    await expect(page.locator('[data-toast="success"]')).toContainText('Đồng bộ danh mục hoàn tất', { timeout: 15000 });
    await expect(page.locator('[data-pending="true"]')).toHaveCount(0);
    expect(posts).toBe(1); expect(polls).toBe(2);
    await context.unroute(syncUrl); await context.unroute(syncRunUrl);
  });
  await step('TEST_ONLY sync POST failure and navigation leave no pending toast', async () => {
    await clearToasts();
    const handler = route => route.request().method() === 'POST' ? reply(route, { error: { code: 'SYNC_ALREADY_RUNNING' } }, 409) : route.continue();
    await context.route(syncUrl, handler);
    await page.getByRole('button', { name: /Đồng bộ.*SumiStore|Đồng bộ ngay|Đồng bộ danh mục/ }).first().click();
    await errorToast('tiến trình đồng bộ khác');
    await expect(page.locator('[data-pending="true"]')).toHaveCount(0);
    await context.unroute(syncUrl, handler); await clearToasts();
    await context.route(syncUrl, route => route.request().method() === 'POST' ? reply(route, envelope({ id: randomUUID(), status: 'RUNNING' })) : route.continue());
    await context.route(syncRunUrl, route => reply(route, envelope({ status: 'RUNNING', pages: 1, productsSeen: 1 })));
    await page.getByRole('button', { name: /Đồng bộ.*SumiStore|Đồng bộ ngay|Đồng bộ danh mục/ }).first().click();
    await expect(page.locator('[data-pending="true"]')).toHaveCount(1);
    await page.getByRole('link', { name: 'Cài đặt', exact: true }).click();
    await expect(page.locator('[data-pending="true"]')).toHaveCount(0);
    await expect(page.locator('[data-toast="warning"]')).toContainText('Đã dừng theo dõi');
    await context.unroute(syncUrl); await context.unroute(syncRunUrl);
  });
  await step('TEST_ONLY 401 session toast dedupes across concurrent requests and redirect', async () => {
    await clearToasts();
    await context.route('**/api/admin/payments**', route => reply(route, { error: { code: 'ADMIN_AUTH_REQUIRED' } }, 401));
    await page.getByRole('link', { name: 'Thanh toán', exact: true }).click();
    await expect(page).toHaveURL(/\/login\?redirect=/);
    await expect(page.locator('[data-toast="warning"]')).toHaveCount(1);
    await expect(toast).toContainText('Phiên đăng nhập đã hết hạn');
    await expect(page.locator('[data-toast="error"]')).toHaveCount(0);
    await page.setViewportSize({ width: 390, height: 844 });
    const box = await toast.boundingBox(); expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x + box.width).toBeLessThanOrEqual(390);
    const close = page.getByRole('button', { name: 'Đóng thông báo', exact: true });
    await close.focus(); await page.keyboard.press('Enter'); await expect(toast).toHaveCount(0);
    await expect.poll(() => page.locator('[aria-live="assertive"]').count()).toBeGreaterThan(0);
    await expect.poll(() => page.locator('[aria-live="polite"]').count()).toBeGreaterThan(0);
  });
} catch { process.exitCode = 1; }
finally { await qa.close(); await db.close(); }

import { expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { isolatedTestDatabase } from '../../packages/database/src/testing.ts';
import { AdminReadRepository } from '../../apps/api/src/admin-read-model.ts';
import { startQa } from './harness.mjs';

// These records live only in a disposable schema; intercepted projections are TEST_ONLY.
const db = await isolatedTestDatabase();
const qa = await startQa('overview-populated-test-only');
const { page, step } = qa;
try {
  const customer = randomUUID();
  const publicCode = 'QA-' + randomUUID().slice(0, 8);
  await db.pool.query('INSERT INTO customers(id,telegram_user_id) VALUES($1,$2)', [customer, String(Date.now())]);
  await db.pool.query('INSERT INTO orders(public_code,customer_id,quantity,sale_price_snapshot_vnd,product_title_snapshot) VALUES($1,$2,2,5000,$3)', [publicCode, customer, 'QA ' + randomUUID().slice(0, 8)]);
  const repo = new AdminReadRepository(db.pool);
  const list = await repo.listOrders({ page: 1, limit: 5 });
  const detail = await repo.getOrder(list.items[0].id);
  await qa.login();
  await page.route('**/api/admin/orders?*', route => route.fulfill({ json: { data: list } }));
  await page.route('**/api/admin/orders/' + detail.id, route => route.fulfill({ json: { data: detail } }));
  await step('TEST_ONLY recent orders from isolated DB and real empty timeline', async () => {
    await page.getByRole('button', { name: 'Làm mới', exact: true }).click();
    await page.getByRole('button', { name: 'Xem chi tiết đơn ' + publicCode }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.getByText('Chưa có sự kiện xử lý', { exact: true })).toBeVisible();
    await expect(page.getByText('Chưa có mã tham chiếu', { exact: true })).toBeVisible();
    await expect(page.getByText('19:01', { exact: true })).toHaveCount(0);
    await qa.screenshot('TEST_ONLY-empty-timeline');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }, 'TEST_ONLY');
  await step('TEST_ONLY detail failure is visible, not a fake success', async () => {
    await page.unroute('**/api/admin/orders/' + detail.id);
    await page.route('**/api/admin/orders/' + detail.id, route => route.fulfill({ status: 503, json: { error: { code: 'ADMIN_DATABASE_UNAVAILABLE' } } }));
    await page.getByRole('button', { name: 'Xem chi tiết đơn ' + publicCode }).click();
    await expect(page.getByText('Không thể tải chi tiết. Đóng và mở lại để thử lại.', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Đóng chi tiết đơn hàng' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }, 'TEST_ONLY');
  await step('TEST_ONLY recent list search and all filter tabs', async () => {
    const search = page.getByPlaceholder('Tìm theo mã đơn, khách hàng, tên sản phẩm...');
    await search.fill('no-matching-order');
    await expect(page.getByRole('button', { name: 'Xem chi tiết đơn ' + publicCode })).toHaveCount(0);
    await search.fill('');
    await expect(page.getByRole('button', { name: 'Xem chi tiết đơn ' + publicCode })).toBeVisible();
    for (const name of ['Cần chú ý', 'Cần đối soát', 'Đã giao', 'Đang mua', 'Chờ thanh toán', 'Đã hoàn tiền', 'Tất cả']) {
      await page.getByRole('button', { name, exact: true }).click();
    }
    await expect(page.getByRole('button', { name: 'Xem chi tiết đơn ' + publicCode })).toBeVisible();
  }, 'TEST_ONLY');
} catch {
  process.exitCode = 1;
} finally {
  await qa.close();
  await db.close();
}

import { expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { isolatedStack } from './isolated-stack.mjs';
import { startQa } from './harness.mjs';

const db = await isolatedStack();
const qa = await startQa('orders-isolated-db');
const { page, step } = qa;
try {
  const customer = randomUUID();
  await db.pool.query('INSERT INTO customers(id,telegram_user_id) VALUES($1,$2)', [customer, String(Date.now())]);
  for (let i = 0; i < 31; i++) {
    await db.pool.query("INSERT INTO orders(public_code,customer_id,quantity,sale_price_snapshot_vnd,product_title_snapshot,created_at) VALUES($1,$2,1,$3,$4,now()-($5::int*interval '1 minute'))", ['QA-' + i, customer, (i + 1) * 1000, 'QA order ' + randomUUID(), i]);
  }
  await step('real auth and orders pagination from isolated DB', async () => {
    await qa.login();
    await page.getByRole('link', { name: 'Đơn hàng', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Xem chi tiết đơn QA-0', exact: true })).toBeVisible();
    await qa.screenshot('orders-before');
  }, 'TEST_ONLY');
  await step('amount sorting applies before server pagination', async () => {
    await page.getByRole('button', { name: 'Số tiền', exact: true }).click();
    await expect(page.locator('tbody tr').first()).toContainText('QA-30');
    await page.getByRole('button', { name: 'Số tiền', exact: true }).click();
    await expect(page.locator('tbody tr').first()).toContainText('QA-0');
  }, 'TEST_ONLY');
  await step('keyboard sorting and pagination retain server order', async () => {
    await page.getByRole('button', { name: 'Thời gian', exact: true }).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('tbody tr').first()).toContainText('QA-0');
    await page.getByRole('button', { name: 'Trang sau', exact: true }).click();
    await expect(page.locator('tbody tr').first()).toContainText('QA-25');
    await expect(page.getByRole('button', { name: 'Trang sau', exact: true })).toBeDisabled();
    await page.getByRole('button', { name: 'Trang trước', exact: true }).click();
    await expect(page.locator('tbody tr').first()).toContainText('QA-0');
  }, 'TEST_ONLY');
  await step('server search and drawer data use the actual contract', async () => {
    await page.getByPlaceholder('Tìm theo mã đơn, khách hàng, tên sản phẩm...').fill('QA-30');
    const opener = page.getByRole('button', { name: 'Xem chi tiết đơn QA-30', exact: true });
    await opener.click();
    const dialog = page.getByRole('dialog', { name: 'Chi tiết đơn hàng', exact: true });
    await expect(dialog.getByRole('button', { name: 'Đóng chi tiết đơn hàng' })).toBeFocused();
    for (let i = 0; i < 20; i++) {
      await page.keyboard.press('Tab');
      await expect.poll(() => dialog.evaluate(element => element.contains(document.activeElement))).toBe(true);
    }
    for (let i = 0; i < 20; i++) {
      await page.keyboard.press('Shift+Tab');
      await expect.poll(() => dialog.evaluate(element => element.contains(document.activeElement))).toBe(true);
    }
    await expect(page.getByText('Chưa có sự kiện xử lý', { exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: /Mở Vận hành đơn/ }).first()).toBeVisible();
    await expect(page.getByText('Thử giao lại', { exact: true })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(opener).toBeFocused();
    await page.getByPlaceholder('Tìm theo mã đơn, khách hàng, tên sản phẩm...').fill('');
    await qa.settle();
  }, 'TEST_ONLY');
  await step('status select and tabs stay synchronized and clear filters', async () => {
    await page.getByRole('button', { name: 'Đã giao', exact: true }).click();
    await expect(page.getByRole('combobox')).toHaveValue('DELIVERED');
    await expect(page.getByText('Không tìm thấy đơn hàng', { exact: true })).toBeVisible();
    await page.getByRole('combobox').selectOption('ALL');
    await expect(page.getByRole('button', { name: 'Xem chi tiết đơn QA-0', exact: true })).toBeVisible();
    await page.getByRole('combobox').selectOption('PENDING_PAYMENT');
    await expect(page.getByRole('button', { name: 'Chờ thanh toán', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await page.reload();
    await expect(page.getByRole('button', { name: 'Xem chi tiết đơn QA-0', exact: true })).toBeVisible();
  }, 'TEST_ONLY');
  await step('refresh failure is visible and retry restores orders', async () => {
    await page.route('**/api/admin/orders?*', route => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'ADMIN_READ_FAILED' } }) }));
    await page.getByRole('button', { name: 'Làm mới', exact: true }).click();
    await expect(page.getByText('Không thể tải danh sách đơn hàng', { exact: true })).toBeVisible();
    await page.unroute('**/api/admin/orders?*');
    await page.getByRole('button', { name: /Thử lại/ }).click();
    await expect(page.getByRole('button', { name: 'Xem chi tiết đơn QA-0', exact: true })).toBeVisible();
    await qa.settle();
    const count = qa.report.network.length;
    await page.waitForTimeout(2000);
    expect(qa.report.network.length).toBe(count);
    await qa.screenshot('orders-after');
  }, 'TEST_ONLY');
  await step('exact public-code deep links survive refresh and reject partial matches', async () => {
    await page.goto(qa.origin + '/orders?order=QA-3');
    const dialog = page.getByRole('dialog', { name: 'Chi tiết đơn hàng', exact: true });
    await expect(dialog.getByText('QA-3', { exact: true })).toBeVisible();
    await expect(dialog.getByText('QA-30', { exact: true })).toHaveCount(0);
    await page.reload();
    await expect(dialog.getByText('QA-3', { exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await page.goto(qa.origin + '/orders?order=QA-30&orderId=malformed');
    await expect(dialog.getByText('QA-30', { exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await page.goto(qa.origin + '/orders?order=QA-');
    await expect(page.getByText(/Không tìm thấy đơn hàng "QA-" trong hệ thống/)).toBeVisible();
    await expect(dialog).toHaveCount(0);
  }, 'TEST_ONLY');
} catch {
  process.exitCode = 1;
} finally {
  await qa.close();
  await db.close();
}

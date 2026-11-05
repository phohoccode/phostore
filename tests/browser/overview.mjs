import { expect } from '@playwright/test';
import { startQa } from './harness.mjs';

const qa = await startQa('overview');
const { page, origin, report, step } = qa;
try {
  await step('real owner login and overview cold load', async () => {
    await qa.login();
    await expect(page.getByRole('heading', { name: 'Bảng điều khiển Vận hành' })).toBeVisible();
    await expect(page.getByText('Giá vốn ước tính', { exact: true })).toBeVisible();
    await expect(page.getByText('Lợi nhuận gộp ước tính', { exact: true })).toBeVisible();
    await qa.screenshot('overview-after');
  });
  await step('refresh reads actual financial and integration contracts', async () => {
    const dataPromise = page.waitForResponse(r => r.url() === origin + '/api/admin/overview' && r.status() === 200);
    const paymentPromise = page.waitForResponse(r => r.url() === origin + '/api/admin/payments/health' && r.status() === 200);
    await page.getByRole('button', { name: 'Làm mới', exact: true }).click();
    const dto = (await (await dataPromise).json()).data;
    const health = (await (await paymentPromise).json()).data;
    await expect(page.getByRole('button', { name: 'Làm mới', exact: true })).toBeEnabled();
    expect(dto.estimatedGrossProfitVnd).toBe(dto.estimatedSupplierCostVnd === null ? null : dto.paidAmountVnd.live - dto.estimatedSupplierCostVnd);
    await expect(page.getByText(health.mode === 'TEST' ? 'Kiểm thử' : 'Đã tắt', { exact: true })).toBeVisible();
    await qa.settle();
    expect(report.network.filter(r => r.action === 'refresh reads actual financial and integration contracts')).toHaveLength(4);
  });
  await step('TEST_ONLY API failure displays error and retry recovers', async () => {
    await page.route('**/api/admin/overview', route => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'ADMIN_DATABASE_UNAVAILABLE' } }) }));
    await page.getByRole('button', { name: 'Làm mới', exact: true }).click();
    await expect(page.getByText('Không thể tải dữ liệu tổng quan', { exact: true })).toBeVisible();
    await expect(page.getByText('Giá vốn ước tính', { exact: true })).toHaveCount(0);
    await qa.screenshot('overview-error');
    await page.unroute('**/api/admin/overview');
    await page.getByRole('button', { name: /Thử lại/ }).click();
    await expect(page.getByText('Giá vốn ước tính', { exact: true })).toBeVisible();
  }, 'TEST_ONLY');
  await step('idle does not refetch', async () => {
    const count = report.network.length;
    await page.waitForTimeout(3000);
    expect(report.network.length).toBe(count);
  });
  await step('notifications open and close', async () => {
    await page.getByRole('button', { name: 'Thông báo xử lý' }).click();
    await expect(page.getByText(/Thông báo cần chú ý/)).toBeVisible();
    await page.getByRole('button', { name: 'Thông báo xử lý' }).click();
    await expect(page.getByText(/Thông báo cần chú ý/)).toHaveCount(0);
  });
  await step('global search navigates and browser back recovers', async () => {
    const search = page.getByRole('textbox', { name: 'Tìm nhanh mã đơn, khách hàng... (nhấn Enter)' });
    await search.fill('QA-NOT-A-REAL-ORDER');
    await search.press('Enter');
    await expect(page).toHaveURL(/\/orders\?search=QA-NOT-A-REAL-ORDER$/);
    await qa.settle();
    await page.goBack();
    await expect(page).toHaveURL(origin + '/');
  });
  await step('settings and orders links, reload and mobile', async () => {
    await page.getByRole('link', { name: 'Xem cài đặt vận hành' }).click();
    await expect(page).toHaveURL(origin + '/settings');
    await qa.settle();
    await page.goBack();
    await page.getByRole('link', { name: 'Xem toàn bộ đơn' }).click();
    await expect(page).toHaveURL(origin + '/orders');
    await qa.settle();
    await page.goBack();
    await expect(page.getByText('Giá vốn ước tính', { exact: true })).toBeVisible();
    await qa.settle();
    await page.reload();
    await expect(page.getByText('Giá vốn ước tính', { exact: true })).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    await qa.screenshot('overview-mobile');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
} catch {
  process.exitCode = 1;
} finally {
  await qa.close();
}

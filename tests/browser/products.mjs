import { expect } from '@playwright/test';
import { startQa } from './harness.mjs';

const qa = await startQa('products');
const { page, step, report } = qa;
try {
  await step('real owner login', () => qa.login());
  await step('products real catalog and summary', async () => {
    await page.getByRole('link', { name: 'Sản phẩm', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Kho Hàng & Bảng Giá Bán Lẻ' })).toBeVisible();
    await expect(page.getByPlaceholder('Tìm theo tên sản phẩm, gói dịch vụ...')).toBeVisible();
    await qa.settle();
    await qa.screenshot('products-before');
  });
  await step('search debounces and empty filters recover', async () => {
    const input = page.getByPlaceholder('Tìm theo tên sản phẩm, gói dịch vụ...');
    await input.fill('QA-');
    await input.fill('QA-NO-MATCH');
    await expect(page.getByText('Không tìm thấy sản phẩm', { exact: true })).toBeVisible();
    await expect(input).toBeVisible();
    await qa.settle();
    expect(report.network.filter(r => r.action === 'search debounces and empty filters recover' && r.url.includes('catalog/products?')).length).toBe(1);
    await page.getByRole('button', { name: 'Xóa toàn bộ bộ lọc', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Đặt giá', exact: true }).first()).toBeVisible();
  });
  await step('all status tabs and sort options', async () => {
    for (const name of ['Đang bán', 'Tạm ẩn', 'Hết hàng', 'Chưa đặt giá', 'Cần chú ý', 'Tất cả']) {
      await page.getByRole('button', { name: new RegExp('^' + name + ' ') }).click();
      await qa.settle();
    }
    for (const value of ['price_desc', 'price_asc', 'profit_desc', 'stock_desc', 'default']) {
      await page.getByRole('combobox').nth(1).selectOption(value);
      await qa.settle();
    }
  });
  await step('category and pagination', async () => {
    const category = page.getByRole('combobox').nth(0);
    const options = await category.locator('option').evaluateAll(nodes => nodes.map(node => node.value));
    for (const value of options.slice(1)) {
      await category.selectOption(value);
      await qa.settle();
    }
    await category.selectOption('ALL');
    await qa.settle();
    const next = page.getByRole('button', { name: 'Sau', exact: true });
    if (await next.count() && await next.isEnabled()) {
      await next.click();
      await qa.settle();
      await page.getByRole('button', { name: 'Trước', exact: true }).click();
      await qa.settle();
    }
  });
  await step('TEST_ONLY rejected save must not show success', async () => {
    await page.getByRole('button', { name: 'Đặt giá', exact: true }).first().click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.locator('#custom-title-input').fill('QA rejected edit');
    await page.route('**/api/admin/catalog/products/*', route => route.request().method() === 'PATCH' ? route.fulfill({ status: 409, json: { error: { code: 'STALE_PRODUCT_VERSION' } } }) : route.continue());
    await page.getByRole('button', { name: /Lưu thay đổi/ }).click();
    await expect(page.getByText('Xung đột phiên bản dữ liệu', { exact: true })).toBeVisible();
    await expect(page.getByText(/Đã chuyển trạng thái sản phẩm sang Chưa đặt giá/)).toHaveCount(0);
    await qa.screenshot('products-conflict');
    await page.getByRole('button', { name: 'Đóng form chỉnh sửa' }).click();
    await page.getByRole('button', { name: 'Hủy thay đổi', exact: true }).click();
    await page.unroute('**/api/admin/catalog/products/*');
  }, 'TEST_ONLY');
  await step('real supplier catalog sync completes and survives reload', async () => {
    const responsePromise = page.waitForResponse(r => r.request().method() === 'POST' && r.url().endsWith('/api/admin/catalog/sync-runs'));
    await page.getByRole('button', { name: 'Đồng bộ từ SumiStore', exact: true }).click();
    expect((await responsePromise).status()).toBe(200);
    await expect(page.getByText(/Đồng bộ danh mục thành công/)).toBeVisible({ timeout: 75000 });
    await qa.settle();
    await qa.screenshot('products-synced');
    await page.reload();
    await expect(page.getByPlaceholder('Tìm theo tên sản phẩm, gói dịch vụ...')).toBeVisible();
    await qa.settle();
  });
} catch {
  process.exitCode = 1;
} finally {
  await qa.close();
}

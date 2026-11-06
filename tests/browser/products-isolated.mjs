import { expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { CatalogSync } from '../../packages/catalog/src/sync.ts';
import { isolatedStack } from './isolated-stack.mjs';
import { startQa } from './harness.mjs';

const db = await isolatedStack();
const tag = randomUUID();
const source = {
  async products(query) {
    return { page: query.page ?? 1, limit: query.limit ?? 25, total: 1, products: [{ externalId: tag, title: 'QA ' + tag, description: 'Disposable product', categoryId: tag, categoryName: 'QA category', costVnd: 10000, stockCount: 5, stockStatus: 'IN_STOCK', active: true }] };
  },
  async categories() { return [{ externalId: tag, name: 'QA category' }]; },
  async balance() { return 100000; },
};
const sync = new CatalogSync(db.pool, source, { batchSize: 25, maxPages: 2, timeoutMs: 5000, lowBalanceVnd: 10000, maxMissingBps: 6000 });
await sync.start({ kind: 'FULL' }, 'qa:factory');
await sync.drain();
const qa = await startQa('products-isolated-db');
const { page, step } = qa;
try {
  await step('real login on isolated stack', async () => {
    await qa.login();
    await page.getByRole('link', { name: 'Sản phẩm', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Đặt giá', exact: true }).first()).toBeVisible();
  }, 'TEST_ONLY');
  await step('save price title and description persists through API and DB', async () => {
    await page.getByRole('button', { name: 'Đặt giá', exact: true }).first().click();
    await page.locator('#sale-price-input').fill('20000');
    await page.locator('#custom-title-input').fill('QA first saved title');
    await page.locator('#desc-input').fill('QA saved description');
    await page.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator('[data-toast="success"]')).toContainText('Đã lưu thay đổi sản phẩm');
    await expect(page.getByText('QA first saved title', { exact: true }).first()).toBeVisible();
    const row = (await db.pool.query('SELECT display_name,display_description,sale_price_vnd,version FROM store_products')).rows[0];
    expect(row.display_name).toBe('QA first saved title');
    expect(row.display_description).toBe('QA saved description');
    expect(Number(row.sale_price_vnd)).toBe(20000);
    expect(row.version).toBe(2);
  }, 'TEST_ONLY');
  await step('second save uses returned version and survives reload', async () => {
    await page.getByRole('button', { name: 'Sửa giá', exact: true }).first().click();
    await page.locator('#sale-price-input').fill('25000');
    await page.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.reload();
    await page.getByRole('button', { name: 'Sửa giá', exact: true }).first().click();
    await expect(page.locator('#sale-price-input')).toHaveValue('25.000');
    expect(Number((await db.pool.query('SELECT sale_price_vnd FROM store_products')).rows[0].sale_price_vnd)).toBe(25000);
    await page.getByRole('button', { name: 'Đóng form chỉnh sửa' }).click();
  }, 'TEST_ONLY');
  await step('publish and unpublish persist without stale version', async () => {
    await page.getByTitle('Bật bán trên bot', { exact: true }).first().click();
    await expect(page.locator('[data-toast="success"]').filter({ hasText: 'Đã bật bán sản phẩm' })).toHaveCount(1);
    await expect(page.getByTitle('Tạm ẩn gói khỏi bot', { exact: true }).first()).toBeVisible();
    expect((await db.pool.query('SELECT sellable FROM store_products')).rows[0].sellable).toBe(true);
    await page.getByTitle('Tạm ẩn gói khỏi bot', { exact: true }).first().click();
    await expect(page.locator('[data-toast="success"]').filter({ hasText: 'Đã ngừng bán sản phẩm' })).toHaveCount(1);
    await expect(page.getByTitle('Bật bán trên bot', { exact: true }).first()).toBeVisible();
    expect((await db.pool.query('SELECT sellable FROM store_products')).rows[0].sellable).toBe(false);
    await qa.screenshot('products-persisted');
  }, 'TEST_ONLY');
  await step('real API conflict reloads current version without success feedback', async () => {
    await page.getByRole('button', { name: 'Sửa giá', exact: true }).first().click();
    await page.locator('#custom-title-input').fill('QA stale attempt');
    await db.pool.query("UPDATE store_products SET display_name='QA concurrent edit',version=version+1");
    await page.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
    await expect(page.getByText('Xung đột phiên bản dữ liệu', { exact: true })).toBeVisible();
    await expect(page.getByText(/Đã cập nhật giá bán thành công:/)).toHaveCount(0);
    expect((await db.pool.query('SELECT display_name FROM store_products')).rows[0].display_name).toBe('QA concurrent edit');
    await page.getByRole('button', { name: 'Tải lại dữ liệu mới nhất để so sánh' }).click();
    await expect(page.locator('#custom-title-input')).toHaveValue('QA concurrent edit');
    await page.locator('#custom-title-input').fill('QA conflict resolved');
    await page.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect((await db.pool.query('SELECT display_name FROM store_products')).rows[0].display_name).toBe('QA conflict resolved');
  }, 'TEST_ONLY');
  await step('drawer validation restore and discard controls', async () => {
    await page.getByRole('button', { name: 'Sửa giá', exact: true }).first().click();
    await page.locator('#custom-title-input').fill('');
    await page.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
    await expect(page.getByText('Vui lòng nhập tên sản phẩm.', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Khôi phục', exact: true }).click();
    await expect(page.locator('#custom-title-input')).toHaveValue('QA conflict resolved');
    await page.locator('#desc-input').fill('discard this change');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Tiếp tục sửa', exact: true }).click();
    await page.getByRole('button', { name: 'Hủy bỏ', exact: true }).click();
    await page.getByRole('button', { name: 'Hủy thay đổi', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect((await db.pool.query('SELECT display_description FROM store_products')).rows[0].display_description).toBe('QA saved description');
  }, 'TEST_ONLY');
} catch {
  process.exitCode = 1;
} finally {
  await qa.close();
  await db.close();
}

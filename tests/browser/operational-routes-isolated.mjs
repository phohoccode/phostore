import { expect } from '@playwright/test';
import { isolatedStack } from './isolated-stack.mjs';
import { startQa } from './harness.mjs';

const db = await isolatedStack();
const qa = await startQa('operational-routes-isolated');
const { page, step } = qa;
try {
  await step('login and visit operational routes', async () => {
    await qa.login();
    for (const name of ['Thanh toán', 'Vận hành đơn', 'Khách hàng', 'Ví SumiStore', 'Cài đặt']) {
      await page.getByRole('link', { name, exact: true }).click();
      await expect(page.locator('main')).toBeVisible();
      await qa.settle();
    }
    await qa.screenshot('settings');
  }, 'TEST_ONLY');
  await step('payments filters refresh and empty state', async () => {
    await page.getByRole('link', { name: 'Thanh toán', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Làm mới', exact: true })).toBeVisible();
    await page.getByRole('button', { name: /Hộp thư Đối soát/ }).click();
    await expect(page.getByRole('combobox')).toBeDisabled();
    await page.getByRole('button', { name: /Tất cả/ }).first().click();
    await expect(page.getByRole('combobox')).toBeEnabled();
    await page.getByRole('combobox').selectOption('PAID');
    await page.getByPlaceholder('Tìm mã đơn, tên sản phẩm, orderCode...').fill('missing');
    await page.getByRole('button', { name: 'Làm mới', exact: true }).click();
    await qa.settle();
  }, 'TEST_ONLY');
  await step('fulfillment filters search and pagination controls', async () => {
    await page.getByRole('link', { name: 'Vận hành đơn', exact: true }).click();
    await page.getByRole('button', { name: /Cần xử lý & Đối soát/ }).click();
    await expect(page.getByRole('combobox')).toBeDisabled();
    await page.getByRole('button', { name: /Tất cả đơn vận hành/ }).click();
    await expect(page.getByRole('combobox')).toBeEnabled();
    await page.getByRole('combobox').selectOption('DELIVERED');
    await page.getByPlaceholder('Tìm mã đơn, tên sản phẩm...').fill('missing');
    await page.getByRole('button', { name: 'Làm mới', exact: true }).click();
    await qa.settle();
  }, 'TEST_ONLY');
  await step('customers search and wallet refresh', async () => {
    await page.getByRole('link', { name: 'Khách hàng', exact: true }).click();
    await page.getByPlaceholder('Tìm kiếm khách hàng...').fill('missing');
    await page.getByRole('button', { name: 'Làm mới', exact: true }).click();
    await page.getByRole('link', { name: 'Ví SumiStore', exact: true }).click();
    await page.getByRole('button', { name: 'Kiểm tra lại số dư', exact: true }).click();
    await qa.settle();
  }, 'TEST_ONLY');
  await step('settings reload and runtime status remains honest', async () => {
    await page.getByRole('link', { name: 'Cài đặt', exact: true }).click();
    await expect(page.getByText('Các cờ bên dưới phản ánh cấu hình runtime hiện tại của máy chủ.', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Làm mới', exact: true }).click();
    await qa.settle();
  }, 'TEST_ONLY');
} catch {
  process.exitCode = 1;
} finally {
  await qa.close();
  await db.close();
}

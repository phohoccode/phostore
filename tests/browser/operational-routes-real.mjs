import { expect } from '@playwright/test';
import { startQa } from './harness.mjs';

const qa = await startQa('operational-routes-real');
const { page, step } = qa;
try {
  await step('real login and sequential route navigation', async () => {
    await qa.login();
    await page.waitForTimeout(500);
    for (const name of ['Thanh toán', 'Vận hành đơn', 'Khách hàng', 'Ví SumiStore', 'Cài đặt']) {
      await page.getByRole('link', { name, exact: true }).click();
      await expect(page.locator('main')).toBeVisible();
      await qa.settle();
    }
    await qa.screenshot('settings-real');
  });
  await step('real payments controls and recovery', async () => {
    await page.getByRole('link', { name: 'Thanh toán', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Làm mới', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Hộp thư Đối soát' }).click();
    await page.getByRole('combobox').selectOption('PAID');
    await page.getByPlaceholder('Tìm mã đơn, tên sản phẩm...').fill('');
    await page.getByRole('button', { name: 'Làm mới', exact: true }).click();
    await qa.settle();
  });
  await step('real fulfillment controls and recovery', async () => {
    await page.getByRole('link', { name: 'Vận hành đơn', exact: true }).click();
    await page.getByRole('combobox').selectOption('DELIVERED');
    await page.getByPlaceholder('Tìm mã đơn, tên sản phẩm...').fill('');
    await page.getByRole('button', { name: 'Làm mới', exact: true }).click();
    await qa.settle();
  });
  await step('real customers wallet settings controls', async () => {
    await page.getByRole('link', { name: 'Khách hàng', exact: true }).click();
    await page.getByPlaceholder('Tìm kiếm khách hàng...').fill('');
    const customerRow = page.locator('tbody tr').first();
    if (await customerRow.count() && await customerRow.isVisible()) {
      await customerRow.click();
      await expect(page.getByRole('dialog', { name: 'Chi tiết khách hàng' })).toBeVisible();
      await page.getByRole('button', { name: 'Đóng chi tiết khách hàng' }).first().click();
    }
    await page.getByRole('button', { name: 'Làm mới', exact: true }).click();
    await page.getByRole('link', { name: 'Ví SumiStore', exact: true }).click();
    await page.getByRole('button', { name: 'Kiểm tra lại số dư', exact: true }).click();
    await page.getByRole('link', { name: 'Cài đặt', exact: true }).click();
    const toggle = page.getByRole('switch', { name: 'Bật tắt bảo trì bán hàng' });
    const before = await toggle.getAttribute('aria-checked');
    await toggle.click();
    await page.getByRole('button', { name: 'Lưu cấu hình', exact: true }).click();
    await expect(page.getByRole('status')).toHaveText('Đã lưu cấu hình.');
    await page.reload();
    await expect(toggle).toHaveAttribute('aria-checked', before === 'true' ? 'false' : 'true');
    await page.getByRole('button', { name: 'Làm mới', exact: true }).click();
    await qa.settle();
  });
} catch {
  process.exitCode = 1;
} finally {
  await qa.close();
}

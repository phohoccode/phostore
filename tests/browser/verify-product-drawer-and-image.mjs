import { chromium, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { writeFile, unlink } from 'node:fs/promises';
import path from 'node:path';

const require = createRequire(new URL('../../packages/config/package.json', import.meta.url));
require('dotenv').config({ path: process.env.ENV_FILE || '.env' });

const origin = process.env.QA_ORIGIN || 'http://localhost:3000';
const artifactDir = 'C:/Users/Pho/.gemini/antigravity/brain/9a515b42-7feb-48bf-8c25-117eab1617fd';

async function run() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  page.on('response', async (res) => {
    if (res.url().includes('website-image')) {
      console.log('INTERCEPTED RESPONSE:', res.status(), await res.text().catch((e) => e.message));
    }
  });

  try {
    console.log('1. Admin login via /admin/login...');
    await page.goto(`${origin}/admin/login`);
    await page.locator('#email').fill(process.env.ADMIN_BOOTSTRAP_EMAIL.trim());
    await page.locator('#password').fill(process.env.ADMIN_BOOTSTRAP_PASSWORD);
    
    const loginResponse = page.waitForResponse(
      (res) => res.url().includes('/api/admin/auth/login') && res.request().method() === 'POST',
      { timeout: 30000 }
    );
    await page.getByRole('button', { name: 'Đăng nhập hệ thống', exact: true }).click();
    const loginRes = await loginResponse;
    console.log('Login response status:', loginRes.status());
    await page.waitForURL((url) => url.pathname.startsWith('/admin'), { timeout: 30000 });

    console.log('2. Navigate to /admin/products via sidebar link...');
    await page.getByRole('link', { name: 'Sản phẩm', exact: true }).click();
    await expect(page.getByRole('heading', { name: /Kho Hàng & Bảng Giá/i })).toBeVisible();

    // Click edit/price button
    await page.waitForTimeout(1000);
    const editBtn = page.getByRole('button', { name: 'Sửa giá', exact: true }).first();
    await expect(editBtn).toBeVisible({ timeout: 10000 });
    console.log('Clicking Sửa giá button...');
    await editBtn.click();
    await page.waitForTimeout(1000);
    console.log('Current dialog count:', await page.getByRole('dialog').count());

    // Wait for drawer dialog
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText('ẢNH SẢN PHẨM TRÊN WEBSITE')).toBeVisible();
    await expect(dialog.getByText('Chỉ hiển thị Website')).toBeVisible();

    // Verify textarea for description
    const descTextarea = page.locator('#desc-input');
    await expect(descTextarea).toBeVisible();
    const tagName = await descTextarea.evaluate((el) => el.tagName.toLowerCase());
    console.log('Description tag name:', tagName);
    expect(tagName).toBe('textarea');

    // Fill markdown into description
    const markdownContent = `# 📋 Hướng dẫn sử dụng & Chính sách
- Bản quyền chính hãng 100%
- Bảo hành trong suốt thời gian sử dụng
- Hỗ trợ kỹ thuật 24/7 trực tiếp qua Telegram`;
    await descTextarea.fill(markdownContent);

    // Take screenshot of drawer with updated textarea
    await page.screenshot({
      path: path.join(artifactDir, 'admin-drawer-with-textarea.png'),
    });
    console.log('Saved admin-drawer-with-textarea.png');

    console.log('3. Upload product website image...');
    const samplePng = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEUlEQVR4nGPojvn2H4QZYAwAYxYLceTQbAAAAAAASUVORK5CYII=',
      'base64'
    );
    const tmpFilePath = path.resolve('.qa-artifacts/temp-test-image.png');
    await writeFile(tmpFilePath, samplePng);

    try {
      const fileInput = page.locator('input[type="file"]');
      const uploadPromise = page.waitForResponse(
        (res) => res.url().includes('/website-image') && res.request().method() === 'PUT'
      );
      await fileInput.setInputFiles(tmpFilePath);
      const res = await uploadPromise;
      console.log('Upload response status:', res.status());
      expect(res.status()).toBe(200);

      // Verify action buttons appear
      await expect(page.getByRole('button', { name: 'Thay ảnh' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Xóa ảnh' })).toBeVisible();

      // Screenshot drawer with uploaded image
      await page.screenshot({
        path: path.join(artifactDir, 'admin-drawer-uploaded.png'),
      });
      console.log('Saved admin-drawer-uploaded.png');

      // Save changes (title, price, description) to verify version concurrency works!
      console.log('4. Save drawer changes...');
      const saveResponsePromise = page.waitForResponse(
        (res) => res.url().includes('/api/admin/catalog/products/') && res.request().method() === 'PATCH'
      );
      await page.getByRole('button', { name: 'Lưu thay đổi' }).click();
      const saveRes = await saveResponsePromise;
      console.log('Save product response status:', saveRes.status());
      expect(saveRes.status()).toBe(200);
      await expect(page.getByRole('dialog')).toHaveCount(0);
    } finally {
      await unlink(tmpFilePath).catch(() => {});
    }

    console.log('5. Verify customer website /products...');
    await page.goto(`${origin}/products`);
    await page.waitForLoadState('networkidle');
    await page.screenshot({
      path: path.join(artifactDir, 'customer-products-with-image.png'),
      fullPage: false,
    });
    console.log('Saved customer-products-with-image.png');

    console.log('6. Open drawer again to test delete image and verify inline confirm...');
    await page.goto(`${origin}/admin/products`);
    await expect(page.locator('tbody tr')).not.toHaveCount(0);
    const editBtnAgain = page.locator('tbody tr').first().getByRole('button', { name: /Sửa giá|Đặt giá/ });
    await editBtnAgain.click();
    await expect(page.getByRole('dialog')).toBeVisible();

    await expect(page.getByRole('button', { name: 'Xóa ảnh' })).toBeVisible();
    await page.getByRole('button', { name: 'Xóa ảnh' }).click();

    // Verify inline confirmation
    await expect(page.getByText('Xác nhận gỡ ảnh này khỏi Website?')).toBeVisible();

    const deletePromise = page.waitForResponse(
      (res) => res.url().includes('/website-image') && res.request().method() === 'DELETE'
    );
    await page.getByRole('button', { name: 'Gỡ ảnh' }).click();
    const delRes = await deletePromise;
    console.log('Delete image response status:', delRes.status());
    expect(delRes.status()).toBe(200);

    // Verify empty dropzone reappears
    await expect(page.getByText('Kéo thả hoặc')).toBeVisible();

    await page.screenshot({
      path: path.join(artifactDir, 'admin-drawer-deleted-image.png'),
    });
    console.log('Saved admin-drawer-deleted-image.png');

    console.log('ALL VERIFICATIONS COMPLETED SUCCESSFULLY!');
  } finally {
    await context.close();
    await browser.close();
  }
}

run().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});

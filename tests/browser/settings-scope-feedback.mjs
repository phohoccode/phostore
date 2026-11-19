import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { mkdir } from 'node:fs/promises';
import { chromium, expect } from '@playwright/test';
import { isolatedTestDatabase } from '../../packages/database/src/testing.ts';
import { createAdminSessionManager, PostgresAdminSessionStore } from '../../packages/admin-server/src/session.ts';

// Test-only session in an isolated local schema. Every browser API is mocked.
// No real settings, supplier purchases, or production sessions are modified.
const db = await isolatedTestDatabase();
const adminRequire = createRequire(new URL('../../apps/admin/package.json', import.meta.url));
const origin = 'http://localhost:3100';
let server;
let browser;
try {
  const subject = randomUUID();
  const key = randomBytes(32);
  const sessions = createAdminSessionManager({
    store: new PostgresAdminSessionStore(db.pool), encryptionKey: key, secureCookie: false,
  });
  const session = await sessions.establish({
    subject, role: 'OWNER', accessToken: 'fixture-access', refreshToken: 'fixture-refresh',
    expiresAt: Date.now() + 3600000,
  });
  const database = new URL(process.env.TEST_DATABASE_URL || process.env.DATABASE_URL);
  database.searchParams.set('options', `-c search_path=${db.schema},public`);
  server = spawn(process.execPath, [adminRequire.resolve('next/dist/bin/next'), 'dev', '-p', '3100'], {
    cwd: fileURLToPath(new URL('../../apps/admin/', import.meta.url)),
    env: {
      ...process.env, NODE_ENV: 'development', DATABASE_URL: database.toString(),
      ADMIN_SESSION_ENCRYPTION_KEY_BASE64: key.toString('base64'),
      ADMIN_SESSION_COOKIE_NAME: 'sumistore_admin_sid', ADMIN_BUILD_DIR: '.next-qa',
      PURCHASE_RUNTIME_MODE: 'disabled', PAYMENT_RUNTIME_MODE: 'disabled',
    },
    windowsHide: true, stdio: 'ignore',
  });
  let ready = false;
  for (let attempt = 0; attempt < 100; attempt++) {
    if (server.exitCode !== null) throw new Error('TEST_SERVER_EXITED');
    try {
      await fetch(origin + '/icon.svg', { signal: AbortSignal.timeout(1000) });
      ready = true;
      break;
    } catch { await new Promise((resolve) => setTimeout(resolve, 500)); }
  }
  assert.ok(ready, 'local settings test server must start');
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await context.addCookies([{ name: 'sumistore_admin_sid', value: session.sessionId, url: origin }]);
  const page = await context.newPage();
  const pageErrors = [];
  const apiPaths = [];
  const patches = [];
  let rejectSave = false;
  let values = {
    integrationMode: 'live', salesMaintenance: false, paymentRuntimeMode: 'live',
    purchaseRuntimeMode: 'live', botPollingEnabled: true, catalogSyncIntervalSeconds: 300,
    supplierDataMaxAgeSeconds: 600,
    catalogScheduler: { status: 'IDLE', lastHeartbeatAt: new Date().toISOString(), nextRunAt: null, lastError: null, appliedIntervalSeconds: 300 },
  };
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    apiPaths.push(path);
    const reply = (data, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
    if (path === '/api/admin/auth/session') return reply({ data: {
      authenticated: true, csrfToken: session.csrfToken,
      user: { subject, role: 'OWNER', email: 'settings@example.test' },
    } });
    if (path === '/api/admin/settings') {
      if (route.request().method() === 'PATCH') {
        const patch = route.request().postDataJSON();
        patches.push(patch);
        if (rejectSave) return reply({ error: { code: 'INTERNAL_ERROR' } }, 500);
        values = {
          ...values, salesMaintenance: patch.salesMaintenance,
          ...(patch.paymentEnabled === undefined ? {} : { paymentRuntimeMode: patch.paymentEnabled ? 'live' : 'disabled' }),
          ...(patch.purchaseEnabled === undefined ? {} : { purchaseRuntimeMode: patch.purchaseEnabled ? 'live' : 'disabled' }),
          ...(patch.botPollingEnabled === undefined ? {} : { botPollingEnabled: patch.botPollingEnabled }),
          ...(patch.catalogSyncIntervalSeconds === undefined ? {} : { catalogSyncIntervalSeconds: patch.catalogSyncIntervalSeconds }),
        };
      }
      return reply({ data: { available: true, values, updatedAt: new Date().toISOString() } });
    }
    if (/\/catalog\/suppliers\/.*\/health$/.test(path)) return reply({ data: { sales: {
      supplierId: path.includes('sumistore') ? 'sumistore' : 'canboso',
      enabled: true, runtimePurchaseEnabled: true, enabledOfferCount: 5,
    } } });
    if (path === '/api/admin/badges') return reply({ data: {
      attentionCount: 0, paymentReviewCount: 0, fulfillmentAttentionCount: 0, isLowBalance: false,
    } });
    return reply({ data: {} });
  });
  await page.goto(origin + '/admin/settings');
  const payment = page.getByRole('switch', { name: 'Bật tắt thanh toán trực tuyến', exact: true });
  try {
    await expect(payment).toBeEnabled({ timeout: 15000 });
  } catch (error) {
    console.error(JSON.stringify({ pageErrors, apiPaths, url: page.url() }));
    throw error;
  }
  await expect(page.getByRole('switch')).toHaveCount(6);
  await expect(page.getByText('Nhận đơn trên Telegram', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Bot + Website', { exact: true })).toHaveCount(6);
  await expect(page.getByText('Chỉ Bot Telegram', { exact: true })).toBeVisible();
  const toast = page.locator('[data-toast]');
  const clearToast = async () => {
    await toast.getByRole('button', { name: 'Đóng thông báo' }).click();
    await expect(toast).toHaveCount(0);
  };
  await payment.click();
  await expect(page.locator('[data-toast="warning"]')).toContainText('Khởi động lại API và Bot');
  assert.deepEqual(patches.at(-1), { salesMaintenance: false, paymentEnabled: false });
  await clearToast();
  const purchase = page.getByRole('switch', { name: 'Bật tắt nhập hàng khi có đơn', exact: true });
  await purchase.click();
  await expect(page.locator('[data-toast="warning"]')).toContainText('API, Bot và Worker');
  assert.deepEqual(patches.at(-1), { salesMaintenance: false, purchaseEnabled: false });
  await clearToast();
  const polling = page.getByRole('switch', { name: 'Bật tắt nhận tin nhắn Telegram', exact: true });
  await polling.click();
  await expect(page.locator('[data-toast="success"]')).toBeVisible();
  assert.deepEqual(patches.at(-1), { salesMaintenance: false, botPollingEnabled: false });
  await clearToast();
  await page.getByRole('switch', { name: 'Bật tắt tạm dừng nhận đơn', exact: true }).click();
  await expect(page.locator('[data-toast="success"]')).toBeVisible();
  assert.deepEqual(patches.at(-1), { salesMaintenance: true });
  await clearToast();
  await page.getByRole('combobox', { name: 'Tần suất cập nhật SumiStore' }).selectOption('0');
  await expect(page.locator('[data-toast="success"]')).toBeVisible();
  assert.deepEqual(patches.at(-1), { salesMaintenance: true, catalogSyncIntervalSeconds: 0 });
  await clearToast();
  rejectSave = true;
  await payment.click();
  await expect(page.locator('[data-toast="error"]')).toBeVisible();
  await expect(payment).toHaveAttribute('aria-checked', 'false');
  await clearToast();
  await mkdir('.qa-artifacts/settings-scope', { recursive: true });
  await page.screenshot({ path: '.qa-artifacts/settings-scope/desktop.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  for (const control of await page.getByRole('switch').all()) {
    const box = await control.boundingBox();
    assert.ok(box && box.x >= 0 && box.x + box.width <= 390, 'mobile switches must not be clipped');
  }
  const interval = page.getByRole('combobox', { name: 'Tần suất cập nhật SumiStore' });
  const intervalBox = await interval.boundingBox();
  assert.ok(intervalBox && intervalBox.x >= 0 && intervalBox.x + intervalBox.width <= 390, 'mobile interval selector must not be clipped');
  await page.screenshot({ path: '.qa-artifacts/settings-scope/mobile.png', fullPage: true });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'mobile settings must not overflow');
  assert.deepEqual(pageErrors, []);
  console.log('PASS: settings scope, unique switches, minimal patches, restart feedback, failure rollback, mobile layout');
} finally {
  await browser?.close();
  if (server?.exitCode === null) {
    if (process.platform === 'win32') execFileSync('taskkill', ['/PID', String(server.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
    else server.kill('SIGTERM');
  }
  await db.close();
}

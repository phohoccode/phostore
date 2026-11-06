import { chromium, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const require = createRequire(new URL('../../packages/config/package.json', import.meta.url));
require('dotenv').config({ path: process.env.ENV_FILE || '.env' });
const origin = 'http://localhost:3000';
const dir = path.resolve('.qa-artifacts/sequential-route-qa/auth');
await mkdir(dir, { recursive: true });
const report = { route: '/login', actions: [], network: [], console: [], pages: [] };
const pending = new Set();
const browser = await chromium.launch({
  channel: 'chrome',
  headless: process.env.QA_HEADED !== 'true',
});
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
context.setDefaultTimeout(15000);
context.setDefaultNavigationTimeout(30000);
let action = 'startup';
let failed = false;

function safeUrl(raw) {
  const url = new URL(raw);
  if (url.origin !== origin) return '[external]';
  for (const key of [...url.searchParams.keys()]) {
    const value = url.searchParams.get(key);
    if (!['page', 'limit'].includes(key) || !/^\d+$/.test(value))
      url.searchParams.set(key, '[redacted]');
  }
  return url.pathname + url.search;
}

async function observe(page) {
  page.on('console', (message) => {
    if (['error', 'warning'].includes(message.type()))
      report.console.push({ action, type: message.type() });
  });
  page.on('pageerror', () => report.console.push({ action, type: 'pageerror' }));
  page.on('requestfailed', (req) =>
    report.network.push({ action, method: req.method(), url: safeUrl(req.url()), failed: true }),
  );
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  const initiators = new Map();
  cdp.on('Network.requestWillBeSent', (e) => initiators.set(e.request.url, e.initiator.type));
  page.on('response', (response) => {
    const req = response.request();
    if (!req.url().startsWith(`${origin}/api/admin/`)) return;
    const entry = {
      action,
      method: req.method(),
      url: safeUrl(req.url()),
      status: response.status(),
      initiator: initiators.get(req.url()) || 'unknown',
    };
    const work = (async () => {
      await Promise.race([
        response.finished(),
        new Promise((resolve) => setTimeout(resolve, 3000)),
      ]);
      entry.requestId = response.headers()['x-request-id'] || null;
      entry.durationMs = req.timing().responseEnd;
      if (response.status() >= 400 || !new URL(req.url()).pathname.startsWith('/api/admin/auth/')) {
        const body = await response.json().catch(() => null);
        if (/^[A-Z0-9_]+$/.test(body?.error?.code || '')) entry.errorCode = body.error.code;
      }
      report.network.push(entry);
    })().catch(() => {
      entry.captureIncomplete = true;
      report.network.push(entry);
    });
    pending.add(work);
    work.finally(() => pending.delete(work));
  });
}

async function step(name, run) {
  action = name;
  console.log(JSON.stringify({ running: name }));
  const before = report.network.length;
  try {
    await run();
    await Promise.race([
      Promise.all([...pending]),
      new Promise((resolve) => setTimeout(resolve, 5000)),
    ]);
    report.actions.push({ name, status: 'PASS', requests: report.network.length - before });
  } catch (error) {
    // Assertions may contain credentials or page contents: never serialize their errors.
    report.actions.push({
      name,
      status: 'FAIL',
      location: error.stack
        ?.split('\n')
        .filter((line) => line.includes('auth.mjs:'))
        .map((line) => line.match(/auth\.mjs:\d+:\d+/)?.[0]),
      requests: report.network.length - before,
    });
    failed = true;
    throw new Error('QA_ACTION_FAILED');
  }
}

try {
  const page = await context.newPage();
  await observe(page);
  await step('cold login and empty validation', async () => {
    await page.goto(`${origin}/login`);
    await expect(page.locator('#email')).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Đăng nhập hệ thống', exact: true }),
    ).toBeDisabled();
    await page.screenshot({ path: path.join(dir, 'login-empty.png') });
  });
  await step('help dialog close and Escape', async () => {
    await page.waitForTimeout(500);
    await page.getByRole('button', { name: 'Cần trợ giúp?' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.locator('[role="dialog"] button[aria-label="Đóng cửa sổ hỗ trợ"]').click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.getByRole('button', { name: 'Cần trợ giúp?' }).click();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.getByRole('button', { name: 'Cần trợ giúp?' }).click();
    await page.getByRole('button', { name: 'Đã hiểu', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });
  await step('invalid email and password visibility', async () => {
    await page.locator('#email').fill('invalid-email');
    await page.locator('#password').fill('qa-invalid-input');
    await page.getByRole('button', { name: 'Hiện mật khẩu', exact: true }).click();
    await expect(page.locator('#password')).toHaveAttribute('type', 'text');
    await page.getByRole('button', { name: 'Ẩn mật khẩu', exact: true }).click();
    await expect(page.locator('#password')).toHaveAttribute('type', 'password');
    await page.getByRole('button', { name: 'Đăng nhập hệ thống', exact: true }).click();
    expect(await page.locator('#email').evaluate((el) => el.validity.typeMismatch)).toBe(true);
  });
  for (const remember of [false, true]) {
    await step(`real login persistence=${remember} and safe redirect`, async () => {
      await page.goto(`${origin}/login?redirect=${encodeURIComponent('https://example.org')}`);
      await page.locator('#email').fill(process.env.ADMIN_BOOTSTRAP_EMAIL.trim());
      await page.locator('#password').fill(process.env.ADMIN_BOOTSTRAP_PASSWORD);
      const checkbox = page.getByRole('checkbox');
      if ((await checkbox.isChecked()) !== remember) {
        await checkbox.focus();
        await page.keyboard.press('Space');
      }
      await expect(checkbox).toBeChecked({ checked: remember });
      const responsePromise = page.waitForResponse(
        (r) => r.url() === `${origin}/api/admin/auth/login`,
      );
      await page.getByRole('button', { name: 'Đăng nhập hệ thống', exact: true }).click();
      const response = await responsePromise;
      expect(response.status()).toBe(200);
      await expect(page).toHaveURL(`${origin}/`);
      await expect(
        page.getByRole('button', { name: 'OW Chủ cửa hàng Chủ cửa hàng', exact: true }),
      ).toBeVisible();
      const cookies = (await context.cookies()).filter((c) =>
        c.name.startsWith('sumistore_admin_'),
      );
      expect(cookies.length).toBe(2);
      for (const cookie of cookies) {
        expect(cookie.httpOnly).toBe(true);
        expect(cookie.sameSite).toBe('Lax');
        expect(cookie.expires > 0).toBe(remember);
      }
      expect(await page.evaluate(() => document.cookie.includes('sumistore_admin'))).toBe(false);
      expect(await page.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0);
    });
    await step(`reload and second tab persistence=${remember}`, async () => {
      await page.reload();
      await expect(
        page.getByRole('button', { name: 'OW Chủ cửa hàng Chủ cửa hàng', exact: true }),
      ).toBeVisible();
      const other = await context.newPage();
      await observe(other);
      await other.goto(`${origin}/`);
      await expect(
        other.getByRole('button', { name: 'OW Chủ cửa hàng Chủ cửa hàng', exact: true }),
      ).toBeVisible();
      await other.close();
      await page.screenshot({ path: path.join(dir, `authenticated-${remember}.png`) });
    });
    if (!remember) {
      await step(
        'TEST_ONLY session outage preserves cookie and recovers through real API',
        async () => {
          await page.route('**/api/admin/auth/session', (route) =>
            route.fulfill({
              status: 503,
              contentType: 'application/json',
              body: JSON.stringify({ error: { code: 'AUTH_DATABASE_UNAVAILABLE' } }),
            }),
          );
          await page.reload();
          await expect(
            page.getByRole('heading', { name: 'Không thể kiểm tra phiên đăng nhập' }),
          ).toBeVisible();
          await expect(page).toHaveURL(`${origin}/`);
          expect(
            (await context.cookies()).filter((c) => c.name.startsWith('sumistore_admin_')).length,
          ).toBe(2);
          await page.unroute('**/api/admin/auth/session');
          await page.getByRole('button', { name: 'Thử lại kết nối' }).click();
          await expect(
            page.getByRole('button', { name: 'OW Chủ cửa hàng Chủ cửa hàng', exact: true }),
          ).toBeVisible();
        },
      );
      await step('TEST_ONLY failed logout retains authenticated UI and offers retry', async () => {
        await page.route('**/api/admin/auth/logout', (route) =>
          route.fulfill({
            status: 503,
            contentType: 'application/json',
            body: JSON.stringify({ error: { code: 'AUTH_DATABASE_UNAVAILABLE' } }),
          }),
        );
        await page
          .getByRole('button', { name: 'OW Chủ cửa hàng Chủ cửa hàng', exact: true })
          .click();
        await page.getByRole('button', { name: 'Đăng xuất' }).click();
        await expect(
          page.getByText('Chưa thể đăng xuất. Vui lòng thử lại.', { exact: true }),
        ).toBeVisible();
        await expect(page).toHaveURL(`${origin}/`);
        await page.unroute('**/api/admin/auth/logout');
        await page
          .getByRole('button', { name: 'OW Chủ cửa hàng Chủ cửa hàng', exact: true })
          .click();
      });
    }
    await step(`logout persistence=${remember}`, async () => {
      await page.getByRole('button', { name: 'OW Chủ cửa hàng Chủ cửa hàng', exact: true }).click();
      await page.getByRole('button', { name: 'Đăng xuất' }).click();
      await expect(page).toHaveURL(
        new RegExp(`${origin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/login(?:\\?redirect=%2F)?$`),
      );
      const cookies = (await context.cookies()).filter((c) =>
        c.name.startsWith('sumistore_admin_'),
      );
      expect(cookies.length).toBe(0);
      await page.goto(`${origin}/`);
      await expect(page).toHaveURL(/\/login/);
    });
  }
} catch {
  failed = true;
} finally {
  await Promise.race([
    Promise.all([...pending]),
    new Promise((resolve) => setTimeout(resolve, 5000)),
  ]);
  await context.close();
  await browser.close();
  report.status = failed ? 'FAIL' : 'PASS_ACTIONS_ONLY';
  await writeFile(path.join(dir, 'evidence.json'), JSON.stringify(report, null, 2));
  console.log(
    JSON.stringify({
      status: report.status,
      actions: report.actions,
      evidence: '.qa-artifacts/sequential-route-qa/auth/evidence.json',
    }),
  );
  if (failed) process.exitCode = 1;
}

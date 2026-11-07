import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { chromium } from '@playwright/test';
import { createRuntimePool } from '../../packages/database/dist/pool.js';

const require = createRequire(new URL('../../packages/config/package.json', import.meta.url));
require('dotenv').config({ path: process.env.ENV_FILE || '.env' });
const origin = 'http://localhost:3000';
const dir = '.qa-artifacts/p14';
await mkdir(dir, { recursive: true });
const report = {
  source: 'REAL_CANONICAL_DATABASE_NO_INTERCEPTS',
  steps: [],
  network: [],
  pageErrors: 0,
};
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await context.newPage();
page.setDefaultTimeout(30000);
page.on('pageerror', () => report.pageErrors++);
page.on('response', (response) => {
  const url = new URL(response.url());
  if (url.origin === origin && url.pathname.startsWith('/api/admin/'))
    report.network.push({
      path: url.pathname.replace(/\/customers\/[^/]+$/, '/customers/:id'),
      status: response.status(),
    });
});
const pool = createRuntimePool();
async function step(name, run) {
  try {
    await run();
    report.steps.push({ name, status: 'PASS' });
  } catch {
    report.steps.push({ name, status: 'FAIL' });
    throw new Error('P14_QA_ACTION_FAILED');
  }
}
let failed = false;
try {
  await step('anonymous BFF rejects customer access', async () => {
    assert.equal((await context.request.get(origin + '/api/admin/customers')).status(), 401);
  });
  await step('real Owner login', async () => {
    await page.goto(origin + '/login');
    await page.locator('#email').fill(process.env.ADMIN_BOOTSTRAP_EMAIL.trim());
    await page.locator('#password').fill(process.env.ADMIN_BOOTSTRAP_PASSWORD);
    const response = page.waitForResponse((r) => r.url() === origin + '/api/admin/auth/login');
    await page.locator('button[type="submit"]').click();
    assert.equal((await response).status(), 200);
    await page.waitForURL(origin + '/');
    const session = await context.request.get(origin + '/api/admin/auth/session');
    assert.equal((await session.json()).data.user.role, 'OWNER');
  });
  let customer;
  await step('customer list matches canonical DB and preserves masking/metrics', async () => {
    const pending = page.waitForResponse(
      (r) => new URL(r.url()).pathname === '/api/admin/customers' && r.status() === 200,
    );
    await page.locator('a[href="/customers"]').click();
    const response = await pending;
    const data = (await response.json()).data;
    assert.ok(data.items.length > 0);
    customer = data.items[0];
    const row = (await pool.query('SELECT * FROM customers WHERE id=$1', [customer.customerRef]))
      .rows[0];
    const counts = (
      await pool.query(
        `SELECT count(*)::int n,count(*) FILTER(WHERE payment_state='PAID')::int paid,
      COALESCE(sum(COALESCE(total_snapshot_vnd,sale_price_snapshot_vnd::numeric*quantity)) FILTER(WHERE payment_state='PAID' AND payment_mode='LIVE'),0)::text spent
      FROM orders WHERE customer_id=$1`,
        [customer.customerRef],
      )
    ).rows[0];
    assert.equal(customer.orderCount, counts.n);
    assert.equal(customer.paidOrderCount, counts.paid);
    assert.equal(customer.liveSpendVnd, Number(counts.spent));
    const telegram = row.telegram_user_id;
    const mask =
      telegram.length <= 4
        ? '*'.repeat(telegram.length)
        : telegram.slice(0, 2) + '*'.repeat(Math.max(2, telegram.length - 4)) + telegram.slice(-2);
    assert.equal(customer.telegramIdMasked, mask);
    assert.ok(!JSON.stringify(data).includes(telegram));
    assert.equal(customer.username, row.telegram_username ? '@' + row.telegram_username : null);
    const name = [row.telegram_first_name, row.telegram_last_name].filter(Boolean).join(' ');
    assert.equal(
      customer.displayName,
      name || customer.username || `Khách hàng #${customer.customerRef.slice(0, 8)}`,
    );
    assert.equal(
      customer.identityState,
      row.telegram_profile_updated_at ? 'RECORDED' : 'NOT_COLLECTED',
    );
    await page.getByRole('cell', { name: customer.displayName, exact: false }).first().waitFor();
    await page.getByText('Đăng nhập thành công', { exact: true }).waitFor({ state: 'hidden' });
    report.metrics = {
      customersOnPage: data.items.length,
      orders: counts.n,
      paid: counts.paid,
      liveSpendVnd: Number(counts.spent),
      profileObserved: !!row.telegram_profile_updated_at,
    };
    await page.screenshot({
      path: dir + '/customers-real.png',
      fullPage: true,
      mask: [page.locator('tbody tr td:first-child')],
    });
  });
  await step('drawer fields and recent orders match list', async () => {
    const pending = page.waitForResponse(
      (r) => new URL(r.url()).pathname === '/api/admin/customers/' + customer.customerRef,
    );
    await page.locator('tbody tr').first().click();
    const response = await pending;
    assert.equal(response.status(), 200);
    const detail = (await response.json()).data;
    for (const field of [
      'displayName',
      'username',
      'telegramIdMasked',
      'identityState',
      'orderCount',
      'paidOrderCount',
      'liveSpendVnd',
    ])
      assert.equal(detail[field], customer[field]);
    const drawer = page.getByRole('dialog', { name: 'Chi tiết khách hàng' });
    await drawer.getByText(customer.telegramIdMasked, { exact: true }).waitFor();
    await drawer.getByText(customer.displayName, { exact: true }).waitFor();
    if (customer.username) await drawer.getByText(customer.username, { exact: true }).waitFor();
    if (customer.identityState === 'NOT_COLLECTED')
      await drawer.getByText('Chưa có tên Telegram', { exact: true }).waitFor();
    await drawer.getByText('Bảo vệ định danh người mua', { exact: true }).waitFor();
    await page.screenshot({
      path: dir + '/drawer-real.png',
      fullPage: true,
      mask: [
        page.locator('tbody tr td:first-child'),
        drawer.getByText(customer.displayName, { exact: true }),
        ...(customer.username ? [drawer.getByText(customer.username, { exact: true })] : []),
      ],
    });
    await drawer.getByRole('button', { name: 'Đóng chi tiết khách hàng' }).click();
  });
  await step('real range, missing detail and refresh/reload have no request storm', async () => {
    const range = await context.request.get(
      origin + '/api/admin/customers?from=2000-01-01&to=2001-01-01',
    );
    assert.equal(range.status(), 200);
    assert.equal((await range.json()).data.total, 0);
    assert.equal(
      (await context.request.get(origin + '/api/admin/customers/' + randomUUID())).status(),
      404,
    );
    let pending = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/admin/customers');
    await page.locator('button').filter({ hasText: 'Làm mới' }).click();
    assert.equal((await pending).status(), 200);
    pending = page.waitForResponse(
      (r) => new URL(r.url()).pathname === '/api/admin/customers' && r.status() === 200,
    );
    await page.reload();
    await pending;
    await page.locator('button').filter({ hasText: 'Làm mới' }).waitFor();
    await page.waitForTimeout(1500);
    const before = report.network.length;
    await page.waitForTimeout(2000);
    assert.equal(report.network.length, before);
    assert.ok(report.network.filter((r) => r.path === '/api/admin/customers').length <= 6);
    assert.equal(report.network.filter((r) => r.status === 401).length, 0);
    assert.equal(report.pageErrors, 0);
  });
} catch {
  failed = true;
} finally {
  await pool.end();
  await browser.close();
  report.status = failed ? 'FAIL' : 'PASS';
  await writeFile(dir + '/browser-real.json', JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report));
  if (failed) process.exitCode = 1;
}

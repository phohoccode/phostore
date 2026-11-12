// Client behavior QA only. All /api/admin requests use isolated browser fixtures;
// this does not verify real Auth, BFF, Supabase or provider latency.
import assert from 'node:assert/strict';
import { chromium, expect } from '@playwright/test';
import { writeFile, mkdir, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const origin = process.env.QA_ORIGIN || 'http://127.0.0.1:3190';
assert.equal(origin, 'http://127.0.0.1:3190', 'Use the isolated performance Admin server');
const now = new Date().toISOString();
const product = {
  id: '00000000-0000-4000-8000-000000000001',
  title: 'Fixture product',
  description: 'Fixture description',
  categoryId: null,
  categoryName: 'Fixture category',
  salePriceVnd: 25000,
  supplierCostVnd: 10000,
  availableStock: 8,
  stockStatus: 'IN_STOCK',
  status: 'ACTIVE',
  isPublished: true,
  effectiveSellable: true,
  lastSyncedAt: now,
  updatedAt: now,
  version: 1,
  sortOrder: 0,
  marginVnd: 15000,
  marginBps: 6000,
  minimumMarginBps: 1000,
  warnings: [],
  supplier: { externalId: 'fixture', title: 'Fixture', description: null, active: true },
};
const report = {
  scope: 'production Next client; intercepted API fixtures; no external I/O',
  at: now,
  scenarios: [],
  unexpected: [],
};
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function scenario(name, run, sessionStatus = 200) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  const stats = {
    sessionCalls: 0,
    productCalls: [],
    pollCalls: {},
    pollInFlight: 0,
    maxPollInFlight: 0,
    syncPosts: 0,
    clientErrors: 0,
    pollAborted: 0,
  };
  page.on('pageerror', () => stats.clientErrors++);
  page.on('requestfailed', (req) => {
    if (/\/catalog\/sync-runs\//.test(req.url()) && req.failure()?.errorText === 'net::ERR_ABORTED')
      stats.pollAborted++;
  });
  let sessionSettled = false;
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) {
      if (['data:', 'blob:'].includes(url.protocol)) return route.continue();
      // The production layout references Google Fonts; return an empty fixture
      // response so this run proves client behavior without external I/O.
      if (['fonts.googleapis.com', 'fonts.gstatic.com'].includes(url.hostname))
        return route.fulfill({ status: 200, contentType: 'text/css', body: '' });
      report.unexpected.push('external-request');
      return route.abort();
    }
    if (!url.pathname.startsWith('/api/admin/')) return route.continue();
    const send = (data, status = 200) =>
      route.fulfill({
        status,
        contentType: 'application/json',
        body: JSON.stringify(
          status === 200
            ? { data, requestId: 'isolated-browser-fixture' }
            : { error: { code: status === 401 ? 'AUTH_REQUIRED' : 'BACKEND_UNAVAILABLE' } },
        ),
      });
    const path = url.pathname.slice('/api/admin'.length);
    if (path === '/auth/session') {
      stats.sessionCalls++;
      await pause(300);
      sessionSettled = true;
      return send(
        {
          authenticated: true,
          user: { subject: 'fixture', email: 'fixture@example.invalid', role: 'OWNER' },
          csrfToken: 'fixture-csrf',
        },
        sessionStatus,
      );
    }
    if (path === '/catalog/products') {
      stats.productCalls.push({
        search: url.searchParams.get('search'),
        whileSessionLoading: !sessionSettled,
      });
      if (!sessionSettled) return send(null, 401);
      return send({ items: [product], total: 1, page: 1, limit: 25 });
    }
    if (path === '/catalog/products/stats')
      return send({
        total: 1,
        active: 1,
        disabled: 0,
        inStock: 1,
        outOfStock: 0,
        unpriced: 0,
        attention: 0,
      });
    if (path === '/catalog/categories') return send([]);
    if (path === '/catalog/health')
      return send({
        botHealth: 'ONLINE',
        supplierHealth: 'ONLINE',
        lastSuccessfulSyncAt: now,
        latestRun: null,
      });
    if (path === '/badges') {
      if (!sessionSettled) return send(null, 401);
      return send({
        attentionCount: 0,
        paymentReviewCount: 0,
        fulfillmentAttentionCount: 0,
        isLowBalance: false,
      });
    }
    if (path === '/customers') return send({ items: [], total: 0, page: 1, limit: 25 });
    if (path === '/catalog/sync-runs' && route.request().method() === 'POST') {
      stats.syncPosts++;
      return send({ id: `fixture-run-${stats.syncPosts}`, status: 'RUNNING' });
    }
    const match = path.match(/^\/catalog\/sync-runs\/(fixture-run-\d+)$/);
    if (match) {
      const id = match[1];
      const call = (stats.pollCalls[id] = (stats.pollCalls[id] || 0) + 1);
      stats.pollInFlight++;
      stats.maxPollInFlight = Math.max(stats.maxPollInFlight, stats.pollInFlight);
      try {
        await pause(call === 1 ? 2500 : 150);
        return await send({
          id,
          kind: 'FULL',
          status: call === 1 ? 'RUNNING' : 'SUCCEEDED',
          pages: 6,
          productsSeen: 527,
          categoriesSeen: 111,
          productsWritten: call === 1 ? 0 : 527,
          startedAt: now,
          completedAt: call === 1 ? null : now,
          unavailableCount: 0,
          errorCode: null,
          durationMs: call === 1 ? null : 4000,
        });
      } finally {
        stats.pollInFlight--;
      }
    }
    report.unexpected.push(path);
    return send(null, 503);
  });
  try {
    await run(page, stats);
    assert.equal(stats.clientErrors, 0, 'No browser runtime errors');
    report.scenarios.push({ name, status: 'PASS', ...stats });
  } catch (error) {
    report.scenarios.push({ name, status: 'FAIL', ...stats });
    throw error;
  } finally {
    await context.close();
  }
}

try {
  await scenario(
    'bootstrap race, debounce, serial polling, terminal stop and unmount abort',
    async (page, stats) => {
      await page.goto(origin + '/products');
      await expect(
        page.getByRole('table').getByText('Fixture product', { exact: true }),
      ).toBeVisible();
      assert.equal(stats.sessionCalls, 1);
      const initial = stats.productCalls.length;
      await page.waitForTimeout(1200);
      assert.equal(stats.productCalls.length, initial, 'No repeated list refetch while idle');
      const search = page.getByPlaceholder('Tìm theo tên sản phẩm, gói dịch vụ...');
      await search.pressSequentially('GPT', { delay: 60 });
      await expect.poll(() => stats.productCalls.filter((c) => c.search).length).toBe(1);
      assert.equal(stats.productCalls.at(-1).search, 'GPT');
      await page.waitForTimeout(700);
      assert.equal(stats.productCalls.filter((c) => c.search).length, 1);
      const sync = page.getByRole('button', { name: 'Đồng bộ từ SumiStore', exact: true });
      await sync.click();
      await expect.poll(() => stats.pollCalls['fixture-run-1'] || 0, { timeout: 10000 }).toBe(2);
      await expect(sync).toBeEnabled();
      await page.waitForTimeout(2200);
      assert.equal(stats.pollCalls['fixture-run-1'], 2, 'Polling stops at terminal status');
      assert.equal(stats.maxPollInFlight, 1, 'Slow responses never overlap polling');
      assert.equal(stats.syncPosts, 1);
      await sync.click();
      await expect.poll(() => stats.pollCalls['fixture-run-2'] || 0).toBe(1);
      await page.locator('a[href="/customers"]').first().click();
      await expect(page).toHaveURL(origin + '/customers');
      await page.waitForTimeout(5000);
      assert.equal(stats.pollCalls['fixture-run-2'], 1, 'Unmount stops subsequent polls');
      assert.ok(stats.pollAborted >= 1, 'Unmount aborts the pending HTTP read');
      assert.equal(stats.sessionCalls, 1, 'Client route changes do not re-probe session');
    },
  );
  await scenario(
    'session backend error stays actionable without login loop',
    async (page, stats) => {
      await page.goto(origin + '/products');
      await expect(
        page.getByText('Không thể kiểm tra phiên đăng nhập', { exact: true }),
      ).toBeVisible();
      await page.waitForTimeout(1500);
      assert.equal(new URL(page.url()).pathname, '/products');
      assert.equal(stats.sessionCalls, 1);
    },
    503,
  );
  await scenario(
    'unauthenticated session redirects once without repeated session fetches',
    async (page, stats) => {
      await page.goto(origin + '/products');
      await expect(page).toHaveURL(/\/login\?redirect=/);
      await page.waitForTimeout(1500);
      assert.equal(stats.sessionCalls, 1);
    },
    401,
  );
  assert.deepEqual(report.unexpected, []);
  report.status = 'PASS';
} catch (error) {
  report.status = 'FAIL';
  process.exitCode = 1;
  console.error(error);
} finally {
  await browser.close();
  report.buildId = (await readFile('apps/admin/.next-performance/BUILD_ID', 'utf8')).trim();
  report.productsSourceHash = createHash('sha256')
    .update(await readFile('apps/admin/src/app/products/page.tsx'))
    .digest('hex');
  await mkdir('docs/performance/evidence', { recursive: true });
  await writeFile(
    'docs/performance/evidence/admin-browser.json',
    JSON.stringify(report, null, 2) + '\n',
  );
  console.log(JSON.stringify(report));
}

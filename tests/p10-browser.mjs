// Isolated browser integration: real Bot entities + Next UI/BFF + PostgreSQL.
// Telegram update/API and supplier are intercepted; no live messages or purchases.
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { createCipheriv, createHash, randomBytes, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { chromium } from '@playwright/test';
import {
  CustomerIdentityRepository,
  isolatedTestDatabase,
} from '../packages/database/dist/index.js';
import { localDatabaseUrl } from '../packages/database/dist/pool.js';
import { loadEnvFile } from '../packages/config/dist/index.js';
import { CustomerRepository, CustomerOrderAccess } from '../packages/customer/dist/index.js';
import { isolatedLivePaidFixture, syntheticOptions } from '../packages/fulfillment/dist/testing.js';
import { FulfillmentEngine } from '../packages/fulfillment/dist/index.js';
import { createBot } from '../apps/bot/dist/bot.js';
import { createApi } from '../apps/api/dist/server.js';

assert.ok(
  existsSync('apps/admin/src/app/customer/orders/open/page.tsx'),
  'Gemini landing page is required',
);
assert.ok(
  existsSync('apps/admin/src/app/customer/orders/[publicCode]/page.tsx'),
  'Gemini detail page is required',
);
loadEnvFile();
// Validate the loopback-only test target before creating the isolated schema.
const testDatabaseUrl = localDatabaseUrl();
process.env.NODE_ENV = 'test';
process.env.PURCHASE_RUNTIME_MODE = 'live';
const origin = 'https://shop.example.com';
const local = 'http://127.0.0.1:3317';
const key = randomBytes(32).toString('base64');
const sessionKey = randomBytes(32);
const db = await isolatedTestDatabase();
let server, browser;
let api;
let serverLog = '';
let supplierPosts = 0;
const browserRequests = [];
const network = [];
let idleRequests;
try {
  // Create a genuine encrypted Customer Auth session for a different customer.
  // Only the provider transport is replaced; Next reads the real DB session.
  const identities = new CustomerIdentityRepository(db.pool);
  const subject = randomUUID();
  const webIdentity = await identities.provisionSupabaseIdentity({
    subject,
    email: 'browser-link@example.test',
    verified: true,
  });
  const webSid = randomBytes(32).toString('base64url');
  const webCsrf = randomBytes(32).toString('base64url');
  const bearer = 'synthetic-browser-link-bearer';
  const hash = (value) => createHash('sha256').update(value).digest('hex');
  const encrypt = (value) => {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', sessionKey, iv);
    const body = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    return [iv, cipher.getAuthTag(), body].map((part) => part.toString('base64url')).join('.');
  };
  await identities.createSession({
    sessionHash: hash(webSid),
    customerId: webIdentity.customerId,
    authSubject: subject,
    accessTokenCiphertext: encrypt(bearer),
    refreshTokenCiphertext: encrypt('synthetic-refresh'),
    csrfTokenHash: hash(webCsrf),
    expiresAt: new Date(Date.now() + 3600_000),
  });
  const fixture = await isolatedLivePaidFixture(db.pool, 2, true, {
    description: 'Dummy browser product',
    usageInstructions: 'Dummy guide',
    warrantyPolicy: 'Dummy policy',
  });
  const engine = new FulfillmentEngine(
    db.pool,
    {
      mode: 'LIVE',
      purchase: async () => {
        supplierPosts++;
        return {
          kind: 'CONFIRMED',
          httpStatus: 200,
          supplierOrderCode: 'DUMMY_BROWSER_RECEIPT',
          items: ['DUMMY_BROWSER_ONE', '{"key":"DUMMY_BROWSER_TWO"}'],
        };
      },
      findHistoricalPurchase: async () => ({ kind: 'NOT_SUPPORTED' }),
    },
    { mode: 'LIVE', sendPrivate: async () => ({ kind: 'SENT', messageId: '101' }) },
    {
      ...syntheticOptions(),
      mode: 'LIVE',
      fixtureTag: 'P08_LIVE',
      currentKeyVersion: 'test_v1',
      keyring: { test_v1: key },
    },
  );
  await engine.purchaseTick();
  await engine.deliveryTick();
  await engine.deliveryTick();
  const access = new CustomerOrderAccess(db.pool, origin);
  const repo = new CustomerRepository(db.pool, {
    callbackSecret: 'dummy-browser-callback-32-characters',
    maxAgeSeconds: 3600,
  });
  const runtime = createBot({
    token: '12345:DUMMY_BROWSER_ONLY',
    pollingEnabled: false,
    updateMode: 'polling',
    repository: repo,
    orderLinks: (owner, codes) => access.issueLinks(owner, codes),
  });
  runtime.bot.botInfo = {
    id: 12345,
    is_bot: true,
    first_name: 'Fixture',
    username: 'fixture_bot',
    can_join_groups: false,
    can_read_all_group_messages: false,
    supports_inline_queries: false,
  };
  let message;
  runtime.bot.api.config.use(async (_prev, method, payload) => {
    assert.equal(method, 'sendMessage');
    message = payload;
    return {
      ok: true,
      result: { message_id: 1, date: 1, chat: { id: 101, type: 'private' }, text: payload.text },
    };
  });
  await runtime.bot.handleUpdate({
    update_id: 10001,
    message: {
      message_id: 1,
      date: 1,
      from: { id: 101, first_name: 'Fixture', is_bot: false },
      chat: { id: 101, type: 'private' },
      text: '/orders',
      entities: [{ type: 'bot_command', offset: 0, length: 7 }],
    },
  });
  const entity = message.entities.find((e) => e.type === 'text_link');
  assert.ok(entity?.url);
  const rawToken = new URL(entity.url).hash.slice(7);
  const dbUrl = new URL(testDatabaseUrl);
  dbUrl.searchParams.set('options', `-c search_path=${db.schema},public`);
  api = createApi({
    databasePool: db.pool,
    verifyCustomer: async (request) =>
      request.headers.authorization === `Bearer ${bearer}`
        ? { customerId: webIdentity.customerId, subject, email: webIdentity.email }
        : null,
    checkDatabase: async () => {
      await db.pool.query('SELECT 1');
    },
  });
  const apiOrigin = await api.listen({ host: '127.0.0.1', port: 0 });
  assert.equal((await fetch(`${apiOrigin}/ready`)).status, 200);
  server = spawn(
    process.execPath,
    ['node_modules/next/dist/bin/next', 'dev', '-p', '3317', '-H', '127.0.0.1'],
    {
      cwd: resolve('apps/admin'),
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...process.env,
        NODE_ENV: 'development',
        APP_ENV: 'test',
        DATABASE_URL: dbUrl.toString(),
        TEST_DATABASE_URL: dbUrl.toString(),
        CUSTOMER_WEB_BASE_URL: `${origin}/return`,
        CUSTOMER_SESSION_ENCRYPTION_KEY_BASE64: sessionKey.toString('base64'),
        INTERNAL_API_BASE_URL: apiOrigin,
        ADMIN_API_ORIGIN: apiOrigin,
        ADMIN_BUILD_DIR: '.next-p10-browser',
        FULFILLMENT_KEYRING_FILE: '',
        FULFILLMENT_ENCRYPTION_KEY_VERSION: 'test_v1',
        FULFILLMENT_ENCRYPTION_KEY_BASE64: key,
        PURCHASE_RUNTIME_MODE: 'disabled',
        BOT_POLLING_ENABLED: 'false',
        ADMIN_BOOTSTRAP_ENABLED: 'false',
      },
    },
  );
  server.stdout.on('data', (b) => {
    serverLog += b.toString();
  });
  server.stderr.on('data', (b) => {
    serverLog += b.toString();
  });
  let ready = false;
  for (let i = 0; i < 90; i++) {
    if (server.exitCode !== null) throw new Error('Isolated Next server exited');
    try {
      const r = await fetch(`${local}/api/customer/session`);
      if (r.status === 200) {
        ready = true;
        break;
      }
    } catch {
      /* bounded startup */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  assert.ok(ready, 'Isolated Next server readiness');
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    acceptDownloads: true,
    serviceWorkers: 'block',
  });
  await context.addCookies([
    {
      name: 'customer_auth_session',
      value: webSid,
      url: origin,
      httpOnly: true,
      secure: true,
      sameSite: 'Lax',
    },
    { name: 'customer_auth_csrf', value: webCsrf, url: origin, secure: true, sameSite: 'Lax' },
  ]);
  const errors = [];
  context.on('page', (page) => page.on('pageerror', (e) => errors.push(e.message)));
  await context.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin) {
      await route.abort();
      return;
    }
    browserRequests.push({ path: url.pathname, referrer: request.headers().referer ?? '' });
    assert.ok(!request.url().includes(rawToken));
    assert.ok(!(request.headers().referer ?? '').includes(rawToken));
    if (url.pathname === '/telegram-fixture') {
      const escape = (s) =>
        s
          .replaceAll('&', '&amp;')
          .replaceAll('<', '&lt;')
          .replaceAll('>', '&gt;')
          .replaceAll('"', '&quot;');
      await route.fulfill({
        contentType: 'text/html; charset=utf-8',
        body: `<h1>Intercepted Telegram fixture</h1><pre>${escape(message.text)}</pre><a href="${escape(entity.url)}">Mở đơn</a>`,
      });
      return;
    }
    const response = await route.fetch({
      url: `${local}${url.pathname}${url.search}`,
      headers: { ...request.headers(), host: new URL(origin).host },
      maxRedirects: 0,
    });
    if (url.pathname.startsWith('/api/customer/')) {
      const body = url.pathname.endsWith('/download')
        ? null
        : await response.json().catch(() => null);
      network.push({
        method: request.method(),
        path: url.pathname.replace(/\/(orders|link-orders)\/[^/]+/, '/$1/[redacted]'),
        status: response.status(),
        ...(body?.error
          ? { error: body.error.code, requestId: body.requestId }
          : body
            ? { dataKeys: Object.keys(body.data || {}) }
            : {}),
      });
    }
    await route.fulfill({ response });
  });
  const page = await context.newPage();
  await page.goto(`${origin}/customer/orders/open`);
  assert.equal(
    await page.evaluate(async () => {
      const response = await fetch('/api/customer/auth/session');
      return (await response.json()).data?.authenticated;
    }),
    true,
    'Unrelated Customer Auth session is active',
  );
  await page.goto(`${origin}/telegram-fixture`);
  await page.getByRole('link', { name: 'Mở đơn', exact: true }).click();
  await page.getByRole('button', { name: /Mở đơn/i }).waitFor({ timeout: 60000 });
  assert.ok(!page.url().includes(rawToken), 'Landing clears fragment');
  assert.equal(
    (
      await db.pool.query(
        'SELECT count(*)::int n FROM customer_order_links WHERE consumed_at IS NOT NULL',
      )
    ).rows[0].n,
    0,
    'GET preview never redeems',
  );
  await page.getByRole('button', { name: /Mở đơn/i }).click();
  await page.waitForURL(`**/customer/orders/${fixture.view.publicCode}`, { timeout: 30000 });
  await page.getByText(fixture.view.publicCode, { exact: false }).first().waitFor();
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    true,
    'Mobile has no horizontal overflow',
  );
  await page.reload();
  await page.getByText(fixture.view.publicCode, { exact: false }).first().waitFor();
  const downloadResponse = page.waitForResponse((r) =>
    new URL(r.url()).pathname.endsWith('/download'),
  );
  const downloadEvent = page.waitForEvent('download');
  downloadEvent.catch(() => {});
  await page.getByRole('button', { name: /Tải.*ZIP|Download/i }).click();
  assert.equal((await downloadResponse).status(), 200, 'ZIP HTTP response');
  const download = await downloadEvent;
  assert.equal(download.suggestedFilename(), `SumiStore_${fixture.view.publicCode}.zip`);
  const chunks = [];
  for await (const chunk of await download.createReadStream()) chunks.push(chunk);
  const zip = Buffer.concat(chunks);
  assert.equal(zip.readUInt32LE(0), 0x04034b50);
  assert.ok(zip.includes(Buffer.from('DUMMY_BROWSER_ONE')));
  assert.equal(supplierPosts, 1);
  // The actual page and ZIP component must exclusively use the link endpoints.
  assert.ok(
    network.some((r) => r.path === '/api/customer/link-orders/[redacted]' && r.status === 200),
  );
  assert.ok(
    network.some(
      (r) => r.path === '/api/customer/link-orders/[redacted]/download' && r.status === 200,
    ),
  );
  assert.ok(!network.some((r) => r.path.startsWith('/api/customer/orders/')));
  // Already-open tabs using the old endpoint keep working with both sessions.
  const compatibility = await page.evaluate(async (code) => {
    const response = await fetch(`/api/customer/orders/${encodeURIComponent(code)}`);
    return { status: response.status, code: (await response.json()).data?.publicCode };
  }, fixture.view.publicCode);
  assert.deepEqual(compatibility, { status: 200, code: fixture.view.publicCode });
  assert.ok(!serverLog.includes(rawToken));
  assert.ok(!serverLog.includes('DUMMY_BROWSER_ONE'));
  assert.ok(!browserRequests.some((r) => r.path.startsWith('/api/admin/')));
  assert.deepEqual(errors, []);
  await mkdir('.qa-artifacts/p10', { recursive: true });
  await page.screenshot({ path: '.qa-artifacts/p10/customer-mobile.png', fullPage: true });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.screenshot({ path: '.qa-artifacts/p10/customer-desktop.png', fullPage: true });
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    true,
    'Desktop has no horizontal overflow',
  );
  const tab = await context.newPage();
  await tab.goto(`${origin}/customer/orders/${fixture.view.publicCode}`);
  await tab.getByText(fixture.view.publicCode, { exact: false }).first().waitFor();
  await tab.close();
  const idleBefore = network.length;
  await page.waitForTimeout(45000);
  idleRequests = network.length - idleBefore;
  assert.equal(idleRequests, 0, '45-second idle has no customer request loop');
  // Real isolated schema outage; shared PostgreSQL and public tables are untouched.
  await db.pool.query(
    'ALTER TABLE customer_order_grants RENAME COLUMN session_hash TO unavailable_session_hash',
  );
  try {
    const down = page.waitForResponse(
      (r) => new URL(r.url()).pathname === `/api/customer/link-orders/${fixture.view.publicCode}`,
    );
    await page.reload();
    assert.equal((await down).status(), 503);
    await page.getByRole('heading', { name: 'Hệ thống tạm thời bận' }).waitFor();
    await mkdir('.qa-artifacts/p10-link-fix', { recursive: true });
    await page.screenshot({ path: '.qa-artifacts/p10-link-fix/schema-outage.png', fullPage: true });
  } finally {
    await db.pool.query(
      'ALTER TABLE customer_order_grants RENAME COLUMN unavailable_session_hash TO session_hash',
    );
  }
  const recovered = page.waitForResponse(
    (r) => new URL(r.url()).pathname === `/api/customer/link-orders/${fixture.view.publicCode}`,
  );
  await page.getByRole('button', { name: 'Thử lại', exact: true }).click();
  assert.equal((await recovered).status(), 200);
  await page.getByText(fixture.view.publicCode, { exact: false }).first().waitFor();
  const pending = await isolatedLivePaidFixture(db.pool, 1, false);
  const pendingLinks = await access.issueLinks('101', [pending.view.publicCode]);
  await page.goto(pendingLinks[pending.view.publicCode]);
  await page.getByRole('button', { name: /Mở đơn/i }).click();
  await page.waitForURL(`**/customer/orders/${pending.view.publicCode}`);
  await page.getByText(pending.view.publicCode, { exact: false }).first().waitFor();
  assert.equal(await page.getByRole('button', { name: /Tải.*ZIP|Download/i }).count(), 0);
  await page.goto(`${origin}/customer/orders/open#token=invalid`);
  const invalid = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/customer/redeem');
  await page.getByRole('button', { name: /Mở đơn/i }).click();
  assert.equal((await invalid).status(), 410);
  await page.getByRole('heading', { name: /Liên kết.*hết hạn/i }).waitFor();
  // A new copied link may only change the fragment in an existing landing tab.
  const replacement = (await access.issueLinks('101', [fixture.view.publicCode]))[
    fixture.view.publicCode
  ];
  await page.goto(replacement);
  await page.getByRole('button', { name: /Mở đơn/i }).click();
  await page.waitForURL(`**/customer/orders/${fixture.view.publicCode}`);
  await page.getByText(fixture.view.publicCode, { exact: false }).first().waitFor();
  await page.goto(entity.url);
  const replay = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/customer/redeem');
  await page.getByRole('button', { name: /Mở đơn/i }).click();
  assert.equal((await replay).status(), 200);
  await page.waitForURL(`**/customer/orders/${fixture.view.publicCode}`);
  await page.getByText(fixture.view.publicCode, { exact: false }).first().waitFor();
  await context.clearCookies();
  const anonymous = page.waitForResponse(
    (r) => new URL(r.url()).pathname === `/api/customer/link-orders/${fixture.view.publicCode}`,
  );
  await page.goto(`${origin}/customer/orders/${fixture.view.publicCode}`);
  assert.equal((await anonymous).status(), 401);
  await page.getByRole('heading', { name: /Phiên.*hết hạn/i }).waitFor();
  assert.equal(await page.getByText(fixture.view.publicCode, { exact: true }).count(), 0);
  assert.equal(supplierPosts, 1);
  assert.deepEqual(errors, []);
  await mkdir('.qa-artifacts/p10-link-fix', { recursive: true });
  await writeFile(
    '.qa-artifacts/p10-link-fix/browser-evidence.json',
    JSON.stringify(
      {
        status: 'PASS',
        runtime: 'Next dev + isolated PostgreSQL + actual Fastify readiness',
        unrelatedCustomerAuthSession: true,
        legacyRouteCompatibility: true,
        idle45SecondsAdditionalRequests: idleRequests,
        pageErrors: errors.length,
        network,
      },
      null,
      2,
    ),
  );
  console.log(
    'PASS isolated browser: intercepted /orders entity click -> real Next redeem -> detail -> reload -> P09 ZIP; mobile/desktop; no Admin redirect, token log or live transaction',
  );
} finally {
  await browser?.close();
  await api?.close();
  if (server && server.exitCode === null) {
    if (process.platform === 'win32') {
      await new Promise((resolve) =>
        spawn('taskkill', ['/PID', String(server.pid), '/T', '/F'], {
          windowsHide: true,
          stdio: 'ignore',
        }).once('exit', resolve),
      );
    } else server.kill();
    await new Promise((resolve) => {
      server.once('exit', resolve);
      setTimeout(resolve, 3000);
    });
  }
  await db.close();
}

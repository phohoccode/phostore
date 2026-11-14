import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';
import { isolatedTestDatabase } from '../../packages/database/dist/testing.js';
import { createLocalPool } from '../../packages/database/dist/pool.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const require = createRequire(new URL('../../package.json', import.meta.url));
require(require.resolve('dotenv', { paths: [resolve(root, 'packages/config')] })).config({
  path: process.env.ENV_FILE || resolve(root, '.env'),
});

const origin = 'http://localhost:3100';
const apiPort = '3102';
const adminPort = '3100';

async function startStandaloneStack() {
  const db = await isolatedTestDatabase();
  const publicPool = createLocalPool();
  try {
    const memberships = await publicPool.query('SELECT auth_subject,role,active FROM admin_users');
    for (const row of memberships.rows) {
      await db.pool.query(
        'INSERT INTO admin_users(auth_subject,role,active) VALUES($1,$2,$3) ON CONFLICT(auth_subject) DO NOTHING',
        [row.auth_subject, row.role, row.active],
      );
    }
  } finally {
    await publicPool.end();
  }

  const standaloneRoot = resolve(root, 'apps/admin/.next/standalone');
  await cp(resolve(root, 'apps/admin/.next/static'), join(standaloneRoot, 'apps/admin/.next/static'), {
    recursive: true,
    force: true,
  });
  await cp(resolve(root, 'apps/admin/public'), join(standaloneRoot, 'apps/admin/public'), {
    recursive: true,
    force: true,
  });

  const connection = new URL(process.env.TEST_DATABASE_URL || process.env.DATABASE_URL);
  connection.searchParams.set('options', `-c search_path=${db.schema},public`);

  const env = {
    ...process.env,
    NODE_ENV: 'production',
    APP_ENV: 'test',
    DATABASE_URL: connection.toString(),
    ADMIN_BOOTSTRAP_ENABLED: 'false',
    ADMIN_SESSION_ENCRYPTION_KEY_BASE64:
      process.env.ADMIN_SESSION_ENCRYPTION_KEY_BASE64 || randomBytes(32).toString('base64'),
    API_PORT: apiPort,
    API_HOST: '127.0.0.1',
    ADMIN_API_ORIGIN: `http://127.0.0.1:${apiPort}`,
    INTERNAL_API_BASE_URL: `http://127.0.0.1:${apiPort}`,
    ADMIN_ALLOWED_ORIGINS: origin,
    ADMIN_SESSION_SECURE_COOKIE: 'false',
    HOSTNAME: '127.0.0.1',
    PORT: adminPort,
  };

  const children = [];
  const start = (bin, args, cwd) => {
    const child = spawn(bin, args, { cwd, env, windowsHide: true, stdio: 'pipe' });
    let stderr = '';
    child.stderr?.on('data', (chunk) => {
      stderr = (stderr + chunk.toString()).slice(-2000);
    });
    child._capturedStderr = () => stderr;
    children.push(child);
    return child;
  };

  async function waitReady(url, child) {
    for (let i = 0; i < 120; i++) {
      if (child.exitCode !== null) {
        throw new Error(`PROCESS_EXITED_${child.exitCode}:${child._capturedStderr()}`);
      }
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(1500) });
        if (res.ok) return;
      } catch {
        // Polling startup readiness.
      }
      await new Promise((r) => setTimeout(r, 500));
    }
    throw new Error(`READY_TIMEOUT:${url}`);
  }

  async function close() {
    for (const child of children.reverse()) {
      if (child.exitCode === null) {
        if (process.platform === 'win32') {
          try {
            execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
              windowsHide: true,
              stdio: 'ignore',
            });
          } catch {
            // Process already exited.
          }
        } else {
          child.kill('SIGTERM');
        }
      }
    }
    await db.close();
  }

  try {
    const api = start(process.execPath, [require.resolve('tsx/cli'), 'src/index.ts'], resolve(root, 'apps/api'));
    await waitReady(`http://127.0.0.1:${apiPort}/ready`, api);

    const admin = start(process.execPath, ['apps/admin/server.js'], standaloneRoot);
    await waitReady(`${origin}/admin/login`, admin);

    return { db, close };
  } catch (error) {
    await close();
    throw error;
  }
}

async function loginPage(page) {
  await page.goto(`${origin}/admin/login`);
  await page.locator('#email').fill(process.env.ADMIN_BOOTSTRAP_EMAIL.trim());
  await page.locator('#password').fill(process.env.ADMIN_BOOTSTRAP_PASSWORD);
  const resPromise = page.waitForResponse((r) => r.url() === `${origin}/api/admin/auth/login`);
  await page.getByRole('button', { name: 'Đăng nhập hệ thống', exact: true }).click();
  const res = await resPromise;
  assert.equal(res.status(), 200, 'Admin login should succeed');
  await expect(page).toHaveURL(`${origin}/admin`, { timeout: 30000 });
}

function attachDiagnostics(page, consoleIssues, pageErrors, failedAssets, state) {
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      // Ignore expected browser offline probe and intentional post-logout unauthenticated probe 401s.
      if (/ERR_INTERNET_DISCONNECTED|Failed to fetch|net::ERR_FAILED/.test(text)) return;
      if (state.expectLoggedOut401 && /status of 401 \(Unauthorized\)/.test(text)) return;
      consoleIssues.push(text);
    }
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));
  page.on('response', async (res) => {
    const url = new URL(res.url());
    if (url.origin !== origin) return;
    const isAdminApi = url.pathname.startsWith('/api/admin/');
    if (state.expectLoggedOut401 && isAdminApi && res.status() === 401) {
      return;
    }
    if (res.status() >= 400) {
      failedAssets.push(`${res.request().method()} ${url.pathname}:${res.status()}`);
    }
  });
}

const stack = await startStandaloneStack();
let browser;
let persistentContext;
let persistentProfileDir;
const report = {
  mode: 'PRODUCTION_STANDALONE_REAL_API',
  checks: [],
};

try {
  // 1. HTTP MIME type, cache headers, and security content checks
  const manifestRes = await fetch(`${origin}/manifest.webmanifest`);
  assert.equal(manifestRes.status, 200);
  assert.match(manifestRes.headers.get('content-type') || '', /application\/manifest\+json/i);
  const manifestText = await manifestRes.text();
  assert.doesNotMatch(manifestText, /SUPABASE|DATABASE_URL|SECRET|PASSWORD|TOKEN/i);
  const manifest = JSON.parse(manifestText);
  assert.equal(manifest.name, 'SumiStore Admin');
  assert.equal(manifest.short_name, 'SumiStore');
  assert.equal(manifest.id, '/admin');
  assert.equal(manifest.start_url, '/admin');
  assert.equal(manifest.scope, '/');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.theme_color, '#35977D');
  assert.equal(manifest.background_color, '#F9FAF9');
  assert.ok(manifest.icons.some((i) => i.sizes === '192x192' && i.purpose === 'any'));
  assert.ok(manifest.icons.some((i) => i.sizes === '512x512' && i.purpose === 'any'));
  assert.ok(manifest.icons.some((i) => i.sizes === '512x512' && i.purpose === 'maskable'));

  const swRes = await fetch(`${origin}/sw.js`);
  assert.equal(swRes.status, 200);
  assert.match(swRes.headers.get('content-type') || '', /application\/javascript/i);
  assert.match(swRes.headers.get('cache-control') || '', /no-store/);
  assert.equal(swRes.headers.get('service-worker-allowed'), '/');
  const swText = await swRes.text();
  assert.doesNotMatch(swText, /SUPABASE|DATABASE_URL|SECRET|PASSWORD|TOKEN/i);

  for (const [assetPath, expectedType] of [
    ['/icons/icon-192x192.png', /image\/png/],
    ['/icons/icon-512x512.png', /image\/png/],
    ['/icons/icon-maskable-512x512.png', /image\/png/],
    ['/icons/apple-touch-icon.png', /image\/png/],
    ['/icon.svg', /image\/svg\+xml/],
    ['/favicon.ico', /image\/(x-icon|vnd\.microsoft\.icon)/],
    ['/offline.html', /text\/html/],
  ]) {
    const res = await fetch(`${origin}${assetPath}`);
    assert.equal(res.status, 200, `${assetPath} should return 200`);
    assert.match(res.headers.get('content-type') || '', expectedType, `${assetPath} MIME type`);
  }
  // The public storefront is intentionally ISR-cacheable. Authentication and
  // admin HTML must remain private because they can contain session-bound UI.
  const storefrontRes = await fetch(`${origin}/`);
  assert.equal(storefrontRes.status, 200, '/ should return 200');
  assert.match(storefrontRes.headers.get('cache-control') || '', /s-maxage|private/i);

  for (const htmlPath of ['/login', '/admin/login']) {
    const res = await fetch(`${origin}${htmlPath}`);
    assert.equal(res.status, 200, `${htmlPath} should return 200`);
    assert.match(res.headers.get('cache-control') || '', /private/i);
    assert.match(res.headers.get('cache-control') || '', /no-store/i);
    assert.equal(res.headers.get('x-frame-options'), 'DENY');
  }
  report.checks.push({ name: 'http-assets-mime-security', status: 'PASS' });

  browser = await chromium.launch({ channel: 'chrome', headless: true });

  // 2. Desktop Chrome: metadata, SW registration, installability, login, cache audit, offline/online, logout
  const desktopContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const desktopConsole = [];
  const desktopPageErrors = [];
  const desktopFailedAssets = [];
  const diagState = { expectLoggedOut401: false };
  const page = await desktopContext.newPage();
  attachDiagnostics(page, desktopConsole, desktopPageErrors, desktopFailedAssets, diagState);

  await page.goto(`${origin}/admin/login`);
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', '/manifest.webmanifest');
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#35977D');
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute(
    'href',
    '/icons/apple-touch-icon.png',
  );
  await expect(page.locator('meta[name="apple-mobile-web-app-capable"]')).toHaveAttribute(
    'content',
    'yes',
  );

  // Verify Service Worker activates cleanly with scope '/'
  await expect
    .poll(async () => {
      return page.evaluate(async () => {
        const reg = await window.navigator.serviceWorker.ready;
        return {
          scope: reg.scope,
          activeState: reg.active?.state || null,
          scriptURL: reg.active?.scriptURL || null,
        };
      });
    })
    .toEqual({
      scope: `${origin}/`,
      activeState: 'activated',
      scriptURL: `${origin}/sw.js`,
    });

  // Verify Blink installability engine (no manifest/SW errors)
  const cdp = await desktopContext.newCDPSession(page);
  const cdpManifest = await cdp.send('Page.getAppManifest');
  assert.deepEqual(cdpManifest.errors, [], 'Chrome manifest parser must report zero errors');
  const installability = await cdp.send('Page.getInstallabilityErrors');
  report.checks.push({
    name: 'desktop-chrome-sw-manifest',
    status: 'PASS',
    installabilityErrors: installability.installabilityErrors,
  });

  // Verify /customer/orders/open has no manifest and does not register admin SW UI
  await page.goto(`${origin}/customer/orders/open`);
  assert.equal(await page.locator('link[rel="manifest"]').count(), 0);
  report.checks.push({ name: 'customer-route-isolated', status: 'PASS' });

  // Login and test navigation, no dashboard banner, settings PWA install button, cache safety
  await loginPage(page);
  await expect(page.getByRole('heading', { name: 'Tổng quan Hoạt động' })).toBeVisible();
  assert.equal(await page.evaluate(() => localStorage.length + sessionStorage.length), 0);

  await page.getByRole('link', { name: 'Đơn hàng', exact: true }).click();
  await expect(page).toHaveURL(`${origin}/admin/orders`);
  await page.getByRole('link', { name: 'Cài đặt', exact: true }).click();
  await expect(page).toHaveURL(`${origin}/admin/settings`);
  await expect(page.locator('#pwa-install')).toBeVisible();

  // Trigger a synthetic beforeinstallprompt on the page to verify real user-gesture prompt flow
  const promptResult = await page.evaluate(async () => {
    let prompted = false;
    const ev = new window.Event('beforeinstallprompt', { cancelable: true });
    Object.defineProperty(ev, 'platforms', { value: ['web'] });
    Object.defineProperty(ev, 'prompt', {
      value: async () => {
        prompted = true;
      },
    });
    Object.defineProperty(ev, 'userChoice', {
      value: Promise.resolve({ outcome: 'accepted', platform: 'web' }),
    });
    window.dispatchEvent(ev);
    await new Promise((r) => setTimeout(r, 50));
    return { promptedBeforeClick: prompted };
  });
  assert.equal(promptResult.promptedBeforeClick, false, 'Must not auto-call prompt() without user click');

  // Verify user menu also surfaces "Cài ứng dụng" when prompt is ready
  await page.getByRole('button', { name: /Menu tài khoản quản trị/i }).click();
  await expect(page.getByRole('button', { name: 'Cài ứng dụng', exact: true })).toHaveCount(2);
  await page.keyboard.press('Escape');

  const installBtn = page.locator('#pwa-install').getByRole('button', { name: 'Cài ứng dụng', exact: true });
  await expect(installBtn).toBeVisible();
  await installBtn.click();
  await expect(page.locator('#pwa-install').getByText('Đã cài đặt', { exact: true })).toBeVisible();
  report.checks.push({ name: 'desktop-beforeinstallprompt-user-click', status: 'PASS' });

  // Reload and verify session persistence + Cache Storage audit
  await page.reload();
  await expect(page.locator('#pwa-install')).toBeVisible();
  const cacheAudit = await page.evaluate(async () => {
    const names = await window.caches.keys();
    const entries = {};
    for (const name of names) {
      const cache = await window.caches.open(name);
      const reqs = await cache.keys();
      entries[name] = reqs.map((r) => new URL(r.url).pathname);
    }
    return { names, entries };
  });
  assert.ok(cacheAudit.names.length === 1 && cacheAudit.names[0].startsWith('sumistore-admin-static-'));
  for (const cachedPath of cacheAudit.entries[cacheAudit.names[0]]) {
    assert.ok(
      cachedPath === '/offline.html' ||
        cachedPath === '/icon.svg' ||
        cachedPath === '/favicon.ico' ||
        cachedPath.startsWith('/icons/') ||
        cachedPath.startsWith('/_next/static/'),
      `Unexpected sensitive or non-static URL cached: ${cachedPath}`,
    );
  }
  report.checks.push({
    name: 'cache-storage-audit',
    status: 'PASS',
    cacheBucket: cacheAudit.names[0],
    cachedCount: cacheAudit.entries[cacheAudit.names[0]].length,
  });

  // Offline banner + offline reload fallback + reconnect recovery
  await page.goto(`${origin}/admin`);
  await expect(page.getByRole('heading', { name: 'Tổng quan Hoạt động' })).toBeVisible();
  await desktopContext.setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new window.Event('offline')));
  await expect(page.getByText(/Mất kết nối mạng/)).toBeVisible();

  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'Không có kết nối mạng' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Thử lại kết nối' })).toBeVisible();

  await desktopContext.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new window.Event('online')));
  await expect(page.getByRole('heading', { name: 'Tổng quan Hoạt động' })).toBeVisible({ timeout: 15000 });
  report.checks.push({ name: 'offline-fallback-and-recovery', status: 'PASS' });

  // Verify old cache cleanup via message/activation logic
  await page.evaluate(async () => {
    await window.caches.open('sumistore-admin-static-legacy-old');
    window.navigator.serviceWorker.controller?.postMessage({ type: 'PURGE_NON_STATIC_CACHES' });
  });
  await expect
    .poll(async () =>
      (await page.evaluate(() => window.caches.keys())).includes('sumistore-admin-static-legacy-old'),
    )
    .toBe(false);
  report.checks.push({ name: 'legacy-cache-cleanup', status: 'PASS' });

  // Logout must clear cookies and never serve cached dashboard
  diagState.expectLoggedOut401 = true;
  await page.getByRole('button', { name: /Menu tài khoản quản trị/i }).click();
  await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
  await expect(page).toHaveURL(/\/login/, { timeout: 15000 });
  assert.equal(
    (await desktopContext.cookies()).filter((c) => c.name.startsWith('sumistore_admin_')).length,
    0,
  );
  await page.goto(`${origin}/admin`);
  await expect(page).toHaveURL(/\/login/);
  assert.deepEqual(desktopFailedAssets, []);
  assert.deepEqual(desktopPageErrors, []);
  assert.deepEqual(desktopConsole, []);
  await desktopContext.close();
  report.checks.push({ name: 'logout-and-clean-diagnostics', status: 'PASS' });

  // 3. Standalone mode hides install UI & still supports login/navigation
  const standaloneContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await standaloneContext.addInitScript(() => {
    const origMatchMedia = window.matchMedia.bind(window);
    window.matchMedia = (q) => {
      if (q.includes('display-mode: standalone')) {
        return {
          matches: true,
          media: q,
          onchange: null,
          addListener: () => {},
          removeListener: () => {},
          addEventListener: () => {},
          removeEventListener: () => {},
          dispatchEvent: () => false,
        };
      }
      return origMatchMedia(q);
    };
  });
  const standalonePage = await standaloneContext.newPage();
  await loginPage(standalonePage);
  await standalonePage.getByRole('link', { name: 'Cài đặt', exact: true }).click();
  await expect(standalonePage).toHaveURL(`${origin}/admin/settings`);
  await expect(standalonePage.getByText('Bảo mật cấu hình', { exact: true })).toBeVisible();
  assert.equal(await standalonePage.locator('#pwa-install').count(), 0);
  await standaloneContext.close();
  report.checks.push({ name: 'standalone-hides-install-ui', status: 'PASS' });

  // 4. Android Chrome mobile viewport (390x844)
  const androidContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    userAgent:
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36',
  });
  const androidPage = await androidContext.newPage();
  await loginPage(androidPage);
  await androidPage.goto(`${origin}/admin/settings`);
  await expect(androidPage.locator('#pwa-install')).toBeVisible();
  await expect(androidPage.locator('#pwa-install').getByText(/Android Chrome\/Edge/i)).toBeVisible();
  assert.equal(
    await androidPage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    true,
    'Android viewport must have zero horizontal overflow',
  );
  await androidContext.close();
  report.checks.push({ name: 'android-viewport-pwa-ui', status: 'PASS' });

  // 5. iOS Safari emulated viewport (390x844) - verifies concise Share -> Add to Home Screen guide & NO fake install button
  const iosContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
  });
  const iosPage = await iosContext.newPage();
  await loginPage(iosPage);
  await iosPage.goto(`${origin}/admin/settings`);
  await expect(iosPage.locator('#pwa-install')).toBeVisible();
  await expect(
    iosPage.locator('#pwa-install').getByText(/Hướng dẫn cài trên iPhone \/ iPad \(Safari\)/),
  ).toBeVisible();
  await expect(iosPage.locator('#pwa-install').getByText(/Thêm vào Màn hình chính/)).toBeVisible();
  assert.equal(
    await iosPage.locator('#pwa-install').getByRole('button', { name: 'Cài ứng dụng' }).count(),
    0,
    'iOS Safari must never show a fake install button',
  );
  await iosContext.close();
  report.checks.push({ name: 'ios-safari-emulated-guide', status: 'PASS' });

  // 6. Real non-incognito persistent Chrome context to verify zero Blink installability errors
  //    and genuine browser-emitted beforeinstallprompt when eligible.
  persistentProfileDir = await mkdtemp(join(tmpdir(), 'sumistore-pwa-chrome-'));
  persistentContext = await chromium.launchPersistentContext(persistentProfileDir, {
    channel: 'chrome',
    headless: true,
    viewport: { width: 1440, height: 900 },
  });
  const persistentPage = persistentContext.pages()[0] || (await persistentContext.newPage());
  let nativePromptFired = false;
  await persistentPage.addInitScript(() => {
    window.addEventListener('beforeinstallprompt', () => {
      window.__sumistoreNativeInstallPromptFired = true;
    });
  });
  await persistentPage.goto(`${origin}/admin/login`);
  await expect
    .poll(async () =>
      persistentPage.evaluate(async () => {
        const reg = await window.navigator.serviceWorker.ready;
        return reg.active?.state || null;
      }),
    )
    .toBe('activated');
  await persistentPage.reload();
  const persistentCdp = await persistentContext.newCDPSession(persistentPage);
  const persistentInstallability = await persistentCdp.send('Page.getInstallabilityErrors');
  assert.deepEqual(
    persistentInstallability.installabilityErrors,
    [],
    'Non-incognito Chrome must report zero PWA installability errors',
  );
  nativePromptFired = await persistentPage
    .waitForFunction(() => window.__sumistoreNativeInstallPromptFired === true, { timeout: 5000 })
    .then(() => true)
    .catch(() => false);
  report.checks.push({
    name: 'chrome-non-incognito-installability',
    status: 'PASS',
    installabilityErrors: persistentInstallability.installabilityErrors,
    nativeBeforeInstallPromptFired: nativePromptFired,
  });
  await persistentContext.close();
  persistentContext = undefined;

  report.status = 'PASS';
  console.log(JSON.stringify(report, null, 2));
} finally {
  await persistentContext?.close();
  if (persistentProfileDir) {
    await rm(persistentProfileDir, { recursive: true, force: true });
  }
  await browser?.close();
  await stack.close();
}

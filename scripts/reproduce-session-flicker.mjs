import { chromium } from '@playwright/test';
import { createHash, randomBytes, createCipheriv, createDecipheriv } from 'node:crypto';
import { createRuntimePool } from '../packages/database/dist/pool.js';
import path from 'node:path';
import fs from 'node:fs/promises';

function encryptionKey() {
  const value = process.env.CUSTOMER_SESSION_ENCRYPTION_KEY_BASE64;
  if (value) {
    const key = Buffer.from(value, /^[0-9a-f]{64}$/i.test(value) ? 'hex' : 'base64');
    if (key.length === 32) return key;
  }
  return Buffer.from('sumistore_customer_session_key!!', 'utf8');
}

function decrypt(value) {
  const [ivRaw, tagRaw, bodyRaw] = value.split('.');
  const decipher = createDecipheriv(
    'aes-256-gcm',
    encryptionKey(),
    Buffer.from(ivRaw, 'base64url'),
  );
  decipher.setAuthTag(Buffer.from(tagRaw, 'base64url'));
  return Buffer.concat([
    decipher.update(Buffer.from(bodyRaw, 'base64url')),
    decipher.final(),
  ]).toString('utf8');
}

function digest(value) {
  return createHash('sha256').update(value).digest('hex');
}

function encrypt(value) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const body = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), body].map((part) => part.toString('base64url')).join('.');
}

async function createTestCustomerSession(pool, customerId, authSubject) {
  const allSessions = await pool.query(
    `SELECT access_token_ciphertext, refresh_token_ciphertext, created_at FROM customer_auth_sessions 
     WHERE customer_id=$1 AND revoked_at IS NULL AND expires_at > now() 
     ORDER BY created_at DESC`,
    [customerId]
  );

  let accessToken = '';
  let refreshToken = '';
  for (const row of allSessions.rows) {
    try {
      const dec = decrypt(row.access_token_ciphertext);
      if (dec.length > 50) {
        accessToken = dec;
        refreshToken = decrypt(row.refresh_token_ciphertext);
        break;
      }
    } catch {}
  }

  if (!accessToken) {
    throw new Error('No active Supabase session found for customer in DB');
  }

  const rawSession = randomBytes(32).toString('base64url');
  const csrfToken = randomBytes(32).toString('base64url');
  const ttl = 3600;

  await pool.query(
    `INSERT INTO customer_auth_sessions(
      session_hash, customer_id, auth_subject, access_token_ciphertext, refresh_token_ciphertext, csrf_token_hash, expires_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      digest(rawSession),
      customerId,
      authSubject,
      encrypt(accessToken),
      encrypt(refreshToken),
      digest(csrfToken),
      new Date(Date.now() + ttl * 1000),
    ]
  );

  return { rawSession, csrfToken };
}

async function runSessionAudit() {
  const pool = createRuntimePool();
  const customerId = '610bd0d4-4b94-48f1-9b29-369f0ab6c1b5';
  const authSubject = 'cc1c9530-a8b5-4347-947b-5f6e90f9ca22';

  const { rawSession, csrfToken } = await createTestCustomerSession(pool, customerId, authSubject);
  console.log('Created customer test session');

  const artifactDir = path.resolve('.qa-artifacts/session-header-qa');
  await fs.mkdir(artifactDir, { recursive: true });

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });

  await context.addCookies([
    {
      name: 'customer_auth_session',
      value: rawSession,
      url: 'http://localhost:3000',
      httpOnly: true,
      secure: false,
      sameSite: 'Lax',
    },
    {
      name: 'customer_auth_csrf',
      value: csrfToken,
      url: 'http://localhost:3000',
      httpOnly: false,
      secure: false,
      sameSite: 'Lax',
    },
  ]);

  const page = await context.newPage();

  const sessionRequests = [];
  page.on('request', (req) => {
    if (req.url().includes('/api/customer/auth/session')) {
      sessionRequests.push({
        url: req.url(),
        time: Date.now(),
        initiator: req.headerValue('referer') || '',
      });
      console.log(`[REQ] ${req.method()} ${req.url()} (total: ${sessionRequests.length})`);
    }
  });

  // Test 1: Initial Load
  console.log('\n--- 1. Initial Load: Trang chủ (http://localhost:3000/) ---');
  await page.goto('http://localhost:3000/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(300);
  const initialHasEmail = await page.locator('header').getByText('qviet092@gmail.com').first().isVisible().catch(() => false);
  console.log(`  Initial load session requests: ${sessionRequests.length}, Email visible: ${initialHasEmail}`);

  // Test 2: True Client-Side Navigation across 6 routes via <Link> clicks
  const clientRoutes = [
    { name: 'Sản phẩm', selector: 'header nav a[href="/products"]' },
    { name: 'Giỏ hàng', selector: 'header nav a[href="/cart"]' },
    { name: 'Đơn hàng', selector: 'header nav a[href="/account/orders"]' },
    { name: 'Đã mua', dropdownItem: true, href: '/account/purchases' },
    { name: 'Cài đặt', dropdownItem: true, href: '/account/settings' },
    { name: 'Trang chủ', selector: 'header nav a[href="/"]' },
  ];

  let clientFlashes = 0;
  let clientMissingEmails = 0;
  const clientNavMetrics = [];

  for (const item of clientRoutes) {
    console.log(`\n--- Client-side Navigating to: ${item.name} ---`);
    const reqBefore = sessionRequests.length;
    let sawSkeleton = false;
    let sawMissingEmail = false;

    // Start sampling DOM every 10ms
    const sampler = setInterval(async () => {
      try {
        const hasPulse = await page.locator('header .animate-pulse').first().isVisible().catch(() => false);
        const hasUser = await page.locator('header').getByText('qviet092@gmail.com').first().isVisible().catch(() => false);
        if (hasPulse) sawSkeleton = true;
        if (!hasUser) sawMissingEmail = true;
      } catch {}
    }, 10);

    if (item.dropdownItem) {
      // Open user dropdown and click link
      const dropdownBtn = page.locator('header button[aria-label="Menu tài khoản"]');
      await dropdownBtn.click();
      await page.waitForTimeout(100);
      const link = page.locator(`header a[href="${item.href}"]`);
      await link.click();
    } else {
      await page.click(item.selector);
    }

    await page.waitForTimeout(600);
    clearInterval(sampler);

    const reqDelta = sessionRequests.length - reqBefore;
    if (sawSkeleton) clientFlashes++;
    if (sawMissingEmail) clientMissingEmails++;

    console.log(`  Session requests triggered: ${reqDelta}`);
    console.log(`  Saw Header Skeleton pulse: ${sawSkeleton}`);
    console.log(`  Saw Header Email missing: ${sawMissingEmail}`);

    clientNavMetrics.push({
      route: item.name,
      sessionRequests: reqDelta,
      sawSkeleton,
      sawMissingEmail,
    });
  }

  // Test 3: Direct Refresh (F5 / Deep Link reload)
  console.log('\n--- 3. Direct F5 Reload on Deep Link (/account/orders) ---');
  await page.goto('http://localhost:3000/account/orders', { waitUntil: 'networkidle' });
  const f5ReqBefore = sessionRequests.length;
  let f5SawSkeleton = false;
  let f5SawMissingEmail = false;

  const f5Sampler = setInterval(async () => {
    try {
      const hasPulse = await page.locator('header .animate-pulse').first().isVisible().catch(() => false);
      const hasUser = await page.locator('header').getByText('qviet092@gmail.com').first().isVisible().catch(() => false);
      if (hasPulse) f5SawSkeleton = true;
      if (!hasUser) f5SawMissingEmail = true;
    } catch {}
  }, 10);

  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
  clearInterval(f5Sampler);

  console.log(`  F5 Reload saw skeleton: ${f5SawSkeleton}, saw missing email: ${f5SawMissingEmail}`);

  // Test 4: Account Dropdown Accessibility & Stability
  console.log('\n--- 4. Account Dropdown Behavior & Keyboard Access ---');
  const userMenuBtn = page.locator('header button[aria-label="Menu tài khoản"]');
  await userMenuBtn.click();
  const isExpandedOpen = await userMenuBtn.getAttribute('aria-expanded');
  const dropdownVisible = await page.locator('div[role="menu"]').isVisible();
  console.log(`  Dropdown opened: ${dropdownVisible}, aria-expanded: ${isExpandedOpen}`);

  // Escape key test
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  const dropdownClosed = !(await page.locator('div[role="menu"]').isVisible());
  console.log(`  Escape closes dropdown: ${dropdownClosed}`);

  // Test 5: Mobile Viewport QA (320px to 430px)
  console.log('\n--- 5. Mobile Viewport Layout & Drawer QA ---');
  const mobileViewports = [
    { name: '320px', width: 320, height: 568 },
    { name: '360px', width: 360, height: 800 },
    { name: '375px', width: 375, height: 812 },
    { name: '390px', width: 390, height: 844 },
    { name: '430px', width: 430, height: 932 },
  ];

  const mobileResults = [];
  for (const vp of mobileViewports) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.waitForTimeout(150);

    const overflow = await page.evaluate(() => {
      const docW = document.documentElement.scrollWidth;
      const winW = window.innerWidth;
      return { docW, winW, hasOverflow: docW > winW + 1 };
    });

    // Check mobile hamburger button
    const toggleBtn = page.locator('header button[aria-label="Toggle navigation menu"]');
    const isHamburgerVisible = await toggleBtn.isVisible();
    await toggleBtn.click();
    await page.waitForTimeout(300);

    const isExpanded = await toggleBtn.getAttribute('aria-expanded');
    const drawerCount = await page.locator('header .shadow-lg').count();
    const headerHtml = await page.locator('header').innerHTML();
    await page.screenshot({ path: path.join(artifactDir, `mobile_debug_${vp.name}.png`) });

    const drawerText = await page.locator('header .shadow-lg').innerText();
    console.log(`    DEBUG ${vp.name} drawer text:\n${drawerText}`);
    const mobileEmailVisible = drawerText.includes('qviet092@gmail.com');

    // Click again to close
    await toggleBtn.click();
    await page.waitForTimeout(100);

    const passed = !overflow.hasOverflow && isHamburgerVisible && mobileEmailVisible;
    mobileResults.push({
      viewport: vp.name,
      passed,
      overflow: overflow.hasOverflow,
      mobileEmailVisible,
    });
    console.log(`  Viewport ${vp.name}: overflow: ${overflow.hasOverflow}, drawer email: ${mobileEmailVisible} -> ${passed ? 'PASS ✅' : 'FAIL ❌'}`);
  }

  // Test 6: Logout Flow
  console.log('\n--- 6. Logout Flow & Session Revocation ---');
  await page.setViewportSize({ width: 1440, height: 900 });
  await userMenuBtn.click();
  const logoutBtn = page.locator('button:has-text("Đăng xuất")');
  await logoutBtn.click();
  await page.waitForURL('**/login', { timeout: 10000 });

  const hasLoginLink = await page.locator('header a[href="/login"]').isVisible();
  const hasRegisterLink = await page.locator('header a[href="/register"]').isVisible();
  const emailStillPresent = await page.locator('header').getByText('qviet092@gmail.com').first().isVisible().catch(() => false);
  const logoutSuccess = hasLoginLink && hasRegisterLink && !emailStillPresent;
  console.log(`  Logout success: ${logoutSuccess} (loginLink: ${hasLoginLink}, registerLink: ${hasRegisterLink}, emailCleared: ${!emailStillPresent})`);

  console.log('\n=== Final Audit Summary ===');
  console.log(`Total session requests across whole test: ${sessionRequests.length}`);
  console.log(`Client-side navigation flashes: ${clientFlashes} / ${clientRoutes.length}`);
  console.log(`Client-side missing emails: ${clientMissingEmails} / ${clientRoutes.length}`);
  console.log(`F5 reload saw skeleton: ${f5SawSkeleton}`);
  console.log(`Dropdown keyboard accessibility: ${dropdownClosed ? 'PASS ✅' : 'FAIL ❌'}`);
  console.log(`Mobile responsive all pass: ${mobileResults.every((r) => r.passed) ? 'PASS ✅' : 'FAIL ❌'}`);
  console.log(`Logout cleans session: ${logoutSuccess ? 'PASS ✅' : 'FAIL ❌'}`);

  await fs.writeFile(
    path.join(artifactDir, 'post_fix_metrics.json'),
    JSON.stringify(
      {
        totalSessionRequests: sessionRequests.length,
        clientFlashes,
        clientMissingEmails,
        f5SawSkeleton,
        clientNavMetrics,
        mobileResults,
        logoutSuccess,
      },
      null,
      2
    )
  );

  await browser.close();
  await pool.end();
}

runSessionAudit().catch(console.error);

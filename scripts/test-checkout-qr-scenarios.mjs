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

function encrypt(value) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const body = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), body].map((part) => part.toString('base64url')).join('.');
}

async function runScenarioTests() {
  const pool = createRuntimePool();
  const customerId = '610bd0d4-4b94-48f1-9b29-369f0ab6c1b5';
  const authSubject = 'cc1c9530-a8b5-4347-947b-5f6e90f9ca22';

  const { rawSession, csrfToken } = await createTestCustomerSession(pool, customerId, authSubject);

  const artifactDir = path.resolve('.qa-artifacts/qr-scenarios-qa');
  await fs.mkdir(artifactDir, { recursive: true });

  const browser = await chromium.launch({ headless: true });

  const results = [];

  // Helper to make authenticated context
  async function makeContext(viewport = { width: 1440, height: 900 }) {
    const context = await browser.newContext({ viewport });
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
    return context;
  }

  // Helper to create a fresh valid payment token
  async function createFreshCheckoutToken(context) {
    const page = await context.newPage();
    const res = await page.request.post('http://localhost:3000/api/checkout', {
      headers: { origin: 'http://localhost:3000', 'sec-fetch-site': 'same-origin' },
      data: {
        productId: '3781768f-0c80-4d13-ab78-d64fc4908cc2',
        quantity: 1,
        idempotencyKey: `qa_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`,
      },
    });
    const json = await res.json();
    await page.close();
    return json.data;
  }

  // 1. Direct Refresh on valid active token
  console.log('\n--- Scenario 1: Direct Refresh on Valid Token ---');
  let freshToken = '';
  let freshPublicCode = '';
  {
    const context = await makeContext();
    const paymentData = await createFreshCheckoutToken(context);
    freshToken = paymentData.token;
    freshPublicCode = paymentData.publicCode;
    console.log(`  Created fresh token: ${freshToken}, code: ${freshPublicCode}`);

    const page = await context.newPage();
    await page.goto(`http://localhost:3000/checkout/${freshToken}`, { waitUntil: 'networkidle' });
    const hasCanvas = await page.locator('canvas').isVisible();
    const hasCode = await page.locator(`text=${freshPublicCode}`).first().isVisible();
    const hasHeader = await page.locator('text=Chi tiết thanh toán đơn hàng').isVisible();
    const hasNotFound = await page.locator('text=Không tìm thấy thông tin thanh toán').isVisible();

    await page.screenshot({ path: path.join(artifactDir, 's1_direct_refresh.png') });
    const passed = hasCanvas && hasCode && hasHeader && !hasNotFound;
    results.push({
      scenario: '1. Direct refresh on valid token',
      passed,
      detail: `hasCanvas: ${hasCanvas}, hasCode: ${hasCode}, hasHeader: ${hasHeader}, hasNotFound: ${hasNotFound}`,
    });
    console.log(`  ${passed ? 'PASS ✅' : 'FAIL ❌'}`);
    await context.close();
  }

  // 2. Non-existent Token (Verified 404 Not Found)
  console.log('\n--- Scenario 2: Invalid / Non-existent Token (404) ---');
  {
    const context = await makeContext();
    const page = await context.newPage();
    const fakeToken = '000000000000000000000000'; // 24 chars matching regex but non-existent in DB

    await page.goto(`http://localhost:3000/checkout/${fakeToken}`, { waitUntil: 'networkidle' });
    const hasNotFound = await page.locator('text=Không tìm thấy thông tin thanh toán').isVisible();
    const hasReloadBtn = await page.locator('button:has-text("Thử tải lại")').isVisible();

    await page.screenshot({ path: path.join(artifactDir, 's2_not_found_404.png') });
    results.push({
      scenario: '2. Invalid/Non-existent token (404)',
      passed: hasNotFound && hasReloadBtn,
      detail: `hasNotFound: ${hasNotFound}, hasReloadBtn: ${hasReloadBtn}`,
    });
    console.log(`  ${hasNotFound && hasReloadBtn ? 'PASS ✅' : 'FAIL ❌'}`);
    await context.close();
  }

  // 3. Unauthenticated User (401 Auth Required)
  console.log('\n--- Scenario 3: Unauthenticated Access to Token Page (401) ---');
  {
    // Anonymous context without cookies
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    const token = 'MsgGAVxMczbNtyk_2ifQwJfx';

    await page.goto(`http://localhost:3000/checkout/${token}`, { waitUntil: 'networkidle' });
    const hasAuthRequired = await page.locator('text=Yêu cầu đăng nhập tài khoản').isVisible();
    const hasLoginBtn = await page.locator('a:has-text("Đăng nhập tài khoản")').isVisible();

    await page.screenshot({ path: path.join(artifactDir, 's3_unauthenticated_401.png') });
    results.push({
      scenario: '3. Unauthenticated access (401)',
      passed: hasAuthRequired && hasLoginBtn,
      detail: `hasAuthRequired: ${hasAuthRequired}, hasLoginBtn: ${hasLoginBtn}`,
    });
    console.log(`  ${hasAuthRequired && hasLoginBtn ? 'PASS ✅' : 'FAIL ❌'}`);
    await context.close();
  }

  // 4. Slow Network Throttling during initial load
  console.log('\n--- Scenario 4: Slow Network Throttling & Skeleton ---');
  {
    const context = await makeContext();
    const paymentData = await createFreshCheckoutToken(context);
    const token = paymentData.token;
    const page = await context.newPage();

    // Delay the API response to inspect skeleton and ensure no premature 404 flash
    await page.route('**/api/checkout/**', async (route) => {
      await new Promise((r) => setTimeout(r, 600));
      await route.continue();
    });

    const navPromise = page.goto(`http://localhost:3000/checkout/${token}`);
    await page.waitForTimeout(200);

    const hasSkeletonDom = await page.locator('.animate-pulse').first().isVisible().catch(() => false);
    const hasNotFoundDuringLoad = await page.locator('text=Không tìm thấy thông tin').isVisible().catch(() => false);

    await page.screenshot({ path: path.join(artifactDir, 's4_slow_network_skeleton.png') });
    await navPromise;

    await page.waitForSelector('canvas', { timeout: 10000 });
    const finalQrCanvas = await page.locator('canvas').isVisible();

    results.push({
      scenario: '4. Slow network throttling & skeleton',
      passed: hasSkeletonDom && !hasNotFoundDuringLoad && finalQrCanvas,
      detail: `hasSkeleton: ${hasSkeletonDom}, sawNotFoundDuringLoad: ${hasNotFoundDuringLoad}, finalQrCanvas: ${finalQrCanvas}`,
    });
    console.log(`  ${hasSkeletonDom && !hasNotFoundDuringLoad && finalQrCanvas ? 'PASS ✅' : 'FAIL ❌'}`);
    await context.close();
  }

  // 4b. Expired Token Handling
  console.log('\n--- Scenario 4b: Expired Token State ---');
  {
    const context = await makeContext();
    const paymentData = await createFreshCheckoutToken(context);
    const token = paymentData.token;
    const page = await context.newPage();

    await pool.query(
      "UPDATE payment_intents SET status='EXPIRED' WHERE callback_token=$1",
      [token]
    );

    await page.goto(`http://localhost:3000/checkout/${token}`, { waitUntil: 'networkidle' });
    const hasExpiredBadge = await page.locator('text=Hết hạn thanh toán').isVisible();
    const hasEndedTitle = await page.locator('text=Giao dịch đã kết thúc').isVisible();
    const hasNewPaymentBtn = await page.locator('a:has-text("Tạo lại thanh toán mới")').isVisible();

    await page.screenshot({ path: path.join(artifactDir, 's4b_expired_token.png') });
    const passed = hasExpiredBadge && hasEndedTitle && hasNewPaymentBtn;
    results.push({
      scenario: '4b. Expired token lifecycle state',
      passed,
      detail: `hasExpiredBadge: ${hasExpiredBadge}, hasEndedTitle: ${hasEndedTitle}, hasNewPaymentBtn: ${hasNewPaymentBtn}`,
    });
    console.log(`  ${passed ? 'PASS ✅' : 'FAIL ❌'}`);
    await context.close();
  }

  // 5. Mobile-First Viewports Testing
  console.log('\n--- Scenario 5: Mobile Viewports Layout & No Overflow ---');
  const viewports = [
    { name: '320px', width: 320, height: 568 },
    { name: '360px', width: 360, height: 800 },
    { name: '375px', width: 375, height: 812 },
    { name: '390px', width: 390, height: 844 },
    { name: '430px', width: 430, height: 932 },
    { name: '768px', width: 768, height: 1024 },
    { name: '1440px', width: 1440, height: 900 },
  ];

  for (const vp of viewports) {
    const context = await makeContext({ width: vp.width, height: vp.height });
    const page = await context.newPage();
    const token = freshToken;

    await page.goto(`http://localhost:3000/checkout/${token}`, { waitUntil: 'networkidle' });

    const overflow = await page.evaluate(() => {
      const docWidth = document.documentElement.scrollWidth;
      const winWidth = window.innerWidth;
      return { docWidth, winWidth, hasOverflow: docWidth > winWidth + 1 };
    });

    await page.screenshot({ path: path.join(artifactDir, `s5_viewport_${vp.name}.png`) });

    const passed = !overflow.hasOverflow;
    results.push({
      scenario: `5. Viewport ${vp.name} no horizontal overflow`,
      passed,
      detail: `docWidth: ${overflow.docWidth}px, winWidth: ${overflow.winWidth}px`,
    });
    console.log(`  ${passed ? 'PASS ✅' : 'FAIL ❌'} Viewport ${vp.name}: doc ${overflow.docWidth}px, win ${overflow.winWidth}px`);
    await context.close();
  }

  // 6. Submit Button Double-Click Lock & State Machine
  console.log('\n--- Scenario 6: Submit Button Double-Click Lock ---');
  {
    const context = await makeContext();
    const page = await context.newPage();

    // Populate cart
    await page.goto('http://localhost:3000/');
    await page.evaluate(() => {
      localStorage.setItem(
        'phostore_cart_v1',
        JSON.stringify([
          {
            productId: '3781768f-0c80-4d13-ab78-d64fc4908cc2',
            slug: 'product-3781768f-0c80-4d13-ab78-d64fc4908cc2',
            title: 'ChatGPT Plus 1 tháng - BHF',
            priceVnd: 325000,
            quantity: 1,
            categoryName: 'ChatGPT',
          },
        ])
      );
    });

    await page.goto('http://localhost:3000/checkout', { waitUntil: 'networkidle' });
    const submitBtn = page.locator('button[type="submit"]');

    // Rapid double click
    await submitBtn.click({ clickCount: 2, delay: 50 }).catch(() => {});
    const isBusy = await submitBtn.getAttribute('aria-busy');
    const isDisabled = await submitBtn.isDisabled();

    await page.screenshot({ path: path.join(artifactDir, 's6_double_click_protection.png') });
    const passed = isBusy === 'true' && isDisabled;
    results.push({
      scenario: '6. Double-click prevention & button disabled',
      passed,
      detail: `isBusy: ${isBusy}, isDisabled: ${isDisabled}`,
    });
    console.log(`  ${passed ? 'PASS ✅' : 'FAIL ❌'} Button disabled: ${isDisabled}, aria-busy: ${isBusy}`);
    await context.close();
  }

  await fs.writeFile(path.join(artifactDir, 'scenarios_results.json'), JSON.stringify(results, null, 2));

  await browser.close();
  await pool.end();

  console.log('\n=== All Scenarios Test Summary ===');
  for (const r of results) {
    console.log(`${r.passed ? 'PASS ✅' : 'FAIL ❌'} - ${r.scenario}: ${r.detail}`);
  }
}

runScenarioTests().catch(console.error);

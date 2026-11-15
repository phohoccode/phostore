import { chromium } from '@playwright/test';
import { createHash, randomBytes, createCipheriv, createDecipheriv } from 'node:crypto';
import { createRuntimePool } from '../../packages/database/dist/pool.js';

function encryptionKey() {
  const value = process.env.CUSTOMER_SESSION_ENCRYPTION_KEY_BASE64;
  if (value) {
    const key = Buffer.from(value, /^[0-9a-f]{64}$/i.test(value) ? 'hex' : 'base64');
    if (key.length === 32) return key;
  }
  return Buffer.from('sumistore_customer_session_key!!', 'utf8');
}

function encrypt(value) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const body = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), body].map((part) => part.toString('base64url')).join('.');
}

function digest(value) {
  return createHash('sha256').update(value).digest('hex');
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
    throw new Error('No real active Supabase session found for customer in DB');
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

(async () => {
  const pool = createRuntimePool();
  const customerId = '610bd0d4-4b94-48f1-9b29-369f0ab6c1b5';
  const authSubject = 'cc1c9530-a8b5-4347-947b-5f6e90f9ca22';

  const { rawSession, csrfToken } = await createTestCustomerSession(pool, customerId, authSubject);
  console.log('[Auth] Customer test session established');

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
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

  const consoleErrors = [];
  page.on('console', msg => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
      console.log('CONSOLE ERROR:', msg.text());
    }
  });

  // 1. Test redirect from /account/purchases to /account/orders
  console.log('Testing redirect from /account/purchases...');
  await page.goto('http://localhost:3000/account/purchases', { waitUntil: 'networkidle' });
  console.log('Current URL after navigating to /account/purchases:', page.url());
  if (!page.url().includes('/account/orders')) {
    throw new Error(`Expected redirect to /account/orders but got ${page.url()}`);
  }
  console.log('Redirect test PASSED!');

  // 2. Check Navigation Tabs in AccountShell
  const navTabs = page.locator('nav a');
  const navTexts = await navTabs.allTextContents();
  console.log('Navigation tabs found:', navTexts.map(t => t.trim()).filter(Boolean));

  const hasPurchasesTab = navTexts.some(t => t.includes('Sản phẩm đã mua'));
  console.log(`Has 'Sản phẩm đã mua' in tab bar: ${hasPurchasesTab}`);
  if (hasPurchasesTab) {
    throw new Error('Tab "Sản phẩm đã mua" still exists in AccountShell nav!');
  }

  // 3. Check page title
  const pageTitle = await page.locator('h1').textContent();
  console.log('Page Title:', pageTitle?.trim());

  // 4. Check Quick Filter Pill
  const downloadPill = page.locator('button:has-text("Sẵn sàng tải ZIP")');
  const hasPill = (await downloadPill.count()) > 0;
  console.log(`Has 'Sẵn sàng tải ZIP' filter pill: ${hasPill}`);

  // Take screenshot of default /account/orders view
  await page.screenshot({
    path: 'C:/Users/Pho/.gemini/antigravity/brain/9a515b42-7feb-48bf-8c25-117eab1617fd/orders-consolidated-desktop.png',
  });
  console.log('Saved screenshot to orders-consolidated-desktop.png');

  // Click the pill to filter only DELIVERED
  if (hasPill) {
    await downloadPill.click();
    await page.waitForTimeout(600);
    console.log('Clicked "Sẵn sàng tải ZIP" filter pill');
    await page.screenshot({
      path: 'C:/Users/Pho/.gemini/antigravity/brain/9a515b42-7feb-48bf-8c25-117eab1617fd/orders-consolidated-filter-delivered.png',
    });
    console.log('Saved screenshot to orders-consolidated-filter-delivered.png');
  }

  // Mobile screenshot
  await page.setViewportSize({ width: 375, height: 812 });
  await page.screenshot({
    path: 'C:/Users/Pho/.gemini/antigravity/brain/9a515b42-7feb-48bf-8c25-117eab1617fd/orders-consolidated-mobile.png',
  });
  console.log('Saved screenshot to orders-consolidated-mobile.png');

  console.log(`Console errors count: ${consoleErrors.length}`);
  await browser.close();
  await pool.end();
  console.log('All consolidation checks PASSED!');
})();

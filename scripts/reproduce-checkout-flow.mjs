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
  // Find an existing session where access token is longer than 50 chars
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
        console.log('Found real Supabase access token from session at', row.created_at, 'length:', accessToken.length);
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

async function main() {
  const pool = createRuntimePool();
  const customerId = '610bd0d4-4b94-48f1-9b29-369f0ab6c1b5';
  const authSubject = 'cc1c9530-a8b5-4347-947b-5f6e90f9ca22';

  const product = {
    id: '3781768f-0c80-4d13-ab78-d64fc4908cc2',
    slug: 'product-3781768f-0c80-4d13-ab78-d64fc4908cc2',
    title: 'ChatGPT Plus 1 tháng - BHF',
    priceVnd: 325000,
    categoryName: 'ChatGPT',
  };
  console.log('Testing with exact screenshot product:', product.title, product.id);
  console.log('Testing with product:', product.title, product.id);

  const { rawSession, csrfToken } = await createTestCustomerSession(pool, customerId, authSubject);
  console.log('Created customer session');

  const artifactDir = path.resolve('.qa-artifacts/qr-transition-test');
  await fs.mkdir(artifactDir, { recursive: true });

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });

  // Set cookies
  await context.addCookies([
    {
      name: 'customer_auth_session',
      value: rawSession,
      domain: 'localhost',
      path: '/',
      httpOnly: true,
      secure: false,
      sameSite: 'Lax',
    },
    {
      name: 'customer_auth_csrf',
      value: csrfToken,
      domain: 'localhost',
      path: '/',
      httpOnly: false,
      secure: false,
      sameSite: 'Lax',
    },
  ]);

  const page = await context.newPage();

  // Network logs timeline
  const networkLogs = [];
  page.on('request', (req) => {
    if (req.url().includes('/api/') || req.url().includes('/checkout')) {
      networkLogs.push({
        time: Date.now(),
        type: 'request',
        method: req.method(),
        url: req.url(),
      });
      console.log(`[REQ] ${req.method()} ${req.url()}`);
    }
  });

  page.on('requestfailed', (req) => {
    console.log(`[REQ FAILED] ${req.method()} ${req.url()} -> ${req.failure()?.errorText}`);
  });

  page.on('response', async (res) => {
    if (res.url().includes('/api/') || res.url().includes('/checkout')) {
      let bodyText = '';
      try {
        bodyText = await res.text();
      } catch {}
      networkLogs.push({
        time: Date.now(),
        type: 'response',
        status: res.status(),
        url: res.url(),
        body: bodyText.substring(0, 300),
      });
      console.log(`[RES] ${res.status()} ${res.url()} -> ${bodyText.substring(0, 100)}`);
    }
  });

  page.on('console', (msg) => {
    console.log(`[CONSOLE ${msg.type()}] ${msg.text()}`);
  });

  // Setup cart in localStorage before loading checkout
  await page.goto('http://localhost:3000/');
  await page.evaluate((prod) => {
    localStorage.setItem(
      'phostore_cart_v1',
      JSON.stringify([
        {
          productId: prod.id,
          slug: prod.slug,
          title: prod.title,
          priceVnd: prod.priceVnd,
          quantity: 1,
          categoryName: prod.categoryName,
        },
      ])
    );
  }, product);

  console.log('\n--- Navigating to /checkout ---');
  await page.goto('http://localhost:3000/checkout', { waitUntil: 'networkidle' });
  await page.screenshot({ path: path.join(artifactDir, '01_checkout_page.png') });

  console.log('\n--- Clicking Tạo mã thanh toán VietQR ---');
  const submitBtn = page.locator('button[type="submit"]');

  // Monitor DOM text every 20ms during transition
  const domSnapshots = [];
  let monitoring = true;
  const monitorPromise = (async () => {
    while (monitoring) {
      const text = await page.evaluate(() => {
        const bodyText = document.body.innerText;
        return {
          hasNotFound: bodyText.includes('Không tìm thấy thông tin thanh toán'),
          hasQrText: bodyText.includes('Quét mã hoặc chuyển khoản thủ công') || bodyText.includes('Chi tiết thanh toán đơn hàng'),
          hasLoading: bodyText.includes('Đang tải') || document.querySelector('.animate-pulse') !== null,
          hasCreating: bodyText.includes('Đang khởi tạo mã thanh toán payOS'),
          url: window.location.href,
        };
      }).catch(() => null);

      if (text) {
        domSnapshots.push({ time: Date.now(), ...text });
        if (text.hasNotFound) {
          console.log('🚨 CAUGHT FLASH: "Không tìm thấy thông tin thanh toán" rendered at url:', text.url);
          await page.screenshot({ path: path.join(artifactDir, '02_FLASH_NOT_FOUND.png') }).catch(() => {});
        }
      }
      await new Promise((r) => setTimeout(r, 25));
    }
  })();

  await submitBtn.click();

  // Wait for QR or error
  await page.waitForTimeout(6000);
  monitoring = false;
  await monitorPromise;

  await page.screenshot({ path: path.join(artifactDir, '03_final_state.png') });

  console.log('\n--- DOM Snapshots Summary ---');
  const flashEntries = domSnapshots.filter((s) => s.hasNotFound);
  console.log(`Total snapshots: ${domSnapshots.length}, Flash snapshots: ${flashEntries.length}`);

  await fs.writeFile(path.join(artifactDir, 'timeline.json'), JSON.stringify({ networkLogs, domSnapshots }, null, 2));

  await browser.close();
  await pool.end();
}

main().catch(console.error);

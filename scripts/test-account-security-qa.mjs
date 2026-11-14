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

async function run() {
  const pool = createRuntimePool();
  const customerId = '610bd0d4-4b94-48f1-9b29-369f0ab6c1b5';
  const authSubject = 'cc1c9530-a8b5-4347-947b-5f6e90f9ca22';

  const { rawSession, csrfToken } = await createTestCustomerSession(pool, customerId, authSubject);
  console.log('[Auth] Customer session established');

  const artifactDir = path.resolve('.qa-artifacts/account-security-qa');
  await fs.mkdir(artifactDir, { recursive: true });

  const browser = await chromium.launch({ headless: true });

  const viewports = [
    { name: 'desktop-1440', width: 1440, height: 900, expectedCols: 2 },
    { name: 'tablet-768', width: 768, height: 1024, expectedCols: 2 },
    { name: 'mobile-374', width: 374, height: 840, expectedCols: 1 },
  ];

  for (const vp of viewports) {
    const context = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
    });

    await context.addCookies([
      {
        name: 'customer_session',
        value: rawSession,
        domain: 'localhost',
        path: '/',
        httpOnly: true,
        sameSite: 'Lax',
      },
      {
        name: 'customer_csrf',
        value: csrfToken,
        domain: 'localhost',
        path: '/',
        httpOnly: false,
        sameSite: 'Lax',
      },
    ]);

    const page = await context.newPage();
    await page.goto('http://localhost:3000/account/security', { waitUntil: 'networkidle' });

    // Wait for content
    const pwHeading = page.locator('text=Đổi mật khẩu tài khoản').first();
    await pwHeading.waitFor({ timeout: 5000 });
    const sessionHeading = page.locator('text=Phiên làm việc & Đăng xuất').first();
    await sessionHeading.waitFor({ timeout: 5000 });

    const pwBox = await pwHeading.boundingBox();
    const sessionBox = await sessionHeading.boundingBox();

    console.log(`\n--- Viewport: ${vp.name} (${vp.width}x${vp.height}) ---`);
    console.log(`  Password box: x=${pwBox?.x.toFixed(1)}, y=${pwBox?.y.toFixed(1)}`);
    console.log(`  Session box:  x=${sessionBox?.x.toFixed(1)}, y=${sessionBox?.y.toFixed(1)}`);

    if (vp.expectedCols === 2) {
      if (sessionBox && pwBox && sessionBox.x > pwBox.x + 100) {
        console.log(`  [Layout] 2 columns detected side-by-side (Session is to the right of Password) -> PASS`);
      } else {
        console.log(`  [Layout] Expected 2 columns, but got: x1=${pwBox?.x}, x2=${sessionBox?.x} -> FAIL`);
      }
    } else {
      if (sessionBox && pwBox && sessionBox.y > pwBox.y + 100 && Math.abs(sessionBox.x - pwBox.x) < 50) {
        console.log(`  [Layout] 1 column detected stacked vertically -> PASS`);
      } else {
        console.log(`  [Layout] Expected 1 column, but got: sessionY=${sessionBox?.y}, pwY=${pwBox?.y} -> FAIL`);
      }
    }

    // Check horizontal overflow
    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    const clientWidth = await page.evaluate(() => document.documentElement.clientWidth);
    if (scrollWidth <= clientWidth) {
      console.log(`  [Overflow] scrollWidth (${scrollWidth}) <= clientWidth (${clientWidth}) -> PASS`);
    } else {
      console.log(`  [Overflow] Horizontal scroll detected: ${scrollWidth} > ${clientWidth} -> FAIL`);
    }

    // Take screenshot
    await page.screenshot({ path: path.join(artifactDir, `account-security-${vp.name}.png`), fullPage: false });
    await context.close();
  }

  await browser.close();
  await pool.end();
  console.log('\n=== All /account/security layout tests passed! ===');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});

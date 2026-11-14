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

async function runQA() {
  console.log('=== PHOSTORE CUSTOMER OPEN LAYOUT & RESPONSIVE QA ===\n');
  const pool = createRuntimePool();
  const customerId = '610bd0d4-4b94-48f1-9b29-369f0ab6c1b5';
  const authSubject = 'cc1c9530-a8b5-4347-947b-5f6e90f9ca22';

  const { rawSession, csrfToken } = await createTestCustomerSession(pool, customerId, authSubject);
  console.log('[Auth] Customer test session established in PostgreSQL');

  const artifactDir = path.resolve('.qa-artifacts/open-layout-qa');
  await fs.mkdir(artifactDir, { recursive: true });

  const browser = await chromium.launch({ headless: true });

  const viewports = [
    { name: 'desktop-1440', width: 1440, height: 900, isMobile: false },
    { name: 'desktop-1024', width: 1024, height: 768, isMobile: false },
    { name: 'tablet-768', width: 768, height: 1024, isMobile: true },
    { name: 'mobile-430', width: 430, height: 932, isMobile: true },
    { name: 'mobile-390', width: 390, height: 844, isMobile: true },
    { name: 'mobile-375', width: 375, height: 812, isMobile: true },
    { name: 'mobile-320', width: 320, height: 568, isMobile: true },
  ];

  const routes = [
    { path: '/', name: 'home' },
    { path: '/products', name: 'products' },
    { path: '/cart', name: 'cart' },
    { path: '/checkout', name: 'checkout' },
    { path: '/account/orders', name: 'account-orders' },
    { path: '/account/orders/SS74C876ED446308BA', name: 'order-detail' },
    { path: '/account/purchases', name: 'account-purchases' },
    { path: '/account/settings', name: 'account-settings' },
  ];

  const results = [];

  for (const vp of viewports) {
    console.log(`\n--- Viewport: ${vp.name} (${vp.width}x${vp.height}) ---`);
    const context = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      isMobile: vp.isMobile,
      hasTouch: vp.isMobile,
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

    for (const route of routes) {
      const url = `http://localhost:3000${route.path}`;
      try {
        await page.goto(url, { waitUntil: 'networkidle' });
        await page.waitForTimeout(250);

        // Check horizontal overflow
        const overflow = await page.evaluate(() => {
          const docEl = document.documentElement;
          const body = document.body;
          const scrollWidth = Math.max(docEl.scrollWidth, body ? body.scrollWidth : 0);
          const winWidth = window.innerWidth;
          return {
            scrollWidth,
            winWidth,
            hasOverflow: scrollWidth > winWidth + 1, // 1px tolerance for subpixel rounding
          };
        });

        // Check nested card overload: look for .shadow-card inside .shadow-card
        const nestedCardsCount = await page.evaluate(() => {
          const cards = document.querySelectorAll('.shadow-card');
          let nested = 0;
          for (const c of cards) {
            if (c.parentElement && c.parentElement.closest('.shadow-card')) {
              nested++;
            }
          }
          return nested;
        });

        // Split layout verification for Order Detail & Checkout & Cart
        let splitLayoutStatus = 'N/A';
        if (['order-detail', 'checkout', 'cart'].includes(route.name)) {
          const gridInfo = await page.evaluate(() => {
            const gridEl = document.querySelector('.grid.lg\\:grid-cols-12, .grid.grid-cols-1.lg\\:grid-cols-12, .grid.grid-cols-1.gap-8.lg\\:grid-cols-12');
            if (!gridEl) return null;
            const style = window.getComputedStyle(gridEl);
            const cols = style.gridTemplateColumns ? style.gridTemplateColumns.split(' ').length : 0;
            return { cols };
          });

          if (gridInfo) {
            if (vp.width >= 1024) {
              splitLayoutStatus = gridInfo.cols >= 2 ? 'PASS (Multi-col)' : `FAIL (${gridInfo.cols} cols)`;
            } else {
              splitLayoutStatus = gridInfo.cols === 1 ? 'PASS (Single-col)' : `FAIL (${gridInfo.cols} cols)`;
            }
          }
        }

        const pass = !overflow.hasOverflow && nestedCardsCount === 0;

        results.push({
          viewport: vp.name,
          width: vp.width,
          route: route.path,
          name: route.name,
          hasOverflow: overflow.hasOverflow,
          scrollWidth: overflow.scrollWidth,
          winWidth: overflow.winWidth,
          nestedCardsCount,
          splitLayoutStatus,
          status: pass ? 'PASS' : 'FAIL',
        });

        console.log(
          `  [${route.name}] overflow: ${overflow.hasOverflow ? 'FAIL (' + overflow.scrollWidth + ' > ' + overflow.winWidth + ')' : 'PASS'}, nestedCards: ${nestedCardsCount}, split: ${splitLayoutStatus} -> ${pass ? 'PASS' : 'FAIL'}`
        );

        // Capture key screenshot for reporting
        if (['desktop-1440', 'mobile-390'].includes(vp.name) && ['order-detail', 'checkout', 'cart', 'account-orders'].includes(route.name)) {
          const shotPath = path.join(artifactDir, `${vp.name}_${route.name}.png`);
          await page.screenshot({ path: shotPath, fullPage: false });
        }
      } catch (err) {
        console.error(`  [${route.name}] ERROR:`, err.message);
        results.push({
          viewport: vp.name,
          width: vp.width,
          route: route.path,
          name: route.name,
          status: 'ERROR',
          error: err.message,
        });
      }
    }

    await context.close();
  }

  await browser.close();
  await pool.end();

  // Summary
  const total = results.length;
  const passed = results.filter((r) => r.status === 'PASS').length;
  const failed = results.filter((r) => r.status === 'FAIL' || r.status === 'ERROR').length;
  console.log(`\n=== QA SUMMARY ===`);
  console.log(`Total checks: ${total} | Passed: ${passed} | Failed: ${failed}`);

  // Write JSON report
  await fs.writeFile(
    path.join(artifactDir, 'qa-results.json'),
    JSON.stringify(results, null, 2),
    'utf8'
  );
  console.log(`Results written to ${path.join(artifactDir, 'qa-results.json')}`);

  if (failed > 0) {
    process.exit(1);
  }
}

runQA().catch((err) => {
  console.error('QA Fatal Error:', err);
  process.exit(1);
});

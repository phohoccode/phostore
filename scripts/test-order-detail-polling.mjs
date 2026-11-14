import { chromium } from '@playwright/test';
import { createHash, randomBytes, createCipheriv, createDecipheriv } from 'node:crypto';
import { createRuntimePool } from '../packages/database/dist/pool.js';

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

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });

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

  let apiCallCount = 0;
  page.on('request', (req) => {
    if (req.url().includes('/api/customer/orders/SSD2B6B84A5013B3CC')) {
      apiCallCount++;
      console.log(`[Network] Order detail API requested (#${apiCallCount}) at ${new Date().toISOString()}`);
    }
  });

  await page.goto('http://localhost:3000/account/orders/SSD2B6B84A5013B3CC', { waitUntil: 'domcontentloaded' });

  // Wait for initial content to render
  await page.waitForSelector('text=Đơn hàng #SSD2B6B84A5013B3CC', { timeout: 10000 });
  console.log('[DOM] Initial order detail rendered successfully');

  // Monitor for skeleton appearance over the next 8 seconds (2+ polling cycles)
  let skeletonAppearedAfterInitial = false;
  const startTime = Date.now();

  while (Date.now() - startTime < 8000) {
    // Check if OrderDetailSkeleton is rendered
    const skeletonCount = await page.locator('[data-testid="order-detail-skeleton"]').count();
    const hasPulseSkeleton = await page.evaluate(() => {
      // Check if any full-page skeleton wrapper is in the DOM
      const skeletons = document.querySelectorAll('.animate-pulse');
      for (const el of skeletons) {
        // Exclude the dot pattern or subtle icons
        if (el.classList.contains('bg-slate-200') && el.parentElement?.classList.contains('space-y-4')) {
          return true;
        }
      }
      return false;
    });

    if (hasPulseSkeleton) {
      skeletonAppearedAfterInitial = true;
      console.error('[FAIL] Skeleton reappeared during background polling!');
      break;
    }

    await page.waitForTimeout(500);
  }

  console.log(`\nResults after 8s observation:`);
  console.log(`- Total background polling calls: ${apiCallCount}`);
  console.log(`- Skeleton reappeared during polling: ${skeletonAppearedAfterInitial ? 'YES (FAIL)' : 'NO (PASS)'}`);

  await browser.close();
  await pool.end();

  if (skeletonAppearedAfterInitial) {
    process.exit(1);
  } else {
    console.log('\n[PASS] No skeleton flicker detected during polling!');
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});

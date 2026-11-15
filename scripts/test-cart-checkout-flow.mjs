import { chromium } from '@playwright/test';
import { createRuntimePool } from '../packages/database/dist/pool.js';
import { randomBytes, createCipheriv, createHash, createDecipheriv } from 'node:crypto';

process.loadEnvFile('./.env');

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

async function main() {
  console.log('--- Starting Cart -> Checkout -> Payment Flow QA Test ---');
  const pool = createRuntimePool();
  const res = await pool.query("SELECT id, email FROM customers WHERE email = 'qviet092@gmail.com'");
  const customer = res.rows[0];

  const prevSession = await pool.query(
    `SELECT auth_subject, access_token_ciphertext, refresh_token_ciphertext FROM customer_auth_sessions 
     WHERE customer_id = $1 AND revoked_at IS NULL AND expires_at > now() 
     ORDER BY created_at DESC LIMIT 1`,
    [customer.id]
  );

  let accessToken = '';
  let refreshToken = '';
  let authSubject = `customer_${customer.id}`;

  if (prevSession.rows.length > 0) {
    authSubject = prevSession.rows[0].auth_subject;
    accessToken = decrypt(prevSession.rows[0].access_token_ciphertext);
    refreshToken = decrypt(prevSession.rows[0].refresh_token_ciphertext);
  }

  const rawSession = randomBytes(32).toString('base64url');
  const csrfToken = randomBytes(32).toString('base64url');
  const ttl = 3600;

  const insertRes = await pool.query(
    `INSERT INTO customer_auth_sessions(
      session_hash, customer_id, auth_subject, access_token_ciphertext, refresh_token_ciphertext, csrf_token_hash, expires_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING session_hash`,
    [
      digest(rawSession),
      customer.id,
      authSubject,
      encrypt(accessToken),
      encrypt(refreshToken),
      digest(csrfToken),
      new Date(Date.now() + ttl * 1000),
    ]
  );
  const sessionDbHash = insertRes.rows[0].session_hash;

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();

  await context.addCookies([
    {
      name: 'customer_auth_session',
      value: rawSession,
      domain: 'localhost',
      path: '/',
      httpOnly: true,
      sameSite: 'Lax',
    },
    {
      name: 'customer_auth_csrf',
      value: csrfToken,
      domain: 'localhost',
      path: '/',
      sameSite: 'Lax',
    },
  ]);

  const page = await context.newPage();

  const productsRes = await pool.query(
    "SELECT id, display_name, sale_price_vnd FROM store_products WHERE sellable = true LIMIT 2"
  );
  console.log('Sellable store_products:', productsRes.rows);

  const prod1 = productsRes.rows[0];
  const prod2 = productsRes.rows[1];

  // Test setup: seed cart with 2 real sellable products
  const mockCartItems = [
    {
      productId: prod1.id,
      slug: `product-${prod1.id.slice(0, 8)}`,
      title: prod1.display_name,
      priceVnd: Number(prod1.sale_price_vnd) || 50000,
      quantity: 2,
      categoryName: 'Bản quyền số',
    },
    {
      productId: prod2.id,
      slug: `product-${prod2.id.slice(0, 8)}`,
      title: prod2.display_name,
      priceVnd: Number(prod2.sale_price_vnd) || 100000,
      quantity: 4,
      categoryName: 'Công cụ Dev',
    },
  ];

  await page.goto('http://localhost:3000/cart', { waitUntil: 'domcontentloaded' });
  await page.evaluate((items) => {
    localStorage.setItem('phostore_cart_v1', JSON.stringify(items));
    sessionStorage.removeItem('phostore_checkout_draft_v1');
    window.dispatchEvent(new Event('phostore_cart_change'));
  }, mockCartItems);

  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(500);

  // QA 1: Verify Cart state
  console.log('\n[QA 1] Verifying initial cart on /cart...');
  const badgeText = await page.locator('header nav a[href="/cart"] span.bg-brand-600').innerText();
  console.log(`- Header badge: "${badgeText}" (Expected: 6)`);
  if (badgeText !== '6') throw new Error(`Expected badge 6, got ${badgeText}`);

  const subTitle = await page.locator('h1 + p').innerText();
  console.log(`- Subtitle: "${subTitle}" (Expected 2 sản phẩm)`);
  if (!subTitle.includes('2 sản phẩm trong giỏ hàng')) throw new Error('Subtitle incorrect');

  // QA 2: Click "Thanh toán riêng sản phẩm này" -> routes to /checkout
  console.log('\n[QA 2] Clicking "Thanh toán riêng sản phẩm này" on item 1...');
  const payItem1Btn = page.getByRole('button', { name: /Thanh toán riêng sản phẩm này/i }).first();
  await payItem1Btn.click();
  await page.waitForURL('**/checkout', { timeout: 5000 });
  // QA 3: Verify /checkout details
  console.log('\n[QA 3] Verifying checkout page content...');
  // Check breadcrumb and back button
  const backToCartBtn = page.getByRole('link', { name: 'Quay lại giỏ hàng' }).first();
  await backToCartBtn.waitFor({ state: 'visible', timeout: 10000 });
  const isBackVisible = await backToCartBtn.isVisible();
  console.log(`- "Quay lại giỏ hàng" button visible: ${isBackVisible}`);
  if (!isBackVisible) throw new Error('Missing "Quay lại giỏ hàng" button');

  // Check pre-checkout status badge: "Chưa tạo yêu cầu thanh toán"
  const preStatusText = await page.locator('text=Chưa tạo yêu cầu thanh toán').isVisible();
  console.log(`- "Chưa tạo yêu cầu thanh toán" badge visible: ${preStatusText}`);
  if (!preStatusText) throw new Error('Missing "Chưa tạo yêu cầu thanh toán" badge');

  // Verify only Item 1 is displayed on /checkout (not the whole cart)
  const checkoutTitle = await page.locator('h2').first().innerText();
  console.log(`- Checkout product title: "${checkoutTitle}"`);
  if (!checkoutTitle.includes(prod1.display_name)) throw new Error(`Wrong checkout product: ${checkoutTitle}`);

  // Ensure no "SSL 256-bit" text exists
  const checkoutBodyText = await page.locator('main').innerText();
  if (checkoutBodyText.includes('SSL 256-bit')) {
    throw new Error('Found banned "SSL 256-bit" copy on /checkout');
  }
  console.log('- Verified: No raw SSL 256-bit copy on /checkout');

  // QA 4: Browser Back -> Cart items MUST NOT BE LOST!
  console.log('\n[QA 4] Navigating Back to /cart via "Quay lại giỏ hàng"...');
  await backToCartBtn.click();
  await page.waitForURL('**/cart', { timeout: 5000 });

  const cartItemsCount = await page.evaluate(() => {
    const raw = localStorage.getItem('phostore_cart_v1');
    return raw ? JSON.parse(raw).length : 0;
  });
  console.log(`- Cart items count in localStorage after back: ${cartItemsCount} (Expected: 2)`);
  if (cartItemsCount !== 2) throw new Error(`Cart lost items! Expected 2, got ${cartItemsCount}`);

  const badgeAfterBack = await page.locator('header nav a[href="/cart"] span.bg-brand-600').innerText();
  console.log(`- Header badge after back: "${badgeAfterBack}" (Expected: 6)`);
  if (badgeAfterBack !== '6') throw new Error(`Header badge changed! Got ${badgeAfterBack}`);
  console.log('=> PASSED: Cart items preserved completely on navigation back!');

  // QA 5: Checkout -> Create Payment (VietQR)
  console.log('\n[QA 5] Re-entering /checkout and creating VietQR...');
  await page.getByRole('button', { name: /Thanh toán riêng sản phẩm này/i }).first().click();
  await page.waitForURL('**/checkout', { timeout: 5000 });

  const createQrBtn = page.getByRole('button', { name: /Tạo mã thanh toán VietQR/i });
  await createQrBtn.click();
  await page.waitForURL('**/checkout/**', { timeout: 10000 });
  console.log(`- Payment Page URL: ${page.url()}`);

  // Verify VietQR page content
  const qrCanvasVisible = await page.locator('canvas').isVisible();
  console.log(`- VietQR canvas rendered: ${qrCanvasVisible}`);
  if (!qrCanvasVisible) throw new Error('VietQR canvas not visible');

  const pendingBadge = await page.locator('text=Chờ thanh toán').first().isVisible();
  console.log(`- "Chờ thanh toán" status badge: ${pendingBadge}`);
  if (!pendingBadge) throw new Error('Missing "Chờ thanh toán" status');

  // Check no "SSL 256-bit" on payment page
  const paymentBodyText = await page.locator('main').innerText();
  if (paymentBodyText.includes('SSL 256-bit')) {
    throw new Error('Found banned "SSL 256-bit" copy on payment page');
  }
  console.log('- Verified: No raw SSL 256-bit copy on payment view');

  // QA 6: Click "Quay lại giỏ hàng (giữ nguyên đơn)" from Payment view
  console.log('\n[QA 6] Returning to /cart from Payment view...');
  const returnCartLink = page.getByRole('link', { name: /Quay lại giỏ hàng/i });
  await returnCartLink.click();
  await page.waitForURL('**/cart', { timeout: 5000 });

  // Verify Cart still has both items
  const cartItemsCountAfterQr = await page.evaluate(() => {
    const raw = localStorage.getItem('phostore_cart_v1');
    return raw ? JSON.parse(raw).length : 0;
  });
  console.log(`- Cart items count after QR creation: ${cartItemsCountAfterQr} (Expected: 2)`);
  if (cartItemsCountAfterQr !== 2) throw new Error('Cart lost items after QR created!');

  // QA 7: Verify "Xem đơn đang chờ thanh toán" is now shown on Item 1!
  console.log('\n[QA 7] Verifying Pending Payment recognition on /cart...');
  const pendingNotice = await page.locator('text=Có đơn hàng đang chờ thanh toán').isVisible();
  console.log(`- "Có đơn hàng đang chờ thanh toán" notice visible: ${pendingNotice}`);
  if (!pendingNotice) throw new Error('Missing pending payment notice on item');

  const viewPendingBtn = page.getByRole('link', { name: /Xem đơn đang chờ thanh toán/i });
  const isViewPendingVisible = await viewPendingBtn.isVisible();
  console.log(`- "Xem đơn đang chờ thanh toán" CTA button visible: ${isViewPendingVisible}`);
  if (!isViewPendingVisible) throw new Error('Missing "Xem đơn đang chờ thanh toán" button');

  // Clean up
  await pool.query('DELETE FROM customer_auth_sessions WHERE session_hash = $1', [sessionDbHash]);
  await pool.end();
  await browser.close();

  console.log('\n--- ALL CART -> CHECKOUT -> PAYMENT QA TESTS PASSED SUCCESSFULLY (100%) ---');
}

main().catch((err) => {
  console.error('\nQA TEST FAILED:', err);
  process.exit(1);
});

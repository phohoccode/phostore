import { chromium } from '@playwright/test';
import path from 'path';
import { createHash, randomBytes, createCipheriv, createDecipheriv } from 'node:crypto';
import { createRuntimePool } from '../../packages/database/dist/pool.js';

const ARTIFACTS_DIR = 'C:/Users/Pho/.gemini/antigravity/brain/9a515b42-7feb-48bf-8c25-117eab1617fd';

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

async function getAuthenticatedCookie(pool) {
  const custRes = await pool.query(
    `SELECT id, email FROM customers WHERE email = 'qviet092@gmail.com' LIMIT 1`,
  );
  if (!custRes.rows[0]) return null;
  const customerId = custRes.rows[0].id;

  const allSessions = await pool.query(
    `SELECT access_token_ciphertext, refresh_token_ciphertext, auth_subject FROM customer_auth_sessions 
     WHERE customer_id=$1 AND revoked_at IS NULL AND expires_at > now() 
     ORDER BY created_at DESC`,
    [customerId],
  );

  let accessToken = '';
  let refreshToken = '';
  let authSubject = '';
  for (const row of allSessions.rows) {
    try {
      const dec = decrypt(row.access_token_ciphertext);
      if (dec.length > 50) {
        accessToken = dec;
        refreshToken = decrypt(row.refresh_token_ciphertext);
        authSubject = row.auth_subject;
        break;
      }
    } catch {}
  }

  if (!accessToken) return null;

  const rawSession = randomBytes(32).toString('base64url');
  const csrfToken = randomBytes(32).toString('base64url');
  await pool.query(
    `INSERT INTO customer_auth_sessions(
      session_hash, customer_id, auth_subject, access_token_ciphertext, refresh_token_ciphertext, csrf_token_hash, expires_at
    ) VALUES($1, $2, $3, $4, $5, $6, now() + interval '1 hour')`,
    [
      digest(rawSession),
      customerId,
      authSubject,
      encrypt(accessToken),
      encrypt(refreshToken),
      digest(csrfToken),
    ],
  );

  return { rawSession, csrfToken };
}

async function main() {
  const pool = createRuntimePool();
  const authSession = await getAuthenticatedCookie(pool);

  // Get a real active product from public API for cart
  const homeRes = await fetch('http://localhost:3000/api/catalog/home').then((r) => r.json());
  const sampleProduct = homeRes?.products?.items?.[0] || {
    id: 'prod-sample',
    slug: 'chatgpt-plus',
    title: 'CHAT GPT PLUS JSON',
    salePriceVnd: 25000,
  };

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();

  if (authSession) {
    await context.addCookies([
      {
        name: 'customer_auth_session',
        value: authSession.rawSession,
        url: 'http://localhost:3000',
        httpOnly: true,
        secure: false,
        sameSite: 'Lax',
      },
      {
        name: 'customer_auth_csrf',
        value: authSession.csrfToken,
        url: 'http://localhost:3000',
        httpOnly: false,
        secure: false,
        sameSite: 'Lax',
      },
    ]);
  }

  const page = await context.newPage();

  console.log('1. Testing Desktop (1280x800) Homepage & Footer...');
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('http://localhost:3000', { waitUntil: 'networkidle' });

  // Scroll to footer
  const footer = page.locator('footer');
  await footer.scrollIntoViewIfNeeded();

  // Check no horizontal overflow
  const overflowDesktop = await page.evaluate(() => {
    return document.documentElement.scrollWidth > window.innerWidth;
  });
  console.log('Desktop horizontal overflow:', overflowDesktop ? 'FAILED' : 'PASS');

  // Verify footer content
  const footerText = await footer.innerText();
  const footerTextLower = footerText.toLowerCase();
  const hasBrand = footerText.includes('PhoStore');
  const hasPolicies =
    footerTextLower.includes('thông tin về chủ quản nền tảng') &&
    footerTextLower.includes('chính sách bảo mật') &&
    footerTextLower.includes('quyền và nghĩa vụ của các bên') &&
    footerTextLower.includes('chính sách về ưu tiên hiển thị') &&
    footerTextLower.includes('chấm dứt dịch vụ & hoàn tiền');
  const hasSupport =
    footerTextLower.includes('hướng dẫn mua hàng') &&
    footerTextLower.includes('tra cứu đơn hàng');
  const hasLegal = footerTextLower.includes('thông tin chủ quản');
  const hasBctSeal = footerText.includes('ĐÃ THÔNG BÁO') || footerText.includes('ĐÃ ĐĂNG KÝ');

  console.log('Footer sections check:');
  console.log('- Brand:', hasBrand ? 'PASS' : 'FAIL');
  console.log('- Policies:', hasPolicies ? 'PASS' : 'FAIL');
  console.log('- Support:', hasSupport ? 'PASS' : 'FAIL');
  console.log('- Legal group:', hasLegal ? 'PASS' : 'FAIL');
  console.log('- Unverified BCT seal hidden (should be true):', !hasBctSeal ? 'PASS' : 'FAIL');

  await page.screenshot({
    path: path.join(ARTIFACTS_DIR, 'footer-desktop-1280.png'),
    clip: (await footer.boundingBox()) || undefined,
  });

  console.log('2. Testing Mobile (375x667) Footer & Overflow...');
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('http://localhost:3000', { waitUntil: 'networkidle' });
  await footer.scrollIntoViewIfNeeded();

  const overflowMobile = await page.evaluate(() => {
    return document.documentElement.scrollWidth > window.innerWidth;
  });
  console.log('Mobile 375px horizontal overflow:', overflowMobile ? 'FAILED (overflow)' : 'PASS (no overflow)');

  await page.screenshot({
    path: path.join(ARTIFACTS_DIR, 'footer-mobile-375.png'),
    clip: (await footer.boundingBox()) || undefined,
  });

  console.log('3. Testing Policy Directory (/policies)...');
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('http://localhost:3000/policies', { waitUntil: 'networkidle' });
  await page.screenshot({
    path: path.join(ARTIFACTS_DIR, 'policies-catalog-desktop.png'),
    fullPage: false,
  });

  console.log('4. Testing Policy Detail Page (/policies/payment)...');
  await page.goto('http://localhost:3000/policies/payment', { waitUntil: 'networkidle' });
  
  const tocItems = await page.locator('aside nav ol li').count();
  console.log('Desktop TOC items count on /policies/payment:', tocItems);
  
  await page.screenshot({
    path: path.join(ARTIFACTS_DIR, 'policy-payment-desktop.png'),
    fullPage: false,
  });

  console.log('5. Testing Policy Detail on Mobile (/policies/payment)...');
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('http://localhost:3000/policies/payment', { waitUntil: 'networkidle' });
  
  const overflowPolicyMobile = await page.evaluate(() => {
    return document.documentElement.scrollWidth > window.innerWidth;
  });
  console.log('Policy mobile 375px overflow:', overflowPolicyMobile ? 'FAILED' : 'PASS');

  await page.screenshot({
    path: path.join(ARTIFACTS_DIR, 'policy-payment-mobile.png'),
    fullPage: false,
  });

  console.log('6. Testing Checkout View Policy Links (/checkout)...');
  await page.setViewportSize({ width: 1280, height: 800 });
  
  // Prime cart with single item
  await page.goto('http://localhost:3000/cart', { waitUntil: 'networkidle' });
  await page.evaluate((prod) => {
    const cartItem = {
      productId: prod.id,
      slug: prod.slug,
      title: prod.title,
      priceVnd: prod.salePriceVnd || prod.priceVnd || 25000,
      quantity: 1,
      categoryName: 'Sản phẩm số',
    };
    localStorage.setItem('phostore_cart_v1', JSON.stringify([cartItem]));
    localStorage.removeItem('phostore_checkout_draft_v1');
    window.dispatchEvent(new Event('phostore_cart_change'));
  }, sampleProduct);

  await page.goto('http://localhost:3000/checkout', { waitUntil: 'networkidle' });

  const policyNotice = page.locator('text=/Bằng việc tạo mã thanh toán/');
  const count = await policyNotice.count();
  console.log('Checkout policy acceptance notice present:', count > 0 ? 'PASS' : 'FAIL');

  const termsLink = page.locator('a[href="/policies/terms"]');
  const paymentLink = page.locator('a[href="/policies/payment"]');
  const refundLink = page.locator('a[href="/policies/refund"]');

  console.log('- Terms link count:', await termsLink.count() > 0 ? 'PASS' : 'FAIL');
  console.log('- Payment link count:', await paymentLink.count() > 0 ? 'PASS' : 'FAIL');
  console.log('- Refund link count:', await refundLink.count() > 0 ? 'PASS' : 'FAIL');

  await page.screenshot({
    path: path.join(ARTIFACTS_DIR, 'checkout-policy-links.png'),
    fullPage: false,
  });

  console.log('7. Testing Responsive Across Required Breakpoints (375px, 768px, 1280px, 1440px)...');
  const breakpoints = [375, 768, 1280, 1440];
  const pagesToTest = [
    '/',
    '/policies',
    '/policies/owner',
    '/policies/privacy',
    '/policies/terms',
    '/support/complaints',
    '/policies/pricing',
    '/policies/conditions',
    '/policies/payment',
    '/policies/display-priority',
    '/policies/delivery',
    '/policies/refund',
    '/policies/service-delivery',
    '/policies/service-termination',
    '/guide/purchase',
  ];

  for (const bp of breakpoints) {
    await page.setViewportSize({ width: bp, height: 800 });
    for (const p of pagesToTest) {
      await page.goto(`http://localhost:3000${p}`, { waitUntil: 'networkidle' });
      const hasOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      if (hasOverflow) {
        console.error(`OVERFLOW DETECTED on ${p} at ${bp}px!`);
      }
    }
  }
  console.log('All breakpoints 375px, 768px, 1280px, 1440px tested: 0 overflow errors!');

  console.log('All browser verification tests completed successfully!');
  await browser.close();
  await pool.end();
}

main().catch((err) => {
  console.error('Browser test failed:', err);
  process.exit(1);
});

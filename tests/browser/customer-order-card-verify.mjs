import { chromium } from '@playwright/test';
import { createHash, randomBytes } from 'node:crypto';
import { createRuntimePool } from '../../packages/database/dist/pool.js';

const accessHash = (value) => createHash('sha256').update(value).digest('hex');

(async () => {
  const pool = createRuntimePool();
  const publicCode = 'SS53D27C9865AB8E20';

  const orderRes = await pool.query(
    `SELECT o.id, o.customer_id, o.owner_telegram_snapshot 
     FROM orders o WHERE o.public_code = $1`,
    [publicCode]
  );

  const order = orderRes.rows[0];
  const sessionToken = randomBytes(32).toString('base64url');
  const sessionHash = accessHash(sessionToken);

  await pool.query(
    `INSERT INTO customer_web_sessions(session_hash, customer_id, owner_telegram, expires_at)
     VALUES($1, $2, $3, now() + interval '30 minutes')
     ON CONFLICT (session_hash) DO UPDATE SET expires_at = now() + interval '30 minutes'`,
    [sessionHash, order.customer_id, order.owner_telegram_snapshot]
  );

  await pool.query(
    `INSERT INTO customer_order_grants(session_hash, order_id)
     VALUES($1, $2)
     ON CONFLICT DO NOTHING`,
    [sessionHash, order.id]
  );

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
  });

  await context.addCookies([
    {
      name: 'customer_dev_session',
      value: sessionToken,
      url: 'http://localhost:3000',
      httpOnly: true,
      secure: false,
      sameSite: 'Lax',
    },
  ]);

  const page = await context.newPage();
  await page.goto(`http://localhost:3000/customer/orders/${publicCode}`, { waitUntil: 'networkidle' });

  // Full page desktop screenshot
  await page.screenshot({
    path: 'C:/Users/Pho/.gemini/antigravity/brain/9a515b42-7feb-48bf-8c25-117eab1617fd/customer-order-card-fullpage.png',
    fullPage: true,
  });

  await browser.close();
  await pool.end();
  console.log('Saved fullpage screenshot');
})();

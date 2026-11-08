import { expect } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { isolatedStack } from '../../../tests/browser/isolated-stack.mjs';
import { startQa } from '../../../tests/browser/harness.mjs';
import { isolatedLivePaidFixture } from '../../../packages/fulfillment/src/testing.ts';
import { FulfillmentEngine } from '../../../packages/fulfillment/src/index.ts';

process.env.APP_ENV = 'test';
process.env.NODE_ENV = 'development';
process.env.PAYMENT_RUNTIME_MODE = 'disabled';
process.env.PURCHASE_RUNTIME_MODE = 'disabled';
process.env.LIVE_READ_ONLY_CONSENT = 'false';
process.env.BOT_POLLING_ENABLED = 'false';

const db = await isolatedStack();
let qa;

try {
  process.env.NODE_ENV = 'test';
  process.env.PURCHASE_RUNTIME_MODE = 'live';
  const key = randomBytes(32).toString('base64');

  // Seed fixture 1: RECONCILING via legal engine purchase tick
  const fixture1 = await isolatedLivePaidFixture(db.pool, 1);
  const engine1 = new FulfillmentEngine(
    db.pool,
    {
      mode: 'LIVE',
      findHistoricalPurchase: async () => ({ kind: 'NOT_SUPPORTED' }),
      purchase: async () => ({ kind: 'AMBIGUOUS', httpStatus: null, reason: 'TRANSPORT_UNKNOWN' }),
    },
    {
      mode: 'LIVE',
      sendPrivate: async () => ({ kind: 'SENT', messageId: '123' }),
    },
    {
      enabled: true,
      mode: 'LIVE',
      fixtureTag: 'P08_LIVE',
      testOwnerIds: [],
      keyring: { qa: key },
      currentKeyVersion: 'qa',
      customer: fixture1.customer,
    },
  );
  await engine1.purchaseTick();

  // Seed fixture 2: Refund request
  const fixture2 = await isolatedLivePaidFixture(db.pool, 2);
  await db.pool.query(
    `INSERT INTO refund_requests(order_id, owner_telegram_snapshot, amount_vnd, currency, status, revision)
     SELECT id, owner_telegram_snapshot, total_snapshot_vnd, 'VND', 'REQUESTED', 1 FROM orders WHERE id=$1`,
    [fixture2.orderId],
  );

  qa = await startQa('p17-admin-order-resolution');
  const { page, step } = qa;

  await step('login using authorized real session', () => qa.login());

  // Test both viewports: 1440px desktop & 390px mobile
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1000 });

    await step(`${width}px orders page resolution tab`, async () => {
      await page.goto(qa.origin + '/orders?tab=resolutions');
      await qa.settle();
      await expect(page.locator('main')).toBeVisible();

      // Check that the resolution tab button is visible
      const resTab = page.getByRole('button', { name: /\u0110\u01a1n c\u1ea7n x\u1eed l\u00fd & Ho\u00e0n ti\u1ec1n/i });
      await expect(resTab).toBeVisible();

      // Check responsive width - no horizontal overflow
      const noOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      );
      expect(noOverflow).toBe(true);

      // Verify that "Chá» cÃ³ hÃ ng" or "Mua láº¡i" does NOT appear anywhere
      const bodyText = await page.locator('main').innerText();
      expect(bodyText).not.toMatch(/Ch\u1edd c\u00f3 h\u00e0ng/i);
      expect(bodyText).not.toMatch(/WAITING_FOR_STOCK/i);
      expect(bodyText).not.toMatch(/Mua l\u1ea1i/i);

      await qa.screenshot(`${width}-orders-resolutions-tab`);
    });
  }

  await page.setViewportSize({ width: 1440, height: 1000 });

  await step('view resolution drawer details and verify 3 independent states', async () => {
    await page.goto(qa.origin + '/orders?tab=resolutions');
    await qa.settle();

    // Verify row for fixture 2 (REFUND_REQUESTED) or fixture 1 (RECONCILING) is visible
    const row = page.getByText(fixture2.view.publicCode).first();
    await expect(row).toBeVisible();
    await expect(page.locator('main')).toContainText(fixture2.view.title);

    await row.click();
    await qa.settle();

    // Drawer should be open
    const drawer = page.getByRole('dialog', { name: /X\u1eed l\u00fd \u0111\u01a1n h\u00e0ng & ho\u00e0n ti\u1ec1n/i });
    await expect(drawer).toBeVisible();

    // Check 3 independent states
    await expect(drawer.getByText('1. Thanh to\u00e1n')).toBeVisible();
    await expect(drawer.getByText('2. Mua ngu\u1ed3n')).toBeVisible();
    await expect(drawer.getByText('3. Giao h\u00e0ng')).toBeVisible();

    // Check refund request card is visible for fixture 2
    await expect(drawer.getByText('Y\u00eau c\u1ea7u ho\u00e0n ti\u1ec1n t\u1eeb kh\u00e1ch')).toBeVisible();

    // Check that "Chá» cÃ³ hÃ ng" or "Mua láº¡i" or "HoÃ n tiá»n ngay" does NOT exist
    const drawerText = await drawer.innerText();
    expect(drawerText).not.toMatch(/Ch\u1edd c\u00f3 h\u00e0ng/i);
    expect(drawerText).not.toMatch(/WAITING_FOR_STOCK/i);
    expect(drawerText).not.toMatch(/Mua l\u1ea1i/i);
    expect(drawerText).not.toMatch(/Ho\u00e0n ti\u1ec1n ngay/i);

    const reviewBtn = drawer.getByRole('button', { name: /Ti\u1ebfp nh\u1eadn xem x\u00e9t/i });
    await expect(reviewBtn).toBeVisible();

    await qa.screenshot('1440-resolution-drawer-open');

    // Close drawer via Escape
    await page.keyboard.press('Escape');
    await qa.settle();
  });

  await qa.close();
} catch (error) {
  if (qa) await qa.close();
  throw error;
} finally {
  await db.close();
}



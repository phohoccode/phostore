import { chromium, expect } from '@playwright/test';
import path from 'node:path';

const origin = process.env.QA_ORIGIN || 'http://localhost:3000';
const artifactDir = 'C:/Users/Pho/.gemini/antigravity/brain/9a515b42-7feb-48bf-8c25-117eab1617fd';

async function run() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });

  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();

    console.log('1. Navigating to storefront on mobile (390x844)...');
    await page.goto(`${origin}/products`);
    await page.waitForLoadState('networkidle');

    // Find the toggle button
    const toggleBtn = page.getByRole('button', { name: /menu điều hướng/i });
    await expect(toggleBtn).toBeVisible();

    // Check initial closed state
    const drawer = page.locator('#mobile-navigation-drawer');
    await expect(drawer).toHaveClass(/grid-rows-\[0fr\]/);
    await expect(drawer).toHaveClass(/opacity-0/);

    // Initial screenshot (closed)
    await page.screenshot({
      path: path.join(artifactDir, 'mobile-drawer-closed.png'),
    });
    console.log('Saved mobile-drawer-closed.png');

    console.log('2. Clicking menu button to open drawer...');
    await toggleBtn.click();

    // Wait for animation to transition to open state
    await expect(drawer).toHaveClass(/grid-rows-\[1fr\]/);
    await expect(drawer).toHaveClass(/opacity-100/);

    await expect.poll(() => page.evaluate(() => document.documentElement.style.overflow)).toBe('hidden');

    // Wait for smooth cubic-bezier animation to settle
    await page.waitForTimeout(350);

    // Verify menu items inside drawer are visible
    await expect(drawer.getByRole('link', { name: /Trang chủ/i })).toBeVisible();
    await expect(drawer.getByRole('link', { name: /Sản phẩm/i })).toBeVisible();
    await expect(drawer.getByRole('link', { name: /Giỏ hàng/i })).toBeVisible();
    await expect(drawer.getByRole('link', { name: /Đơn hàng/i })).toBeVisible();

    // Take screenshot of opened drawer with animation
    await page.screenshot({
      path: path.join(artifactDir, 'mobile-drawer-open-animated.png'),
    });
    console.log('Saved mobile-drawer-open-animated.png');

    console.log('3. Clicking toggle button again to close drawer...');
    await toggleBtn.click();

    // Wait for transition to complete
    await expect(drawer).toHaveClass(/grid-rows-\[0fr\]/);
    await expect(drawer).toHaveClass(/opacity-0/);

    // Verify body scroll is restored
    await expect.poll(() => page.evaluate(() => document.documentElement.style.overflow)).toBe('');

    console.log('4. Re-opening the drawer after scrolling and testing Escape...');
    await page.goto(origin);
    await page.evaluate(() => window.scrollTo(0, 280));
    const scrollPosition = await page.evaluate(() => window.scrollY);
    expect(scrollPosition).toBeGreaterThan(0);
    await toggleBtn.click();
    await expect(drawer).toHaveClass(/grid-rows-\[1fr\]/);
    await expect(drawer.getByRole('link', { name: 'Trang chủ' })).toBeInViewport({ ratio: 1 });
    await expect(toggleBtn).toBeInViewport({ ratio: 1 });
    await page.keyboard.press('Escape');
    await expect(drawer).toHaveClass(/grid-rows-\[0fr\]/);
    expect(await page.evaluate(() => window.scrollY)).toBe(scrollPosition);

    console.log('ALL DRAWER ANIMATION TESTS PASSED SUCCESSFULLY!');
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error('Test error:', err);
  process.exit(1);
});

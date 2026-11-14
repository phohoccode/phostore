import { chromium } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';

const VIEWPORTS = [
  { name: 'iPhone-SE-320', width: 320, height: 568 },
  { name: 'Android-360', width: 360, height: 800 },
  { name: 'iPhone-12mini-375', width: 375, height: 812 },
  { name: 'iPhone-14-390', width: 390, height: 844 },
  { name: 'iPhone-15ProMax-430', width: 430, height: 932 },
  { name: 'iPad-Mini-768', width: 768, height: 1024 },
  { name: 'iPad-Landscape-1024', width: 1024, height: 768 },
  { name: 'MacBook-1440', width: 1440, height: 900 },
];

async function main() {
  const artifactDir = path.resolve('.qa-artifacts/interactions-qa');
  await fs.mkdir(artifactDir, { recursive: true });

  const browser = await chromium.launch({ headless: true });

  // 1. Test Product Detail Page across all viewports
  console.log('\n=== Testing Product Detail Page (Long Content) ===');
  const productSlug = 'product-d601ef6c-7852-435d-8ad8-f49538da4713';
  for (const vp of VIEWPORTS) {
    const context = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      deviceScaleFactor: 2,
    });
    const page = await context.newPage();
    await page.goto(`http://localhost:3000/products/${productSlug}`, { waitUntil: 'networkidle', timeout: 15000 });

    const overflow = await page.evaluate(() => {
      const docWidth = document.documentElement.scrollWidth;
      const winWidth = window.innerWidth;
      return { docWidth, winWidth, hasOverflow: docWidth > winWidth + 1 };
    });

    const shotPath = path.join(artifactDir, `${vp.name}_product_detail.png`);
    await page.screenshot({ path: shotPath, fullPage: false });

    console.log(`  ${overflow.hasOverflow ? 'FAIL ❌' : 'PASS ✅'} ${vp.name} -> doc: ${overflow.docWidth}px, win: ${overflow.winWidth}px`);
    await context.close();
  }

  // 2. Test Mobile Header Drawer Toggle & Interactions on iPhone SE (320px)
  console.log('\n=== Testing Mobile Header Drawer Interaction (320px) ===');
  {
    const context = await browser.newContext({
      viewport: { width: 320, height: 568 },
      deviceScaleFactor: 2,
    });
    const page = await context.newPage();
    await page.goto('http://localhost:3000/', { waitUntil: 'networkidle', timeout: 15000 });

    // Click hamburger button
    const toggleBtn = page.locator('button[aria-label="Toggle navigation menu"]');
    await toggleBtn.click();
    await page.waitForTimeout(300);

    const drawerOverflow = await page.evaluate(() => {
      const docWidth = document.documentElement.scrollWidth;
      const winWidth = window.innerWidth;
      return { docWidth, winWidth, hasOverflow: docWidth > winWidth + 1 };
    });

    const shotPath = path.join(artifactDir, '320px_mobile_drawer_open.png');
    await page.screenshot({ path: shotPath, fullPage: false });

    console.log(`  ${drawerOverflow.hasOverflow ? 'FAIL ❌' : 'PASS ✅'} Drawer Open (320px) -> doc: ${drawerOverflow.docWidth}px, win: ${drawerOverflow.winWidth}px`);

    // Click again to close
    await toggleBtn.click();
    await page.waitForTimeout(300);
    await context.close();
  }

  // 3. Test Cart Add & View on 320px and 375px
  console.log('\n=== Testing Cart View With Populated Item (320px & 375px) ===');
  for (const w of [320, 375]) {
    const context = await browser.newContext({
      viewport: { width: w, height: 667 },
      deviceScaleFactor: 2,
    });
    const page = await context.newPage();

    // Navigate to product and click "Thêm vào giỏ"
    await page.goto(`http://localhost:3000/products/${productSlug}`, { waitUntil: 'networkidle', timeout: 15000 });
    const addToCartBtn = page.locator('button:has-text("Thêm vào giỏ")');
    if (await addToCartBtn.isVisible()) {
      await addToCartBtn.click();
      await page.waitForTimeout(400);
    }

    // Go to cart
    await page.goto('http://localhost:3000/cart', { waitUntil: 'networkidle', timeout: 15000 });

    const cartOverflow = await page.evaluate(() => {
      const docWidth = document.documentElement.scrollWidth;
      const winWidth = window.innerWidth;
      return { docWidth, winWidth, hasOverflow: docWidth > winWidth + 1 };
    });

    const shotPath = path.join(artifactDir, `${w}px_cart_populated.png`);
    await page.screenshot({ path: shotPath, fullPage: false });

    console.log(`  ${cartOverflow.hasOverflow ? 'FAIL ❌' : 'PASS ✅'} Cart Populated (${w}px) -> doc: ${cartOverflow.docWidth}px, win: ${cartOverflow.winWidth}px`);
    await context.close();
  }

  await browser.close();
  console.log('\nAll Interactive QA Tests Completed!');
}

main().catch(console.error);


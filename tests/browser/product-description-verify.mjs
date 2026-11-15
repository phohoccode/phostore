import { chromium } from '@playwright/test';

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();

  const consoleLogs = [];
  const consoleErrors = [];
  const pageErrors = [];

  page.on('console', msg => {
    const text = msg.text();
    consoleLogs.push({ type: msg.type(), text });
    if (msg.type() === 'error') {
      consoleErrors.push(text);
      console.log('CONSOLE ERROR:', text);
    }
  });

  page.on('pageerror', err => {
    pageErrors.push(err.message);
    console.log('PAGE ERROR:', err.message);
  });

  const url = 'http://localhost:3000/products/product-d601ef6c-7852-435d-8ad8-f49538da4713';
  console.log(`Navigating to ${url}...`);

  const response = await page.goto(url, { waitUntil: 'networkidle' });
  console.log(`HTTP Status: ${response.status()}`);

  // 1. Verify ProductDescription element exists
  const descContainer = page.locator('.product-description');
  const count = await descContainer.count();
  console.log(`Found .product-description containers: ${count}`);

  if (count === 0) {
    throw new Error('No .product-description found on page!');
  }

  // 2. Verify list elements
  const ulCount = await descContainer.locator('ul').count();
  const olCount = await descContainer.locator('ol').count();
  const liCount = await descContainer.locator('li').count();
  console.log(`Rendered lists: <ul> count = ${ulCount}, <ol> count = ${olCount}, <li> count = ${liCount}`);

  // 3. Verify Google Drive link & attributes
  const driveLink = descContainer.locator('a[href*="drive.google.com"]');
  const hasDriveLink = (await driveLink.count()) > 0;
  console.log(`Google Drive link exists: ${hasDriveLink}`);

  if (hasDriveLink) {
    const target = await driveLink.getAttribute('target');
    const rel = await driveLink.getAttribute('rel');
    console.log(`Drive link target: "${target}", rel: "${rel}"`);
  }

  // 4. Test Viewports and Horizontal Overflow check (320px, 375px, 768px, 1280px)
  const viewports = [
    { width: 320, height: 600, name: 'Mobile 320px' },
    { width: 375, height: 667, name: 'Mobile 375px' },
    { width: 768, height: 1024, name: 'Tablet 768px' },
    { width: 1280, height: 800, name: 'Desktop 1280px' },
  ];

  for (const vp of viewports) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.waitForTimeout(300);

    const hasHorizontalOverflow = await page.evaluate(() => {
      return document.documentElement.scrollWidth > document.documentElement.clientWidth;
    });

    const descOverflow = await page.evaluate(() => {
      const el = document.querySelector('.product-description');
      if (!el) return false;
      return el.scrollWidth > el.clientWidth;
    });

    console.log(
      `Viewport ${vp.name}: Document overflow = ${hasHorizontalOverflow}, Description overflow = ${descOverflow}`
    );
  }

  // 5. Test Keyboard Focus on link
  if (hasDriveLink) {
    await driveLink.focus();
    const isFocused = await driveLink.evaluate(el => document.activeElement === el);
    console.log(`Drive link keyboard focusable: ${isFocused}`);
  }

  console.log('\n--- Console Summary ---');
  console.log(`Total console messages: ${consoleLogs.length}`);
  console.log(`Total console errors: ${consoleErrors.length}`);
  console.log(`Total page errors: ${pageErrors.length}`);

  if (consoleErrors.length > 0) {
    console.log('Console Errors detail:');
    consoleErrors.forEach((e, i) => console.log(`  [${i + 1}] ${e}`));
  }

  // Take a full screenshot
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.screenshot({
    path: 'C:/Users/Pho/.gemini/antigravity/brain/9a515b42-7feb-48bf-8c25-117eab1617fd/product-detail.png',
    fullPage: true,
  });
  console.log('Saved screenshot to product-detail.png');

  await browser.close();
  console.log('Verification completed successfully!');
})();

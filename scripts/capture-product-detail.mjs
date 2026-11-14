import { chromium } from '@playwright/test';
import fs from 'node:fs';

const VIEWPORTS = [
  { name: 'mobile-320', width: 320, height: 568 },
  { name: 'mobile-360', width: 360, height: 800 },
  { name: 'mobile-374', width: 374, height: 840 },
  { name: 'mobile-390', width: 390, height: 844 },
  { name: 'mobile-430', width: 430, height: 932 },
  { name: 'tablet-768', width: 768, height: 1024 },
  { name: 'desktop-1440', width: 1440, height: 900 },
];

async function run(prefix = 'baseline') {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 374, height: 840 } });

  await page.goto('http://localhost:3000/products', { waitUntil: 'networkidle' });
  const firstProductLink = await page.locator('article.group a[href^="/products/"]').first().getAttribute('href');
  console.log('Testing with product:', firstProductLink);

  const outDir = '.qa-artifacts/product-detail';
  if (!fs.existsSync(outDir)) {
    fs.mkdirSync(outDir, { recursive: true });
  }

  for (const vp of VIEWPORTS) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.goto(`http://localhost:3000${firstProductLink}`, { waitUntil: 'networkidle' });

    // Check horizontal overflow
    const overflow = await page.evaluate(() => {
      return document.documentElement.scrollWidth > window.innerWidth;
    });

    // Check thumbnail height
    const thumbBox = await page.locator('.lg\\:col-span-5').first().boundingBox();

    console.log(`[${vp.name} - ${vp.width}x${vp.height}] overflow: ${overflow ? 'FAIL' : 'PASS'}, thumbBox height: ${thumbBox ? Math.round(thumbBox.height) : 'N/A'}`);

    await page.screenshot({ path: `${outDir}/${prefix}-${vp.name}-viewport.png`, fullPage: false });
    await page.screenshot({ path: `${outDir}/${prefix}-${vp.name}-full.png`, fullPage: true });
  }

  await browser.close();
  console.log(`Saved screenshots to ${outDir}/`);
}

const arg = process.argv[2] || 'baseline';
run(arg).catch(err => {
  console.error(err);
  process.exit(1);
});

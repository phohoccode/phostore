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

const ROUTES = [
  '/',
  '/products',
  '/cart',
  '/checkout',
  '/login',
  '/register',
  '/forgot-password',
  '/customer/orders/open',
];

async function main() {
  const artifactDir = path.resolve('.qa-artifacts/responsive-qa');
  await fs.mkdir(artifactDir, { recursive: true });

  const browser = await chromium.launch({ headless: true });
  const results = [];

  for (const vp of VIEWPORTS) {
    console.log(`\n=== Testing Viewport: ${vp.name} (${vp.width}x${vp.height}) ===`);
    const context = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      deviceScaleFactor: 2,
    });
    const page = await context.newPage();

    for (const route of ROUTES) {
      const url = `http://localhost:3000${route}`;
      try {
        await page.goto(url, { waitUntil: 'networkidle', timeout: 15000 });
      } catch {
        // Fallback to load event if networkidle takes longer
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 10000 });
      }

      // Check overflow
      const overflowData = await page.evaluate(() => {
        const docWidth = document.documentElement.scrollWidth;
        const winWidth = window.innerWidth;
        const hasOverflow = docWidth > winWidth + 1; // 1px threshold for subpixel render

        let culprit = null;
        if (hasOverflow) {
          const allElements = document.querySelectorAll('*');
          for (const el of allElements) {
            const rect = el.getBoundingClientRect();
            if (rect.right > winWidth + 1) {
              culprit = {
                tagName: el.tagName,
                className: el.className?.toString().slice(0, 100) || '',
                right: rect.right,
                width: rect.width,
              };
              break;
            }
          }
        }

        return {
          docWidth,
          winWidth,
          hasOverflow,
          culprit,
        };
      });

      const routeName = route === '/' ? 'home' : route.replace(/[^a-zA-Z0-9]/g, '_');
      const shotPath = path.join(artifactDir, `${vp.name}_${routeName}.png`);
      await page.screenshot({ path: shotPath, fullPage: false });

      const result = {
        viewport: vp.name,
        width: vp.width,
        height: vp.height,
        route,
        docWidth: overflowData.docWidth,
        winWidth: overflowData.winWidth,
        hasOverflow: overflowData.hasOverflow,
        culprit: overflowData.culprit,
        screenshot: shotPath,
      };

      results.push(result);
      const statusIcon = result.hasOverflow ? 'FAIL ❌' : 'PASS ✅';
      console.log(`  ${statusIcon} ${route} -> scrollWidth: ${result.docWidth}px, innerWidth: ${result.winWidth}px`);
      if (result.hasOverflow && result.culprit) {
        console.log(`     Culprit: <${result.culprit.tagName} class="${result.culprit.className}"> right: ${result.culprit.right}px`);
      }
    }

    await context.close();
  }

  await browser.close();

  const reportFile = path.join(artifactDir, 'results.json');
  await fs.writeFile(reportFile, JSON.stringify(results, null, 2));
  console.log(`\nQA Finished! Full report written to ${reportFile}`);
}

main().catch(console.error);


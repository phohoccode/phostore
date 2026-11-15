import { chromium } from '@playwright/test';

(async () => {
  const browser = await chromium.launch({ headless: true });
  // Viewport with standard desktop size
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });

  await page.goto('http://localhost:3000/products');
  await page.waitForTimeout(1000);

  // Check initial state
  const state0 = await page.evaluate(() => {
    return {
      scrollHeight: document.documentElement.scrollHeight,
      clientHeight: document.documentElement.clientHeight,
      isScrollable: document.documentElement.scrollHeight > document.documentElement.clientHeight,
      scrollY: window.scrollY,
      headerTop: document.querySelector('header').getBoundingClientRect().top
    };
  });
  console.log('0. Initial state:', state0);

  // Scroll down 400px
  await page.evaluate(() => window.scrollTo(0, 400));
  await page.waitForTimeout(200);

  const state1 = await page.evaluate(() => {
    return {
      scrollY: window.scrollY,
      headerTop: document.querySelector('header').getBoundingClientRect().top
    };
  });
  console.log('1. Scrolled down 400px:', state1);

  // Only body.overflow = hidden
  await page.evaluate(() => {
    document.body.style.overflow = 'hidden';
  });

  const state2 = await page.evaluate(() => {
    return {
      scrollY: window.scrollY,
      headerTop: document.querySelector('header').getBoundingClientRect().top,
      canScrollWithWheel: false // will test with mouse.wheel next
    };
  });
  console.log('2. After body.overflow = hidden:', state2);

  // Try scrolling down with mouse wheel
  await page.mouse.wheel(0, 300);
  await page.waitForTimeout(300);

  const state3 = await page.evaluate(() => {
    return {
      scrollY: window.scrollY,
      headerTop: document.querySelector('header').getBoundingClientRect().top,
    };
  });
  console.log('3. After mouse wheel attempt (should remain 400):', state3);

  // Now test on mobile viewport
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => window.scrollTo(0, 300));
  console.log('4. Mobile scrollY before drawer:', await page.evaluate(() => window.scrollY));

  // Click hamburger menu
  const menuBtn = page.locator('button[aria-label="Mở menu điều hướng"]');
  await menuBtn.click();
  await page.waitForTimeout(400);

  const stateMobile = await page.evaluate(() => {
    const drawer = document.getElementById('mobile-navigation-drawer');
    const header = document.querySelector('header');
    return {
      scrollY: window.scrollY,
      headerTop: header.getBoundingClientRect().top,
      drawerTop: drawer ? drawer.getBoundingClientRect().top : null,
      drawerHeight: drawer ? drawer.getBoundingClientRect().height : null,
      drawerVisible: drawer ? (drawer.getBoundingClientRect().top >= 0 && drawer.getBoundingClientRect().top < 200) : false
    };
  });
  console.log('5. Mobile state with drawer opened (currently with body.overflow=hidden in script):', stateMobile);

  await page.screenshot({ path: 'C:/Users/Pho/.gemini/antigravity/brain/9a515b42-7feb-48bf-8c25-117eab1617fd/mobile-drawer-fixed-test.png' });

  await browser.close();
})();

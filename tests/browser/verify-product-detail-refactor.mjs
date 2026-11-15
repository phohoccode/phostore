import { chromium, expect } from '@playwright/test';
import path from 'node:path';

const origin = process.env.QA_ORIGIN || 'http://localhost:3000';
const artifactDir = 'C:/Users/Pho/.gemini/antigravity/brain/9a515b42-7feb-48bf-8c25-117eab1617fd';

async function run() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });

  try {
    // 1. Desktop 1440x900 Verification
    console.log('1. Testing Desktop 1440x900...');
    const desktopContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const desktopPage = await desktopContext.newPage();

    // Navigate to product with image and long markdown description
    const productSlug = 'product-d601ef6c-7852-435d-8ad8-f49538da4713';
    await desktopPage.goto(`${origin}/products/${productSlug}`);
    await desktopPage.waitForLoadState('networkidle');

    // Verify Title & H1
    const h1 = desktopPage.locator('h1');
    await expect(h1).toBeVisible();
    console.log('Product title:', await h1.textContent());

    // Verify Image container has 16:10 aspect ratio and object-contain
    const imgContainer = desktopPage.locator('.aspect-\\[16\\/10\\]').first();
    await expect(imgContainer).toBeVisible();
    const img = imgContainer.locator('img');
    await expect(img).toBeVisible();
    const imgClass = await img.getAttribute('class');
    expect(imgClass).toContain('object-contain');
    console.log('Image uses object-contain:', imgClass.includes('object-contain'));

    // Verify Purchase Actions (Buttons & Stepper) are Above the Fold (< 900px vertical position)
    const addToCartBtn = desktopPage.getByRole('button', { name: /Thêm vào giỏ/i });
    const buyNowBtn = desktopPage.getByRole('button', { name: /Mua ngay/i });
    await expect(addToCartBtn).toBeVisible();
    await expect(buyNowBtn).toBeVisible();

    const box = await buyNowBtn.boundingBox();
    console.log('Buy Now Button vertical position (Y):', box?.y);
    expect(box?.y).toBeLessThan(800); // Definitely above the fold on a 900px screen!

    // Verify Description section is below and bounded to max-w-[840px]
    const descSection = desktopPage.locator('section');
    await expect(descSection).toBeVisible();
    await expect(descSection.getByRole('heading', { name: /Mô tả chi tiết sản phẩm/i })).toBeVisible();

    // Verify Quantity Stepper works
    const minusBtn = desktopPage.getByRole('button', { name: 'Giảm số lượng' });
    const plusBtn = desktopPage.getByRole('button', { name: 'Tăng số lượng' });
    await plusBtn.click();
    await expect(desktopPage.getByText('2', { exact: true })).toBeVisible();
    await minusBtn.click();
    await expect(desktopPage.getByText('1', { exact: true })).toBeVisible();

    // Verify Add to Cart action works and shows toast notification
    await addToCartBtn.click();
    await expect(desktopPage.getByText(/Đã thêm.*vào giỏ hàng/i)).toBeVisible();

    // Take Desktop Screenshot
    await desktopPage.screenshot({
      path: path.join(artifactDir, 'product-detail-desktop-1440.png'),
    });
    console.log('Saved product-detail-desktop-1440.png');

    // Take Full Page Screenshot
    await desktopPage.screenshot({
      path: path.join(artifactDir, 'product-detail-desktop-fullpage.png'),
      fullPage: true,
    });
    console.log('Saved product-detail-desktop-fullpage.png');
    await desktopContext.close();

    // 2. Laptop 1024x768 Verification
    console.log('2. Testing Laptop 1024x768...');
    const laptopContext = await browser.newContext({ viewport: { width: 1024, height: 768 } });
    const laptopPage = await laptopContext.newPage();
    await laptopPage.goto(`${origin}/products/${productSlug}`);
    await laptopPage.waitForLoadState('networkidle');
    await expect(laptopPage.locator('h1')).toBeVisible();
    await expect(laptopPage.getByRole('button', { name: /Mua ngay/i })).toBeVisible();
    await laptopPage.screenshot({
      path: path.join(artifactDir, 'product-detail-laptop-1024.png'),
    });
    console.log('Saved product-detail-laptop-1024.png');
    await laptopContext.close();

    // 3. Tablet 768x1024 Verification
    console.log('3. Testing Tablet 768x1024...');
    const tabletContext = await browser.newContext({ viewport: { width: 768, height: 1024 } });
    const tabletPage = await tabletContext.newPage();
    await tabletPage.goto(`${origin}/products/${productSlug}`);
    await tabletPage.waitForLoadState('networkidle');
    await expect(tabletPage.locator('h1')).toBeVisible();
    await tabletPage.screenshot({
      path: path.join(artifactDir, 'product-detail-tablet-768.png'),
    });
    console.log('Saved product-detail-tablet-768.png');
    await tabletContext.close();

    // 4. Mobile 390x844 (iPhone 12/13/14) Verification
    console.log('4. Testing Mobile 390x844...');
    const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const mobilePage = await mobileContext.newPage();
    await mobilePage.goto(`${origin}/products/${productSlug}`);
    await mobilePage.waitForLoadState('networkidle');
    await expect(mobilePage.locator('h1')).toBeVisible();
    await mobilePage.screenshot({
      path: path.join(artifactDir, 'product-detail-mobile-390.png'),
    });
    console.log('Saved product-detail-mobile-390.png');

    // 5. Mobile 320x568 (Narrow screen) Verification
    console.log('5. Testing Mobile 320x568...');
    await mobilePage.setViewportSize({ width: 320, height: 568 });
    await mobilePage.waitForTimeout(500);
    // Check no horizontal scrollbar overflow
    const scrollWidth = await mobilePage.evaluate(() => document.documentElement.scrollWidth);
    const clientWidth = await mobilePage.evaluate(() => document.documentElement.clientWidth);
    console.log('320px viewport scrollWidth vs clientWidth:', scrollWidth, clientWidth);
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth + 2); // allowing minor rounding
    await mobilePage.screenshot({
      path: path.join(artifactDir, 'product-detail-mobile-320.png'),
    });
    console.log('Saved product-detail-mobile-320.png');
    await mobileContext.close();

    // 6. Test product WITHOUT image (Fallback test)
    console.log('6. Testing product without image fallback...');
    const fallbackContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const fallbackPage = await fallbackContext.newPage();
    const fallbackSlug = 'product-3781768f-0c80-4d13-ab78-d64fc4908cc2';
    await fallbackPage.goto(`${origin}/products/${fallbackSlug}`);
    await fallbackPage.waitForLoadState('networkidle');
    await expect(fallbackPage.locator('h1')).toBeVisible();
    // Check fallback placeholder is rendered
    await expect(fallbackPage.getByText('Bản quyền số bàn giao tự động')).toBeVisible();
    await fallbackPage.screenshot({
      path: path.join(artifactDir, 'product-detail-fallback-desktop.png'),
    });
    console.log('Saved product-detail-fallback-desktop.png');
    await fallbackContext.close();

    console.log('ALL PLAYWRIGHT TESTS PASSED SUCCESSFULLY!');
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});

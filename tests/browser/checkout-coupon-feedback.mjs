import assert from 'node:assert/strict';
import { chromium, expect } from '@playwright/test';

// All APIs are intercepted: this regression test never creates real orders.
const origin = process.env.QA_ORIGIN || 'http://localhost:3000';
assert.match(origin, /^http:\/\/localhost:(3000|3100)$/);
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await context.newPage();
const item = {
  productId: '00000000-0000-4000-8000-000000000001',
  slug: 'coupon-test', title: 'Coupon test product', priceVnd: 115000, quantity: 1,
};
const requests = [];
const pageErrors = [];
let errorCode = 'DISCOUNT_NOT_APPLICABLE';
let offline = false;
let createCalls = 0;
let checkoutError = 'TEST_UNEXPECTED_CHECKOUT';
page.on('pageerror', (error) => pageErrors.push(error.message));
await page.addInitScript((cartItem) => {
  localStorage.setItem('phostore_cart_state_v2', JSON.stringify({ items: [cartItem], paidTokens: [] }));
  sessionStorage.setItem('phostore_checkout_draft_v1', JSON.stringify({
    ...cartItem, currency: 'VND', cartLineId: cartItem.productId,
    createdAt: new Date().toISOString(), version: 1, quotedPriceVnd: cartItem.priceVnd,
  }));
}, item);

await page.route('**/api/**', async (route) => {
  const path = new URL(route.request().url()).pathname;
  const reply = (data, status = 200) => route.fulfill({
    status, contentType: 'application/json', body: JSON.stringify(data),
  });
  if (path === '/api/customer/auth/session') {
    return reply({ data: { authenticated: true, customerId: 'coupon-test', csrfToken: 'test-csrf' } });
  }
  if (path === '/api/promotions') {
    return reply({ data: { items: [{ code: 'CHATGPT', discountType: 'PERCENT', discountValue: 10, minOrderVnd: 0 }] } });
  }
  if (path === '/api/checkout/quote') {
    const payload = route.request().postDataJSON();
    requests.push(payload);
    if (payload.discountCode) {
      if (offline) return route.abort('failed');
      if (errorCode) return reply({ error: { code: errorCode } }, 422);
    }
    const discounted = Boolean(payload.discountCode);
    return reply({ data: {
      currency: 'VND', subtotalVnd: 115000, discountVnd: discounted ? 11500 : 0,
      appliedCode: discounted ? { code: payload.discountCode, discountVnd: 11500 } : null,
      quoteToken: 'test-quote', totalVnd: discounted ? 103500 : 115000,
      lines: [{ ...item, unitPriceVnd: 115000, lineTotalVnd: 115000, availableStock: 20, version: 1 }],
      quotedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 60000).toISOString(),
      checkoutAllowed: true, checkoutBlockReason: null,
    } });
  }
  if (path === '/api/checkout') {
    createCalls += 1;
    return reply({ error: checkoutError }, 503);
  }
  return reply({ data: { items: [], announcements: [] } });
});

try {
  await page.goto(origin + '/checkout');
  await page.waitForLoadState('networkidle');
  const input = page.getByRole('textbox', { name: 'Nhập mã giảm giá' });
  const apply = page.getByRole('button', { name: 'Áp dụng', exact: true });
  const toast = page.locator('[data-toast="error"]');
  const inlineError = page.locator('#coupon-error-msg');
  await expect(input).toBeEnabled({ timeout: 30000 });
  await expect.poll(() => requests.length).toBeGreaterThan(0);
  await expect(apply).toBeDisabled();
  await page.clock.install();
  await page.clock.pauseAt(new Date());
  const cases = [
    ['DISCOUNT_NOT_APPLICABLE', 'Mã giảm giá không áp dụng cho sản phẩm trong đơn hàng này.'],
    ['DISCOUNT_NOT_APPLICABLE', 'Mã giảm giá không áp dụng cho sản phẩm trong đơn hàng này.'],
    ['DISCOUNT_INVALID', 'Mã giảm giá không hợp lệ hoặc không tồn tại.'],
    ['DISCOUNT_UNAVAILABLE', 'Mã giảm giá hiện chưa có hiệu lực hoặc đã hết hạn sử dụng.'],
    ['DISCOUNT_MIN_ORDER', 'Đơn hàng chưa đạt giá trị tối thiểu để áp dụng mã giảm giá này.'],
    ['DISCOUNT_LIMIT_REACHED', 'Mã giảm giá đã hết lượt sử dụng hoặc vượt quá giới hạn của tài khoản.'],
    ['DISCOUNT_PAYMENT_MINIMUM', 'Số tiền thanh toán sau giảm không đạt mức tối thiểu qua cổng ngân hàng.'],
    ['DISCOUNT_RATE_LIMITED', 'Bạn đang thao tác thử mã quá nhanh. Vui lòng thử lại sau giây lát.'],
    ['DISCOUNTS_UNAVAILABLE', 'Hệ thống mã giảm giá đang tạm thời bảo trì.'],
  ];
  for (const [index, [code, message]] of cases.entries()) {
    errorCode = code;
    if (index === 1) await page.setViewportSize({ width: 390, height: 844 });
    const before = requests.length;
    if (index === 0) {
      await page.getByRole('button', { name: 'Ưu đãi hiện có' }).click();
      await page.getByRole('button', { name: 'Dùng mã', exact: true }).click();
    } else {
      await input.fill(' chatgpt ');
      if (index === 2) await input.press('Enter');
      else await apply.click();
    }
    await expect(toast).toHaveCount(1);
    await expect(toast).toContainText('Không thể áp dụng mã giảm giá');
    await expect(toast).toContainText(message);
    await expect(inlineError).toHaveText(message);
    await expect(apply).toBeEnabled();
    await page.clock.runFor(400);
    await expect.poll(async () => {
      const bounds = await toast.boundingBox();
      return Boolean(bounds && bounds.x >= 0 && bounds.x + bounds.width <= page.viewportSize().width);
    }).toBe(true);
    // A rejected coupon causes exactly one base-quote recovery, with no
    // effect-triggered retry that would erase the error or abort recovery.
    await page.clock.runFor(100);
    assert.equal(requests.length - before, 2, `${code}: duplicate quote requests ${JSON.stringify(requests.slice(before))}`);
    assert.equal(requests[before].discountCode, 'CHATGPT');
    assert.equal(requests[before + 1].discountCode, undefined);
    if (index === 0) {
      await page.clock.fastForward(8001);
      await expect(toast).toHaveCount(0);
      await expect(inlineError).toHaveText(message);
    } else {
      await toast.getByRole('button', { name: 'Đóng thông báo' }).click();
      await expect(toast).toHaveCount(0);
    }
  }

  offline = true;
  await apply.click();
  await expect(toast).toContainText('Không thể kết nối đến máy chủ thanh toán');
  await expect(inlineError).toContainText('Vui lòng kiểm tra lại mạng.');
  await expect(apply).toBeEnabled();

  offline = false;
  errorCode = null;
  await apply.click();
  await expect(toast).toHaveCount(0);
  await expect(inlineError).toHaveCount(0);
  await expect(page.getByText('(Tiết kiệm 11.500 ₫)', { exact: true })).toBeVisible();
  const beforeRefresh = requests.length;
  await page.clock.fastForward(60001);
  await expect.poll(() => requests.length).toBe(beforeRefresh + 1);
  assert.equal(requests.at(-1).discountCode, 'CHATGPT');
  await expect(page.getByText('(Tiết kiệm 11.500 ₫)', { exact: true })).toBeVisible();
  const beforeRemove = requests.length;
  await page.getByRole('button', { name: 'Gỡ mã giảm giá' }).click();
  await expect(apply).toBeEnabled();
  await page.clock.runFor(100);
  assert.equal(requests.length - beforeRemove, 1);
  assert.equal(requests.at(-1).discountCode, undefined);
  assert.equal(createCalls, 0, 'Applying a coupon must not submit the checkout form');
  // The API fixtures use wall-clock expiry; restore Date before submitting
  // after the accelerated quote-refresh checks above.
  await page.clock.setSystemTime(new Date());
  const submit = page.getByRole('button', { name: /Tạo mã thanh toán VietQR/ });
  const maintenanceMessage = 'Cửa hàng đang tạm dừng nhận đơn mới. Vui lòng thử lại sau.';
  for (const error of ['SALES_MAINTENANCE', { code: 'SALES_MAINTENANCE' }]) {
    checkoutError = error;
    await expect(submit).toBeEnabled();
    await submit.click();
    await expect(toast).toHaveCount(1);
    await expect(toast).toContainText('Cửa hàng tạm dừng nhận đơn');
    await expect(toast).toContainText(maintenanceMessage);
    await expect(page.locator('form').getByText(maintenanceMessage, { exact: true })).toBeVisible();
    await expect(page.getByText('Máy chủ thanh toán đang gặp sự cố. Vui lòng thử lại sau.', { exact: true })).toHaveCount(0);
    await expect(submit).toBeEnabled();
    await expect(page).toHaveURL(origin + '/checkout');
  }
  assert.equal(createCalls, 2);
  assert.deepEqual(pageErrors, []);
  console.log('PASS: coupon feedback, maintenance toast and inline message for both API error formats, repeat checkout attempts');
} catch (error) {
  console.error(JSON.stringify({ requests, pageErrors, text: await page.locator('main').innerText() }));
  throw error;
} finally {
  await context.close();
  await browser.close();
}

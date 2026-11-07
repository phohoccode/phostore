// Isolated browser response fixtures only; no refresh reaches the supplier.
import assert from 'node:assert/strict';
import { expect } from '@playwright/test';
import { startQa } from './harness.mjs';

const qa = await startQa('p13-supplier-wallet-isolated');
const { page, step } = qa;
let balance = null, checkedAt = null, errorCode = null, fail = false, amount = 0;
let refreshCalls = 0, snapshotCalls = 0;
const dto = () => ({
  supplierBalanceVnd: balance, supplierBalanceCheckedAt: checkedAt,
  lowBalanceThresholdVnd: 100000, isLowBalance: balance === null ? null : balance < 100000,
  freshness: balance === null ? 'UNKNOWN' : errorCode ? 'STALE' : 'FRESH',
  lastErrorCode: errorCode, recentTransactions: [],
});
await page.route('**/api/admin/supplier/wallet', async route => {
  snapshotCalls++;
  await route.fulfill({ status: 200, json: { data: dto(), requestId: 'p13-isolated-read' } });
});
await page.route('**/api/admin/supplier/wallet/refresh', async route => {
  refreshCalls++;
  assert.equal(route.request().method(), 'POST');
  assert.ok(route.request().headers()['x-csrf-token']);
  assert.equal(route.request().headers()['x-partner-api-key'], undefined);
  await new Promise(resolve => setTimeout(resolve, 300));
  if (fail) {
    errorCode = 'SUPPLIER_HTTP_500';
    await route.fulfill({ status: 502, json: { error: { code: errorCode }, requestId: 'p13-isolated-error' } });
  } else {
    balance = amount;
    checkedAt = '2026-11-07T00:00:00.000Z';
    errorCode = null;
    await route.fulfill({ status: 200, json: { data: dto(), requestId: 'p13-isolated-success' } });
  }
});
try {
  await step('authenticated browser with unknown snapshot', async () => {
    await qa.login();
    await page.goto(qa.origin + '/wallet');
    await expect(page.locator('main')).toContainText('Chưa xác minh');
    await expect(page.getByRole('button', { name: 'Kiểm tra lại số dư' })).toBeEnabled();
    assert.equal(refreshCalls, 0);
  });
  await step('real BFF rejects missing CSRF and cross-origin refresh before supplier dispatch', async () => {
    // APIRequestContext uses real BFF responses, outside the page's fixture routes.
    const session = await (await qa.context.request.get(qa.origin + '/api/admin/auth/session')).json();
    assert.ok(session.data.csrfToken);
    for (const { headers, expectedCode } of [
      { headers: { origin: qa.origin }, expectedCode: 'CSRF_INVALID' },
      { headers: { origin: 'https://invalid.example', 'x-csrf-token': session.data.csrfToken }, expectedCode: 'ORIGIN_INVALID' },
    ]) {
      const response = await qa.context.request.post(qa.origin + '/api/admin/supplier/wallet/refresh', { headers, data: {} });
      const body = await response.json();
      assert.equal(response.status(), 403);
      assert.equal(body.error.code, expectedCode);
      qa.report.actions.push({ name: 'real BFF security rejection', status: 'PASS', httpStatus: response.status(), code: body.error.code, requestId: body.requestId });
    }
    assert.equal(refreshCalls, 0);
  });
  await step('one click shows loading and verified zero; repeat clicks are suppressed', async () => {
    await page.getByRole('button', { name: 'Kiểm tra lại số dư' }).dblclick();
    await expect(page.getByRole('button', { name: 'Đang kiểm tra...' })).toBeDisabled();
    await expect(page.locator('main')).toContainText('Số dư mới nhất');
    await expect(page.locator('main')).toContainText(/0\s*₫/);
    await expect(page.locator('main')).not.toContainText('Chưa xác minh');
    await expect(page.locator('main')).toContainText('07:00:00');
    assert.equal(refreshCalls, 1);
    await qa.screenshot('zero');
  });
  await step('positive 150000 balance has no low-balance warning', async () => {
    amount = 150000;
    await page.getByRole('button', { name: 'Kiểm tra lại số dư' }).click();
    await expect(page.locator('main')).toContainText(/150\.000\s*₫/);
    await expect(page.locator('main')).not.toContainText('Sắp hết tiền');
    assert.equal(refreshCalls, 2);
    await qa.screenshot('positive');
  });
  await step('failed refresh retains verified balance and timestamp with stale error', async () => {
    fail = true;
    const beforeReads = snapshotCalls;
    await page.getByRole('button', { name: 'Kiểm tra lại số dư' }).click();
    await expect(page.locator('main')).toContainText('Dữ liệu cũ');
    await expect(page.locator('main')).toContainText('Chưa thể cập nhật số dư');
    await expect(page.locator('main')).toContainText(/150\.000\s*₫/);
    await expect(page.locator('main')).toContainText('07:00:00');
    await expect(page.locator('main')).not.toContainText('SUPPLIER_HTTP_500');
    assert.equal(refreshCalls, 3);
    assert.equal(snapshotCalls, beforeReads + 1);
    await qa.screenshot('stale-error');
    await page.reload();
    await expect(page.locator('main')).toContainText(/150\.000\s*₫/);
    await expect(page.locator('main')).toContainText('Dữ liệu cũ');
    assert.equal(refreshCalls, 3);
  });
  await step('initial failure stays unknown; recovery succeeds without polling', async () => {
    balance = null; checkedAt = null;
    await page.reload();
    await expect(page.locator('main')).toContainText('Chưa xác minh');
    await expect(page.locator('main')).toContainText('Lỗi kiểm tra ví');
    fail = false; amount = 0;
    await page.getByRole('button', { name: 'Kiểm tra lại số dư' }).click();
    await expect(page.locator('main')).toContainText('Số dư mới nhất');
    assert.equal(refreshCalls, 4);
    const reads = snapshotCalls;
    await page.waitForTimeout(1500);
    assert.equal(snapshotCalls, reads);
    assert.equal(refreshCalls, 4);
  });
} catch {
  process.exitCode = 1;
} finally {
  await qa.close();
}

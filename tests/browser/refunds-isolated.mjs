// Real browser -> Next BFF -> API -> isolated PostgreSQL. No payouts/worker.
import { expect } from '@playwright/test';
import { isolatedStack } from './isolated-stack.mjs';
import { startQa } from './harness.mjs';
import { isolatedLivePaidFixture } from '../../packages/fulfillment/src/testing.ts';
import { CustomerRepository } from '../../packages/customer/src/index.ts';
import { OrderResolutionService } from '../../apps/api/src/order-resolution.ts';

const db = await isolatedStack();
const qa = await startQa('refund-workflow-isolated');
try {
  const f = await isolatedLivePaidFixture(db.pool, 1);
  const service = new OrderResolutionService(db.pool);
  await new CustomerRepository(db.pool, f.customer).requestRefund('101', f.view.publicCode);
  await service.ownerAction(f.orderId, 'REVIEW', 'qa-owner', 1);
  await db.pool.query("UPDATE orders SET purchase_state='QUEUED' WHERE id=$1", [f.orderId]);
  await db.pool.query("UPDATE orders SET purchase_state='PURCHASING' WHERE id=$1", [f.orderId]);
  await db.pool.query("UPDATE orders SET purchase_state='RECONCILING' WHERE id=$1", [f.orderId]);
  const { page, step } = qa;
  await step('real session and ambiguous supplier next step', async () => {
    await qa.login();
    await page.goto(`${qa.origin}/orders?tab=resolutions&orderId=${f.orderId}`);
    const drawer = page.getByRole('dialog', { name: 'Xử lý đơn hàng & hoàn tiền' });
    await expect(drawer.getByText(/Cần đối soát nguồn:/)).toBeVisible();
    await expect(drawer.getByRole('button', { name: 'Ghi nhận đối soát', exact: true })).toBeVisible();
    await expect(drawer.getByRole('button', { name: 'Ghi nhận hoàn thủ công', exact: true })).toHaveCount(0);
    await qa.screenshot('supplier-uncertain');
  });
  await step('reconciliation writes one real audit event through BFF', async () => {
    await page.getByRole('button', { name: 'Ghi nhận đối soát', exact: true }).click();
    await page.getByLabel('Kết quả/việc cần xử lý tiếp *').fill('Đang chờ nhà cung cấp xác nhận giao dịch; chưa có kết luận.');
    await page.getByLabel('Mã hồ sơ/chứng từ đã che thông tin nhạy cảm *').fill('QA-RECONCILE-CASE');
    await page.getByLabel('SHA-256 chứng từ *').fill('a'.repeat(64));
    const reply = page.waitForResponse(r => r.url().endsWith('/RECONCILE') && r.request().method() === 'POST');
    await page.getByRole('button', { name: 'Lưu ghi nhận đối soát', exact: true }).click();
    expect((await reply).status()).toBe(200);
    const row = (await db.pool.query("SELECT revision,status FROM refund_requests WHERE order_id=$1", [f.orderId])).rows[0];
    expect(row).toEqual({ revision: 3, status: 'REVIEW' });
    expect((await db.pool.query("SELECT count(*)::int AS n FROM refund_request_events WHERE order_id=$1 AND action='RECONCILE'", [f.orderId])).rows[0].n).toBe(1);
  });
  await step('BFF blocks missing CSRF and cross-origin mutation', async () => {
    const session = await (await qa.context.request.get(qa.origin + '/api/admin/auth/session')).json();
    const url = `${qa.origin}/api/admin/order-resolutions/${f.orderId}/REJECTED`;
    for (const headers of [{ origin: qa.origin }, { origin: 'https://invalid.example', 'x-csrf-token': session.data.csrfToken }]) {
      const result = await qa.context.request.post(url, { headers, data: { revision: 3, reason: 'Should not execute' } });
      expect(result.status()).toBe(403);
    }
    expect((await service.get(f.orderId)).revision).toBe(3);
  });
  await step('mobile drawer keeps reconciliation and reason form available', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await expect(page.getByText(/Cần đối soát nguồn:/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Ghi nhận đối soát', exact: true })).toBeVisible();
    await qa.screenshot('mobile-reconciliation');
  });
} catch {
  process.exitCode = 1;
} finally {
  await qa.close();
  await db.close();
}

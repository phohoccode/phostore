import { expect } from '@playwright/test';
import { startQa } from './harness.mjs';

const qa = await startQa('p11-revenue-timeline');
const { page, origin, step } = qa;
try {
  await step('real authenticated timeline and chart', async () => {
    await qa.login();
    const [result] = await Promise.all([
      page.waitForResponse(r => r.url() === `${origin}/api/admin/overview/revenue-timeline?range=today`, { timeout: 60000 }),
      page.reload(),
    ]);
    expect(result.status()).toBe(200);
    const dto = (await result.json()).data;
    expect(dto.timeline.length).toBeGreaterThan(0);
    await expect(page.locator('.recharts-surface').first()).toBeVisible();
    await qa.screenshot('today');
  });
  for (const [range, size] of [['last7days', 7], ['last30days', 30]]) {
    await step(`real ${range} response and responsive chart`, async () => {
      const response = page.waitForResponse(r => r.url() === `${origin}/api/admin/overview/revenue-timeline?range=${range}`);
      await page.getByLabel('Khoảng thời gian doanh thu').selectOption(range);
      const result = await response;
      expect(result.status()).toBe(200);
      expect((await result.json()).data.timeline).toHaveLength(size);
      await expect(page.locator('.recharts-surface').first()).toBeVisible();
      await page.setViewportSize({ width: 390, height: 844 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await qa.screenshot(range);
    });
  }
} catch { process.exitCode = 1; }
finally { await qa.close(); }

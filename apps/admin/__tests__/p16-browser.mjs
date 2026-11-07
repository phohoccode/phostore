// Browser-only QA. Fixtures/fault injection never enter application code.
import { expect } from '@playwright/test';
import { isolatedStack } from '../../../tests/browser/isolated-stack.mjs';
import { startQa } from '../../../tests/browser/harness.mjs';
import { CatalogSync } from '../../../packages/catalog/src/sync.ts';

process.env.APP_ENV = 'test';
process.env.NODE_ENV = 'development';
process.env.PAYMENT_RUNTIME_MODE = 'disabled';
process.env.PURCHASE_RUNTIME_MODE = 'disabled';
process.env.LIVE_READ_ONLY_CONSENT = 'false';
process.env.BOT_POLLING_ENABLED = 'false';
const db = await isolatedStack();
const qa = await startQa('p16-admin-ui-cleanup');
const { page, step } = qa;
const routes = ['/', '/dashboard', '/products', '/orders', '/payments', '/fulfillment', '/customers', '/wallet', '/settings', '/settings/bot-content'];
try {
  await step('login with real authenticated session', async () => { await qa.login(); });
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    for (const route of routes) {
      await step(`${width}px ${route}`, async () => {
        await page.goto(qa.origin + route);
        await expect(page.locator('main')).toBeVisible();
        await qa.settle();
        await expect(page.locator('header h1')).toBeVisible();
        await page.waitForTimeout(350);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
        expect(qa.report.console.filter(e => e.type === 'pageerror')).toHaveLength(0);
        await qa.screenshot(`${width}-${route.replaceAll('/', '_') || 'home'}`);
      });
    }
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  for (const [status, code] of [[403, 'FORBIDDEN'], [404, 'NOT_FOUND'], [422, 'INVALID_QUERY'], [503, 'BACKEND_UNAVAILABLE']]) {
    await step(`isolated HTTP ${status} error and retry`, async () => {
      await page.route('**/api/admin/customers?*', route => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify({ error: { code }, requestId: 'p16-test-only' }) }));
      await page.goto(qa.origin + '/customers');
      await expect(page.getByRole('button', { name: 'Thử lại', exact: true })).toBeVisible();
      await page.getByRole('button', { name: 'Thử lại', exact: true }).click();
      await page.unroute('**/api/admin/customers?*');
      await page.reload();
      await expect(page.getByText('Chưa có khách hàng.', { exact: true })).toBeVisible();
    });
  }
  await step('network failure recovery', async () => {
    await page.route('**/api/admin/customers?*', route => route.abort('failed'));
    await page.reload();
    await expect(page.getByRole('button', { name: 'Thử lại', exact: true })).toBeVisible();
    await page.unroute('**/api/admin/customers?*');
    await page.getByRole('button', { name: 'Thử lại', exact: true }).click();
    await expect(page.getByText('Chưa có khách hàng.', { exact: true })).toBeVisible();
  });
  await step('populated product price drawer save validation and reload', async () => {
    const product = { externalId: 'p16-isolated', title: 'QA isolated product', description: 'QA', categoryId: 'p16', categoryName: 'QA', costVnd: 10000, stockCount: 5, stockStatus: 'IN_STOCK', active: true };
    const source = { products: async q => ({ page:q.page,limit:q.limit,total:1,products:[product] }),categories:async()=>[{externalId:'p16',name:'QA'}] };
    const sync = new CatalogSync(db.pool, source, { batchSize:25,maxPages:2,timeoutMs:5000,lowBalanceVnd:10000,maxMissingBps:6000 });
    await sync.start({kind:'FULL'},'qa:p16'); await sync.drain();
    await page.goto(qa.origin+'/products');
    await page.getByRole('button',{name:'Đặt giá',exact:true}).first().click();
    await page.locator('#sale-price-input').fill('20000');
    await page.locator('#custom-title-input').fill('QA edited product');
    await page.getByRole('button',{name:'Lưu thay đổi',exact:true}).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect((await db.pool.query('SELECT display_name FROM store_products')).rows[0].display_name).toBe('QA edited product');
    await page.reload();
    await page.getByRole('button',{name:'Sửa giá',exact:true}).first().click();
    await expect(page.locator('#sale-price-input')).toHaveValue('20.000');
    await page.locator('#custom-title-input').fill('');
    await page.getByRole('button',{name:'Lưu thay đổi',exact:true}).click();
    await expect(page.getByText('Vui lòng nhập tên sản phẩm.',{exact:true})).toBeVisible();
    await qa.screenshot('product-validation');
  });
  await step('settings save and persist in isolated schema', async () => {
    await page.goto(qa.origin+'/settings');
    const toggle=page.getByRole('switch',{name:'Bật tắt bảo trì bán hàng'});
    const before=await toggle.getAttribute('aria-checked');
    await toggle.click();
    await page.getByRole('button',{name:'Lưu cấu hình',exact:true}).click();
    await expect(page.locator('[data-toast="success"]').filter({hasText:'Đã lưu cấu hình'})).toBeVisible();
    await page.reload();
    await expect(toggle).toHaveAttribute('aria-checked',before==='true'?'false':'true');
  });
  await step('mobile menu and keyboard search clear',async()=>{
    await page.setViewportSize({width:390,height:844});
    await page.getByRole('button',{name:'Mở danh mục điều hướng'}).click();
    await expect(page.getByRole('link',{name:'Sản phẩm',exact:true})).toBeVisible();
    await page.getByRole('link',{name:'Sản phẩm',exact:true}).click();
    await expect(page).toHaveURL(qa.origin+'/products');
    await page.setViewportSize({width:1440,height:1000});
    await page.getByRole('textbox',{name:'Tìm đơn hàng',exact:true}).fill('QA');
    await page.getByRole('button',{name:'Xóa tìm kiếm',exact:true}).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('textbox',{name:'Tìm đơn hàng',exact:true})).toHaveValue('');
  });
  await step('401 ends protected view',async()=>{
    await page.route('**/api/admin/customers?*',route=>route.fulfill({status:401,contentType:'application/json',body:JSON.stringify({error:{code:'ADMIN_AUTH_REQUIRED'}})}));
    await page.goto(qa.origin+'/customers');
    await expect(page).toHaveURL(/\/login/);
    await page.unroute('**/api/admin/customers?*');
  });
} catch { process.exitCode = 1; }
finally { await qa.close(); await db.close(); }

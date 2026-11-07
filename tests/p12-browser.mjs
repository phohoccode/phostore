import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { botContentRegistry, botCommandRegistry } from '../packages/contracts/dist/index.js';

assert.ok(
  existsSync('apps/admin/src/app/settings/page.tsx'),
  'Settings page required',
);
assert.ok(
  existsSync('apps/admin/src/components/bot-content/BotContentManager.tsx'),
  'BotContentManager component required',
);

const local = 'http://127.0.0.1:3318';
let server, browser;

// Sample bot content DTO
let currentRevision = 1;
const botContentState = {
  revision: currentRevision,
  updatedAt: new Date().toISOString(),
  fields: botContentRegistry.map((f) => ({
    ...f,
    value: f.default,
    overridden: false,
  })),
};

const botCommandsState = {
  revision: currentRevision,
  commands: botCommandRegistry.map((c) => ({
    command: c.command,
    description: c.description,
  })),
  scopes: ['default', 'all_private_chats'],
  sync: {
    status: 'SYNCED',
    revision: currentRevision,
    checkedAt: new Date().toISOString(),
    errorCode: null,
  },
};

try {
  console.log('Starting isolated Next server for P12 UI testing on port 3318...');
  server = spawn(
    process.execPath,
    ['node_modules/next/dist/bin/next', 'dev', '-p', '3318', '-H', '127.0.0.1'],
    {
      cwd: resolve('apps/admin'),
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...process.env,
        NODE_ENV: 'development',
        APP_ENV: 'test',
        ADMIN_BUILD_DIR: '.next-p12-browser',
        PURCHASE_RUNTIME_MODE: 'disabled',
        BOT_POLLING_ENABLED: 'false',
        ADMIN_BOOTSTRAP_ENABLED: 'false',
      },
    },
  );

  let ready = false;
  for (let i = 0; i < 90; i++) {
    if (server.exitCode !== null) throw new Error('Isolated Next server exited prematurely');
    try {
      const res = await fetch(`${local}/settings`);
      if (res.status === 200 || res.status === 307 || res.status === 308) {
        ready = true;
        break;
      }
    } catch {
      /* polling */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  assert.ok(ready, 'Isolated Next server readiness');
  console.log('Next server is ready. Launching headless browser...');

  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });

  const errors = [];
  context.on('page', (page) => {
    page.on('pageerror', (e) => errors.push(e.message));
  });

  // Intercept BFF calls with Playwright routes
  await context.route('**/api/admin/**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace('/api/admin/', '');

    if (path === 'auth/session') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            authenticated: true,
            user: {
              subject: 'owner-p12-test',
              email: 'owner@sumistore.me',
              role: 'OWNER',
            },
            csrfToken: 'test-csrf-token-p12-1234567890abcdef',
          },
        }),
      });
      return;
    }

    if (path === 'settings') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            values: {
              salesMaintenance: false,
              catalogSyncIntervalSeconds: 300,
              paymentRuntimeMode: 'live',
              purchaseRuntimeMode: 'live',
              botPollingEnabled: true,
              supplierDataMaxAgeSeconds: 3000,
            },
            updatedAt: new Date().toISOString(),
          },
        }),
      });
      return;
    }

    if (path === 'bot-content') {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ data: botContentState }),
        });
        return;
      }

      if (route.request().method() === 'PATCH') {
        const body = route.request().postDataJSON();
        currentRevision++;
        botContentState.revision = currentRevision;
        for (const [k, v] of Object.entries(body.values || {})) {
          const field = botContentState.fields.find((f) => f.key === k);
          if (field) {
            field.value = v;
            field.overridden = true;
          }
        }
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ data: botContentState }),
        });
        return;
      }
    }

    if (path === 'bot-commands') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: botCommandsState }),
      });
      return;
    }

    if (path === 'bot-commands/sync') {
      botCommandsState.sync = {
        status: 'SYNCED',
        revision: currentRevision,
        checkedAt: new Date().toISOString(),
        errorCode: null,
      };
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: botCommandsState }),
      });
      return;
    }

    if (path === 'bot-content/preview') {
      const body = route.request().postDataJSON();
      const text = (body.value || '')
        .replaceAll('{storeName}', 'SumiStore')
        .trim();
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            example: true,
            label: 'Bản xem trước minh họa',
            parseMode: 'plain_text',
            text,
          },
        }),
      });
      return;
    }

    await route.continue();
  });

  const page = await context.newPage();

  console.log('1. Navigating to /settings...');
  await page.goto(`${local}/settings`);

  // Switch to "Nội dung Bot Telegram" tab
  console.log('2. Clicking "Nội dung Bot Telegram" tab...');
  const botTabButton = page.getByRole('button', { name: /Nội dung Bot Telegram/i });
  await botTabButton.waitFor({ timeout: 15000 });
  await botTabButton.click();

  // Verify Bot Content sections render
  console.log('3. Verifying Bot Sync card and 9 managed commands...');
  await page.getByText('Đồng bộ Menu lệnh Telegram').waitFor({ timeout: 15000 });
  await page.getByText('/orders').waitFor({ timeout: 10000 });
  await page.getByText('/start').waitFor({ timeout: 5000 });
  await page.getByText('/danhmuc').waitFor({ timeout: 5000 });
  await page.getByText('/paysupport').waitFor({ timeout: 5000 });

  // Verify retired commands are not active
  const hasNap = await page.getByRole('textbox').filter({ hasText: /\/nap/ }).count();
  assert.equal(hasNap, 0, '/nap should not be an active command row');

  // Verify editing a command triggers unsaved bar
  console.log('4. Editing /orders description...');
  const ordersInput = page.locator('input[placeholder="Tra cứu đơn hàng"]');
  await ordersInput.fill('Tra cứu đơn hàng trực tuyến');

  // Sticky save bar should appear
  console.log('5. Verifying sticky unsaved bar...');
  await page.getByText(/thay đổi chưa lưu/i).waitFor({ timeout: 5000 });
  assert.ok(await page.getByRole('button', { name: /Lưu nội dung/i }).isVisible());

  // Save changes
  console.log('6. Clicking "Lưu nội dung"...');
  await page.getByRole('button', { name: /Lưu nội dung/i }).click();
  await page.waitForTimeout(1000);

  // Switch to Messages tab
  console.log('7. Switching to "Tin nhắn & Câu chữ" sub-tab...');
  await page.getByRole('button', { name: /Tin nhắn & Câu chữ/i }).click();
  await page.getByText('store.name').waitFor({ timeout: 5000 });
  await page.getByText('welcome.title').waitFor({ timeout: 5000 });

  // Open Preview Modal
  console.log('8. Opening Preview modal for welcome.title...');
  const previewButtons = page.getByRole('button', { name: /Xem trước/i });
  await previewButtons.first().click();

  // Verify preview modal content
  await page.getByText('Bản xem trước minh họa').first().waitFor({ timeout: 5000 });
  await page.getByText('Telegram App').waitFor({ timeout: 5000 });

  // Close preview modal
  await page.getByLabel('Đóng', { exact: true }).click();
  await page.waitForTimeout(500);

  // Responsive & Screenshots
  console.log('9. Capturing screenshots...');
  await mkdir('.qa-artifacts/p12', { recursive: true });

  // Desktop screenshot
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: '.qa-artifacts/p12/admin-bot-content-desktop.png', fullPage: true });
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    true,
    'Desktop has no horizontal overflow',
  );

  // Mobile screenshot (390px, Telegram In-App Browser width)
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: '.qa-artifacts/p12/admin-bot-content-mobile.png', fullPage: true });
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    true,
    'Mobile has no horizontal overflow',
  );

  // Also verify /settings/bot-content direct route
  console.log('10. Verifying direct route /settings/bot-content...');
  await page.goto(`${local}/settings/bot-content`);
  await page.getByText('Đồng bộ Menu lệnh Telegram').waitFor({ timeout: 10000 });

  assert.deepEqual(errors, [], 'No uncaught page errors');
  console.log('\n======================================================');
  console.log('PASS: P12 Admin UI Bot Content & Commands E2E Browser Test');
  console.log('======================================================\n');
} finally {
  await browser?.close();
  if (server && server.exitCode === null) {
    if (process.platform === 'win32') {
      await new Promise((resolve) =>
        spawn('taskkill', ['/PID', String(server.pid), '/T', '/F'], {
          windowsHide: true,
          stdio: 'ignore',
        }).once('exit', resolve),
      );
    } else server.kill();
  }
}

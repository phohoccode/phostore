import { chromium, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const require = createRequire(new URL('../../packages/config/package.json', import.meta.url));
require('dotenv').config({ path: process.env.ENV_FILE || '.env' });

export async function startQa(slug) {
  const origin = process.env.QA_ORIGIN || 'http://localhost:3000';
  if (!/^http:\/\/localhost:(3000|3100)$/.test(origin)) throw new Error('QA_LOCAL_ORIGIN_REQUIRED');
  const dir = path.resolve('.qa-artifacts/sequential-route-qa', slug);
  await mkdir(dir, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome', headless: process.env.QA_HEADED !== 'true' });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  context.setDefaultTimeout(15000);
  context.setDefaultNavigationTimeout(30000);
  const report = { slug, startedAt: new Date().toISOString(), actions: [], network: [], console: [] };
  const entries = new WeakMap();
  const pending = new Set();
  let action = 'startup';
  let failed = false;
  const page = await context.newPage();
  const safeUrl = raw => {
    const url = new URL(raw);
    if (url.origin !== origin) return '[external]';
    for (const key of [...url.searchParams.keys()]) {
      if (!['page', 'limit', 'status', 'sort'].includes(key)) url.searchParams.set(key, '[redacted]');
    }
    return url.pathname + url.search;
  };
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  const initiators = new Map();
  cdp.on('Network.requestWillBeSent', event => initiators.set(event.request.url, event.initiator.type));
  page.on('request', request => {
    if (!request.url().startsWith(origin + '/api/admin/')) return;
    const entry = { action, method: request.method(), url: safeUrl(request.url()), resourceType: request.resourceType(), startedAt: Date.now() };
    entries.set(request, entry);
    pending.add(request);
    report.network.push(entry);
  });
  page.on('response', response => {
    const entry = entries.get(response.request());
    if (!entry) return;
    entry.status = response.status();
    entry.requestId = response.headers()['x-request-id'] || null;
    entry.initiator = initiators.get(response.url()) || 'unknown';
    if (response.status() >= 400) void response.json().then(body => {
      if (/^[A-Z0-9_]{1,80}$/.test(body?.error?.code ?? '')) entry.errorCode = body.error.code;
    }).catch(() => {});
  });
  const finish = request => {
    const entry = entries.get(request);
    if (!entry) return;
    entry.durationMs = Date.now() - entry.startedAt;
    entry.timing = request.timing();
    pending.delete(request);
  };
  page.on('requestfinished', finish);
  page.on('framenavigated', frame => {
    if (frame !== page.mainFrame()) return;
    for (const request of pending) {
      if (request.frame() !== frame) continue;
      const entry = entries.get(request);
      entry.failure = 'navigation_interrupted_capture';
      finish(request);
    }
  });
  page.on('requestfailed', request => {
    const entry = entries.get(request);
    if (entry) entry.failure = request.failure()?.errorText === 'net::ERR_ABORTED' ? 'aborted' : 'network_error';
    finish(request);
  });
  page.on('console', message => {
    if (!['error', 'warning'].includes(message.type())) return;
    const text = message.text();
    // Classify known browser diagnostics without retaining messages that may contain secrets.
    const status = text.match(/server responded with a status of (\d{3})/)?.[1];
    const category = status ? `http_${status}` : /Fast Refresh/.test(text) ? 'dev_hmr' : 'unclassified';
    report.console.push({ action, type: message.type(), category, url: message.location().url ? safeUrl(message.location().url) : null });
  });
  page.on('pageerror', () => report.console.push({ action, type: 'pageerror' }));
  async function settle() {
    await expect.poll(() => pending.size, { timeout: 30000 }).toBe(0);
    await page.waitForTimeout(200);
    await expect.poll(() => pending.size, { timeout: 30000 }).toBe(0);
  }
  async function step(name, run, status = 'PASS') {
    await settle();
    action = name;
    console.log(JSON.stringify({ running: name }));
    try {
      await run();
      await settle();
      const requests = report.network.filter(entry => entry.action === name);
      report.actions.push({ name, status, requests: requests.length });
    } catch (error) {
      failed = true;
      if (new URL(page.url()).pathname !== '/login') await page.screenshot({ path: path.join(dir, 'failure.png'), fullPage: true });
      report.actions.push({ name, status: 'FAIL', location: error.stack?.split('\n').map(line => line.match(/[a-z-]+\.mjs:\d+:\d+/)?.[0]).filter(Boolean) });
      throw new Error('QA_ACTION_FAILED');
    }
  }
  async function login() {
    await page.goto(origin + '/login');
    await page.locator('#email').fill(process.env.ADMIN_BOOTSTRAP_EMAIL.trim());
    await page.locator('#password').fill(process.env.ADMIN_BOOTSTRAP_PASSWORD);
    for (let attempt = 0; attempt < 2; attempt++) {
      const loginResponse = page.waitForResponse(response => response.url() === origin + '/api/admin/auth/login', { timeout: 30000 });
      await page.getByRole('button', { name: 'Đăng nhập hệ thống', exact: true }).click();
      const response = await loginResponse;
      if (response.status() !== 503 || attempt === 1) break;
      await page.waitForTimeout(1000);
    }
    await expect(page).toHaveURL(origin + '/', { timeout: 30000 });
    // Leave the post-login success toast observable to the caller. Route data
    // settles before the next QA step, so this check can verify redirect
    // persistence without racing the toast's short success lifetime.
  }
  async function screenshot(name) {
    if (new URL(page.url()).pathname === '/login') throw new Error('AUTH_SCREENSHOT_DISABLED');
    await page.screenshot({ path: path.join(dir, name + '.png'), fullPage: true });
  }
  async function close() {
    await context.close();
    await browser.close();
    report.status = failed || process.exitCode ? 'FAIL' : 'PASS_ACTIONS_ONLY';
    report.finishedAt = new Date().toISOString();
    await writeFile(path.join(dir, 'evidence.json'), JSON.stringify(report, null, 2));
    console.log(JSON.stringify({ status: report.status, actions: report.actions, console: report.console, evidence: path.relative(process.cwd(), dir) }));
    if (failed) process.exitCode = 1;
  }
  return { page, context, origin, report, step, login, settle, screenshot, close };
}

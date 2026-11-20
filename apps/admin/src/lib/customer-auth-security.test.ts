import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { randomBytes, randomUUID } from 'node:crypto';
import { chromium } from '@playwright/test';
import { NextRequest, NextResponse } from 'next/server';
import { isolatedTestDatabase } from '@sumistore/database';
import { localDatabaseUrl } from '@sumistore/database/pool';
import { readCustomerAuthJson } from './server/customer-auth-request';
import { readBoundedAdminImage } from './server/admin-bff-policy';
import {
  createCustomerSession,
  getCustomerSession,
  enforceCustomerRateLimit,
} from './server/customer-auth';
import { POST as login } from '../app/api/customer/auth/login/route';
import { POST as resetPassword } from '../app/api/customer/auth/reset-password/route';

test('customer auth rejects foreign/missing origins, plain text and oversized streaming JSON', async (t) => {
  const previous = process.env.CUSTOMER_WEB_BASE_URL;
  process.env.CUSTOMER_WEB_BASE_URL = 'https://shop.example.test';
  t.after(() => {
    if (previous === undefined) delete process.env.CUSTOMER_WEB_BASE_URL;
    else process.env.CUSTOMER_WEB_BASE_URL = previous;
  });
  const request = (headers: Record<string, string>, body: BodyInit = '{}') =>
    new NextRequest('http://container:3000/api/customer/auth/login', {
      method: 'POST',
      headers: {
        origin: 'https://shop.example.test',
        'content-type': 'application/json',
        ...headers,
      },
      body,
    });
  for (const headers of [
    { origin: 'https://attacker.example.test' },
    { origin: '' },
    { 'sec-fetch-site': 'same-site' },
  ] as Record<string, string>[])
    await assert.rejects(readCustomerAuthJson(request(headers)), /ORIGIN_INVALID/);
  await assert.rejects(
    readCustomerAuthJson(request({ 'content-type': 'text/plain' })),
    /INVALID_CONTENT_TYPE/,
  );
  await assert.rejects(readCustomerAuthJson(request({}, '[]')), /AUTH_INPUT_INVALID/);
  assert.deepEqual(
    await readCustomerAuthJson(
      request({ 'content-type': 'application/json; charset=utf-8' }, '{"safe":true}'),
    ),
    { safe: true },
  );
  let sent = 0;
  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      sent += 1024;
      controller.enqueue(new Uint8Array(1024));
    },
    cancel() {
      cancelled = true;
    },
  });
  const chunked = new NextRequest('https://shop.example.test/api/customer/auth/login', {
    method: 'POST',
    headers: { origin: 'https://shop.example.test', 'content-type': 'application/json' },
    body: stream,
    duplex: 'half',
  } as any);
  await assert.rejects(readCustomerAuthJson(chunked), /BODY_TOO_LARGE/);
  assert(cancelled);
  assert(sent < 20_000);
});

test('image reader stops and cancels at its streaming limit without buffering the rest', async () => {
  let sent = 0;
  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      sent += 32;
      controller.enqueue(new Uint8Array(32));
    },
    cancel() {
      cancelled = true;
    },
  });
  const request = new NextRequest('https://shop.example.test/api/admin/upload', {
    method: 'PUT',
    body: stream,
    duplex: 'half',
  } as any);
  await assert.rejects(readBoundedAdminImage(request, 64), /PRODUCT_IMAGE_TOO_LARGE/);
  assert(cancelled);
  assert(sent <= 128);
});

test('password change retires other devices, rotates current cookie, preserves TTL, isolates IP limits; browser login CSRF is denied', async (t) => {
  const db = await isolatedTestDatabase();
  const names = [
    'DATABASE_URL',
    'APP_ENV',
    'NODE_ENV',
    'CUSTOMER_WEB_BASE_URL',
    'CUSTOMER_SESSION_ENCRYPTION_KEY_BASE64',
    'CUSTOMER_AUTH_TRUSTED_PROXY_HOPS',
    'SUPABASE_URL',
    'SUPABASE_ANON_KEY',
  ];
  const previous = names.map((name) => process.env[name]);
  const originalFetch = globalThis.fetch;
  t.after(async () => {
    globalThis.fetch = originalFetch;
    names.forEach((name, i) => {
      if (previous[i] === undefined) delete process.env[name];
      else process.env[name] = previous[i];
    });
    await db.close();
  });
  const url = new URL(localDatabaseUrl());
  url.searchParams.set('options', `-c search_path=${db.schema},public`);
  Object.assign(process.env, {
    DATABASE_URL: url.toString(),
    APP_ENV: 'test',
    NODE_ENV: 'test',
    CUSTOMER_WEB_BASE_URL: 'https://shop.example.test',
    CUSTOMER_SESSION_ENCRYPTION_KEY_BASE64: randomBytes(32).toString('base64'),
    CUSTOMER_AUTH_TRUSTED_PROXY_HOPS: '1',
    SUPABASE_URL: 'https://audit.supabase.co',
    SUPABASE_ANON_KEY: 'synthetic-key',
  });
  const subject = randomUUID();
  const auth = {
    access_token: 'synthetic-access',
    refresh_token: 'synthetic-refresh',
    expires_in: 3600,
    user: {
      id: subject,
      email: 'fixture@example.test',
      email_confirmed_at: new Date().toISOString(),
    },
  };
  let providerCalls = 0;
  let passwordFails = false;
  globalThis.fetch = async (input, init) => {
    const target = new URL(String(input));
    assert.equal(target.origin, 'https://audit.supabase.co');
    providerCalls++;
    if (target.pathname === '/auth/v1/user' && init?.method === 'PUT')
      return Response.json({}, { status: passwordFails ? 500 : 200 });
    if (target.pathname === '/auth/v1/token') return Response.json(auth);
    throw new Error('UNEXPECTED_PROVIDER_REQUEST');
  };
  const first = NextResponse.json({});
  const second = NextResponse.json({});
  await createCustomerSession(first, auth, null, undefined, true);
  await createCustomerSession(second, auth, null, undefined, true);
  const cookies = (res: NextResponse) =>
    res.cookies
      .getAll()
      .map((c) => `${c.name}=${c.value}`)
      .join('; ');
  const before = await db.pool.query(
    'SELECT max(expires_at) AS expiry FROM customer_auth_sessions',
  );
  const request = () =>
    new NextRequest('https://shop.example.test/api/customer/auth/reset-password', {
      method: 'POST',
      headers: {
        origin: 'https://shop.example.test',
        'content-type': 'application/json',
        cookie: cookies(first),
        'x-csrf-token': first.cookies.get('customer_auth_csrf')!.value,
      },
      body: JSON.stringify({ password: 'synthetic-new-password' }),
    });
  passwordFails = true;
  assert.equal((await resetPassword(request())).status, 503);
  assert(
    await getCustomerSession(
      new NextRequest('https://shop.example.test', { headers: { cookie: cookies(second) } }),
    ),
  );
  passwordFails = false;
  const changed = await resetPassword(request());
  assert.equal(changed.status, 200);
  assert.notEqual(
    changed.cookies.get('customer_auth_session')?.value,
    first.cookies.get('customer_auth_session')?.value,
  );
  for (const res of [first, second])
    assert.equal(
      await getCustomerSession(
        new NextRequest('https://shop.example.test', { headers: { cookie: cookies(res) } }),
      ),
      null,
    );
  const rotatedCookies = `${cookies(changed)}; customer_auth_csrf=${first.cookies.get('customer_auth_csrf')!.value}`;
  assert(
    await getCustomerSession(
      new NextRequest('https://shop.example.test', { headers: { cookie: rotatedCookies } }),
    ),
  );
  const active = await db.pool.query(
    'SELECT expires_at FROM customer_auth_sessions WHERE revoked_at IS NULL',
  );
  assert.equal(active.rowCount, 1);
  assert(active.rows[0].expires_at <= before.rows[0].expiry);
  for (let i = 0; i < 12; i++)
    await enforceCustomerRateLimit(
      new Request('http://local', { headers: { 'x-forwarded-for': '192.0.2.1' } }),
      'login',
    );
  await assert.rejects(
    enforceCustomerRateLimit(
      new Request('http://local', { headers: { 'x-forwarded-for': '192.0.2.1' } }),
      'login',
    ),
    /AUTH_RATE_LIMITED/,
  );
  await enforceCustomerRateLimit(
    new Request('http://local', { headers: { 'x-forwarded-for': '192.0.2.2' } }),
    'login',
  );

  // Real Chromium form navigation to the actual route handler; all provider traffic remains mocked.
  const victim = http.createServer(async (req, res) => {
    if (req.method !== 'POST') {
      res.setHeader('content-type', 'text/html');
      res.end('<!doctype html><title>Local auth fixture</title>');
      return;
    }
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk);
    const result = await login(
      new NextRequest(`http://${req.headers.host}${req.url}`, {
        method: 'POST',
        headers: new Headers(req.headers as Record<string, string>),
        body: Buffer.concat(chunks),
      }),
    );
    res.statusCode = result.status;
    for (const [key, value] of result.headers) if (key !== 'set-cookie') res.setHeader(key, value);
    res.setHeader('set-cookie', result.headers.getSetCookie());
    res.end(await result.text());
  });
  await new Promise<void>((resolve) => victim.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise<void>((resolve) => victim.close(() => resolve())));
  const port = (victim.address() as { port: number }).port;
  const victimOrigin = `http://127.0.0.1:${port}`;
  process.env.CUSTOMER_WEB_BASE_URL = victimOrigin;
  const attacker = http.createServer((_req, res) => {
    res.setHeader('content-type', 'text/html');
    res.end(
      `<form action="${victimOrigin}/api/customer/auth/login" method="post" enctype="text/plain"><input name='{"email":"fixture@example.test","password":"synthetic-pass123","extra":"' value='padding"}'></form><script>document.forms[0].submit()</script>`,
    );
  });
  await new Promise<void>((resolve) => attacker.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise<void>((resolve) => attacker.close(() => resolve())));
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const context = await browser.newContext();
  const page = await context.newPage();
  const callCount = providerCalls;
  const rejection = page.waitForResponse(
    (r) => r.url() === `${victimOrigin}/api/customer/auth/login`,
  );
  await page.goto(`http://localhost:${(attacker.address() as { port: number }).port}`);
  assert.equal((await rejection).status(), 403);
  assert.equal((await context.cookies(victimOrigin)).length, 0);
  assert.equal(providerCalls, callCount);
  await page.goto(victimOrigin);
  const allowed = await page.evaluate(
    async () =>
      (
        await fetch('/api/customer/auth/login', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ email: 'fixture@example.test', password: 'synthetic-pass123' }),
        })
      ).status,
  );
  assert.equal(allowed, 200);
  assert((await context.cookies(victimOrigin)).some((c) => c.name === 'customer_auth_session'));
});

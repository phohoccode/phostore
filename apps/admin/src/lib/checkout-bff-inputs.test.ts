import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { isolatedTestDatabase } from '@sumistore/database';
import { localDatabaseUrl } from '@sumistore/database/pool';
import { createCustomerSession } from './server/customer-auth';
import { proxyCheckoutQuote, proxyCreateCheckout } from './server/checkout-api';
import { proxyCustomerWalletPost } from './server/customer-wallet-api';
import { proxyCustomerDownload } from './server/customer-dashboard-api';

test('real customer session BFF preserves purchaseInputs, uses server bearer and rejects missing auth/CSRF', async (t) => {
  const db = await isolatedTestDatabase();
  const names = ['DATABASE_URL', 'APP_ENV', 'NODE_ENV', 'CUSTOMER_SESSION_ENCRYPTION_KEY_BASE64', 'CUSTOMER_SESSION_TTL_SECONDS'];
  const previous = new Map(names.map((name) => [name, process.env[name]]));
  const nativeFetch = globalThis.fetch;
  t.after(async () => {
    globalThis.fetch = nativeFetch;
    for (const [name, value] of previous) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    await db.close();
  });
  const target = new URL(localDatabaseUrl());
  target.searchParams.set('options', `-c search_path=${db.schema},public`);
  Object.assign(process.env, { DATABASE_URL: target.toString(), APP_ENV: 'test', NODE_ENV: 'test',
    CUSTOMER_SESSION_ENCRYPTION_KEY_BASE64: randomBytes(32).toString('base64'), CUSTOMER_SESSION_TTL_SECONDS: '3600' });
  const established = NextResponse.json({});
  const session = await createCustomerSession(established, {
    access_token: 'isolated-checkout-bearer', refresh_token: 'isolated-refresh', expires_in: 3600,
    user: { id: randomUUID(), email: 'fixture@example.invalid', email_confirmed_at: new Date().toISOString() },
  });
  const cookie = established.cookies.getAll().map((value) => `${value.name}=${value.value}`).join('; ');
  const purchaseInputs = { customerEmail: 'activation@example.invalid', slotMonths: 3 };
  const productId = randomUUID();
  const payloads = [{ items: [{ productId, quantity: 1, purchaseInputs }], discountCode: 'PRIVATE_CODE' },
    { productId, quantity: 1, idempotencyKey: 'isolated-checkout-key', quoteToken: 'isolated-quote', purchaseInputs, discountCode: 'PRIVATE_CODE' }];
  let calls = 0;
  globalThis.fetch = async (url, init) => {
    const path = new URL(String(url)).pathname;
    assert.equal(path, calls === 0 ? '/checkout/quote' : '/checkout');
    assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer isolated-checkout-bearer');
    assert.deepEqual(JSON.parse(String(init?.body)), payloads[calls]);
    calls++;
    return Response.json({ data: { token: 'public-fixture-token' } });
  };
  const request = (
    payload: unknown,
    includeCookie = true,
    csrf = session.csrfToken,
    extraHeaders: Record<string, string> = {},
  ) =>
    new NextRequest('http://localhost:3000/api/checkout', {
      method: 'POST',
      headers: {
        origin: 'http://localhost:3000',
        'sec-fetch-site': 'same-origin',
        'content-type': 'application/json',
        ...(includeCookie ? { cookie } : {}),
        'x-csrf-token': csrf,
        ...extraHeaders,
      },
      body: JSON.stringify(payload),
    });
  for (const [index, route] of [proxyCheckoutQuote, proxyCreateCheckout].entries()) {
    assert.equal((await route(request(payloads[index], true, session.csrfToken, { origin: 'https://evil.example' }))).status, 403);
    assert.equal((await route(request(payloads[index], false))).status, 401);
    assert.equal((await route(request(payloads[index], true, 'wrong-csrf'))).status, 403);
    const oversized = new NextRequest('http://localhost:3000/api/checkout', {
      method: 'POST',
      headers: {
        origin: 'http://localhost:3000',
        'sec-fetch-site': 'same-origin',
        'content-type': 'application/json',
        cookie,
        'x-csrf-token': session.csrfToken,
      },
      body: JSON.stringify({ pad: 'a'.repeat(70 * 1024) }),
    });
    assert.equal((await route(oversized)).status, 413);
    const response = await route(request(payloads[index]));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store, private');
    assert.doesNotMatch(await response.text(), /activation|bearer|purchaseInputs/);
  }
  assert.equal(
    (
      await proxyCustomerWalletPost(
        new NextRequest('http://localhost:3000/api/customer/wallet/topups', {
          method: 'POST',
          headers: {
            origin: 'https://evil.example',
            'content-type': 'application/json',
            cookie,
            'x-csrf-token': session.csrfToken,
          },
          body: '{}',
        }),
        'wallet/topups',
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await proxyCustomerWalletPost(
        new NextRequest('http://localhost:3000/api/customer/wallet/topups', {
          method: 'POST',
          headers: {
            origin: 'http://localhost:3000',
            'content-type': 'application/json',
            cookie,
            'x-csrf-token': session.csrfToken,
          },
          body: JSON.stringify({ pad: 'b'.repeat(70 * 1024) }),
        }),
        'wallet/topups',
      )
    ).status,
    413,
  );
  assert.equal(
    (
      await proxyCustomerDownload(
        new NextRequest('http://localhost:3000/api/customer/orders/SS123/download', {
          method: 'POST',
          headers: {
            origin: 'https://evil.example',
            cookie,
            'x-csrf-token': session.csrfToken,
          },
        }),
        'SS123',
      )
    ).status,
    403,
  );
  assert.equal(calls, 2);
});

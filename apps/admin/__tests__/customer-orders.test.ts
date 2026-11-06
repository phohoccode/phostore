import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { NextRequest } from 'next/server';
import { isolatedTestDatabase } from '@sumistore/database';
import {
  CustomerOrderAccess,
  accessHash,
  customerWebOrigin,
  customerFrontendOrigin,
} from '@sumistore/customer';
import { isolatedLivePaidFixture, syntheticOptions } from '@sumistore/fulfillment/testing';
import { FulfillmentEngine } from '@sumistore/fulfillment';
import {
  customerSession,
  customerRedeem,
  customerDetail,
  customerDownload,
} from '../src/lib/server/customer-orders';

const origin = 'https://shop.example.com';
test('P10 frontend defaults to localhost only in development, never to API/payment URL', async () => {
  assert.equal(
    customerFrontendOrigin(undefined, {
      NODE_ENV: 'development',
      PAYMENT_RETURN_URL: 'https://api.example.com',
    }),
    'http://localhost:3000',
  );
  assert.throws(() => customerFrontendOrigin(undefined, { NODE_ENV: 'production' }));
  assert.throws(() => customerFrontendOrigin('http://localhost:3000', { APP_ENV: 'production' }));
});
const key = randomBytes(32).toString('base64');
let db: Awaited<ReturnType<typeof isolatedTestDatabase>>;
let access: CustomerOrderAccess;
let supplierCalls = 0;
before(async () => {
  db = await isolatedTestDatabase();
  const rawUrl = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
  if (!rawUrl) throw new Error('DATABASE_URL is required for test');
  const url = new URL(rawUrl);
  url.searchParams.set('options', `-c search_path=${db.schema},public`);
  process.env.DATABASE_URL = url.toString();
  process.env.APP_ENV = 'test';
  Object.assign(process.env, { NODE_ENV: 'test' });
  process.env.PURCHASE_RUNTIME_MODE = 'live';
  process.env.CUSTOMER_WEB_BASE_URL = `${origin}/return`;
  process.env.FULFILLMENT_ENCRYPTION_KEY_VERSION = 'test_v1';
  process.env.FULFILLMENT_ENCRYPTION_KEY_BASE64 = key;
  access = new CustomerOrderAccess(db.pool, origin);
});
beforeEach(async () => {
  supplierCalls = 0;
  await db.pool.query('TRUNCATE customers,categories,audit_logs,customer_access_rates CASCADE');
});
after(async () => {
  await db?.close();
});
function request(
  path: string,
  options: {
    method?: string;
    cookie?: string;
    csrf?: string;
    origin?: string;
    body?: unknown;
  } = {},
) {
  return new NextRequest(`${origin}${path}`, {
    method: options.method ?? 'GET',
    headers: {
      ...(options.cookie ? { cookie: options.cookie } : {}),
      ...(options.csrf ? { 'x-customer-csrf': options.csrf } : {}),
      ...(options.method === 'POST'
        ? {
            origin: options.origin ?? origin,
            'content-type': 'application/json',
            'sec-fetch-site': 'same-origin',
          }
        : {}),
    },
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });
}
async function csrf() {
  const response = await customerSession(request('/api/customer/session'));
  assert.equal(response.status, 200);
  const value = (await response.json()).data.csrfToken;
  const cookie = response.cookies.get('__Host-customer_csrf')!;
  assert.equal(cookie.secure, true);
  assert.equal(cookie.httpOnly, true);
  assert.equal(cookie.sameSite, 'strict');
  return { csrf: value, cookie: `__Host-customer_csrf=${value}` };
}
async function link(code: string) {
  const links = await access.issueLinks('101', [code]);
  return new URL(links[code]!).hash.slice(7);
}
async function redeem(code: string) {
  const state = await csrf();
  const raw = await link(code);
  const response = await customerRedeem(
    request('/api/customer/redeem', { ...state, method: 'POST', body: { token: raw } }),
  );
  assert.equal(response.status, 200);
  const session = response.cookies.get('__Host-customer_session')!;
  assert.equal(session.secure, true);
  assert.equal(session.httpOnly, true);
  assert.equal(session.sameSite, 'strict');
  assert.equal((await response.json()).data.redirectPath, `/customer/orders/${code}`);
  return {
    ...state,
    cookie: `${state.cookie}; __Host-customer_session=${session.value}`,
    session: session.value,
    raw,
  };
}
async function delivered(uncertain = false) {
  const f = await isolatedLivePaidFixture(db.pool, 2);
  const engine = new FulfillmentEngine(
    db.pool,
    {
      mode: 'LIVE',
      purchase: async () => {
        supplierCalls++;
        return {
          kind: 'CONFIRMED',
          httpStatus: 200,
          supplierOrderCode: `DUMMY_${f.orderId}`,
          items: ['DUMMY_ACCOUNT_ONE', '{"token":"DUMMY_ACCOUNT_TWO"}'],
        };
      },
      findHistoricalPurchase: async () => ({ kind: 'NOT_SUPPORTED' }),
    },
    {
      mode: 'LIVE',
      sendPrivate: async () =>
        uncertain
          ? { kind: 'UNCERTAIN', reason: 'TRANSPORT_UNKNOWN' }
          : { kind: 'SENT', messageId: '123' },
    },
    {
      ...syntheticOptions(),
      mode: 'LIVE',
      fixtureTag: 'P08_LIVE',
      keyring: { test_v1: key },
      currentKeyVersion: 'test_v1',
    },
  );
  await engine.purchaseTick();
  await engine.deliveryTick();
  await engine.deliveryTick();
  return f;
}

test('P10 HTTP handlers: authenticated owner detail + P09 ZIP, secure cookie, no raw secrets in DTO/log DB', async () => {
  const f = await delivered();
  const session = await redeem(f.view.publicCode);
  const response = await customerDetail(
    request(`/api/customer/orders/${f.view.publicCode}`, session),
    f.view.publicCode,
  );
  assert.equal(response.status, 200);
  assert.match(response.headers.get('cache-control')!, /no-store/);
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
  const text = await response.text();
  assert.doesNotMatch(text, /DUMMY_ACCOUNT|ciphertext|owner_telegram|supplier|token/i);
  const dto = JSON.parse(text).data;
  assert.equal(dto.zipAvailable, true);
  assert.equal(dto.quantity, 2);
  assert.equal(dto.totalVnd, 50000);
  const zip = await customerDownload(
    request(`/api/customer/orders/${f.view.publicCode}/download`, { ...session, method: 'POST' }),
    f.view.publicCode,
  );
  assert.equal(zip.status, 200);
  assert.equal(zip.headers.get('content-type'), 'application/zip');
  assert.equal(
    zip.headers.get('content-disposition'),
    `attachment; filename="SumiStore_${f.view.publicCode}.zip"`,
  );
  const bytes = Buffer.from(await zip.arrayBuffer());
  assert.equal(bytes.readUInt32LE(0), 0x04034b50);
  assert.ok(bytes.includes(Buffer.from('account_01.txt')));
  assert.ok(bytes.includes(Buffer.from('account_02.json')));
  assert.ok(bytes.includes(Buffer.from('DUMMY_ACCOUNT_ONE')));
  assert.equal(supplierCalls, 1);
  const override = await customerDownload(
    request('/x', { ...session, method: 'POST', body: { owner: '202' } }),
    f.view.publicCode,
  );
  assert.equal(override.status, 403);
  const audit = JSON.stringify(
    (await db.pool.query('SELECT action,metadata FROM audit_logs')).rows,
  );
  assert.ok(!audit.includes(session.raw));
  assert.ok(!audit.includes(session.session));
  assert.doesNotMatch(audit, /DUMMY_ACCOUNT/);
});

test('P10 anonymous, wrong order, foreign owner and expired/revoked sessions never disclose existence', async () => {
  const f = await isolatedLivePaidFixture(db.pool, 1);
  const another = await isolatedLivePaidFixture(db.pool, 1);
  const session = await redeem(f.view.publicCode);
  assert.equal(
    (await customerDetail(request('/api/customer/orders/x'), f.view.publicCode)).status,
    401,
  );
  const denied = await customerDetail(
    request('/api/customer/orders/x', session),
    another.view.publicCode,
  );
  const missing = await customerDetail(request('/api/customer/orders/x', session), 'SSNONEXISTENT');
  assert.equal(denied.status, 404);
  assert.equal(missing.status, 404);
  assert.deepEqual(await denied.json(), await missing.json());
  assert.equal(
    (
      await customerDownload(
        request('/api/customer/orders/x/download', { ...session, method: 'POST' }),
        another.view.publicCode,
      )
    ).status,
    404,
  );
  assert.deepEqual(await access.issueLinks('202', [f.view.publicCode]), {});
  await db.pool.query(
    "UPDATE customer_web_sessions SET owner_telegram='202' WHERE session_hash=$1",
    [accessHash(session.session)],
  );
  assert.equal((await customerDetail(request('/x', session), f.view.publicCode)).status, 404);
  await db.pool.query('UPDATE customer_web_sessions SET revoked_at=now()');
  assert.equal((await customerDetail(request('/x', session), f.view.publicCode)).status, 401);
  await db.pool.query(
    "UPDATE customer_web_sessions SET revoked_at=NULL,expires_at=now()-interval '1 second'",
  );
  assert.equal((await customerDetail(request('/x', session), f.view.publicCode)).status, 401);
});

test('P10 10 links map exactly, GET bootstrap does not consume, one-time concurrent redemption and expiry/revoke', async () => {
  const fixtures = [];
  for (let i = 0; i < 10; i++) fixtures.push(await isolatedLivePaidFixture(db.pool, 1, false));
  const links = await access.issueLinks(
    '101',
    fixtures.map((f) => f.view.publicCode),
  );
  assert.equal(Object.keys(links).length, 10);
  for (const f of fixtures) {
    const raw = new URL(links[f.view.publicCode]!).hash.slice(7);
    const stored = (
      await db.pool.query(
        'SELECT o.public_code,l.* FROM customer_order_links l JOIN orders o ON o.id=l.order_id WHERE token_hash=$1',
        [accessHash(raw)],
      )
    ).rows[0]!;
    assert.equal(stored.public_code, f.view.publicCode);
    assert.equal(stored.token_hash.length, 64);
    await csrf();
    assert.equal(stored.consumed_at, null);
  }
  const raw = new URL(Object.values(links)[0]!).hash.slice(7);
  const results = await Promise.allSettled([
    access.redeem(raw, undefined, 'concurrency'),
    access.redeem(raw, undefined, 'concurrency'),
  ]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  const code = fixtures[1]!.view.publicCode;
  const old = new URL(links[code]!).hash.slice(7);
  const fresh = await link(code);
  await assert.rejects(access.redeem(old, undefined, 'test'), /LINK_EXPIRED/);
  await db.pool.query(
    "UPDATE customer_order_links SET expires_at=now()-interval '1 second' WHERE token_hash=$1",
    [accessHash(fresh)],
  );
  await assert.rejects(access.redeem(fresh, undefined, 'test'), /LINK_EXPIRED/);
});

test('P10 multi-tab grants/reload are stable; unredeemed same-owner order denied; used token refused', async () => {
  const first = await isolatedLivePaidFixture(db.pool, 1);
  const second = await isolatedLivePaidFixture(db.pool, 1);
  const session = await redeem(first.view.publicCode);
  await assert.rejects(access.detail(session.session, second.view.publicCode), /NOT_FOUND/);
  const raw = await link(second.view.publicCode);
  const next = await access.redeem(raw, session.session, 'test');
  assert.equal(next.sessionToken, session.session);
  for (let i = 0; i < 3; i++)
    for (const f of [first, second])
      assert.equal(
        (await access.detail(session.session, f.view.publicCode)).publicCode,
        f.view.publicCode,
      );
  await assert.rejects(access.redeem(raw, session.session, 'test'), /LINK_EXPIRED/);
});

test('P10 CSRF/origin/body guards reject redemption without consuming token, including proxy-host spoof', async () => {
  const f = await isolatedLivePaidFixture(db.pool, 1);
  const raw = await link(f.view.publicCode);
  const state = await csrf();
  for (const options of [
    { cookie: state.cookie },
    { ...state, csrf: 'x'.repeat(43) },
    { ...state, origin: 'https://attacker.example' },
  ]) {
    const response = await customerRedeem(
      request('/api/customer/redeem', { ...options, method: 'POST', body: { token: raw } }),
    );
    assert.equal(response.status, 403);
  }
  const good = await customerRedeem(
    request('/api/customer/redeem', { ...state, method: 'POST', body: { token: raw } }),
  );
  assert.equal(good.status, 200);
  const replay = await customerRedeem(
    request('/api/customer/redeem', { ...state, method: 'POST', body: { token: raw } }),
  );
  assert.equal(replay.status, 410);
});

test('P10 pending/paid never Download; uncertain and legacy refuse; bad key returns safe ZIP_UNAVAILABLE', async () => {
  const f = await delivered();
  const s = await redeem(f.view.publicCode);
  for (const paid of [false, true]) {
    const f = await isolatedLivePaidFixture(db.pool, 1, paid);
    const s = await redeem(f.view.publicCode);
    assert.equal((await access.detail(s.session, f.view.publicCode)).zipAvailable, false);
    assert.equal(
      (await customerDownload(request('/x', { ...s, method: 'POST' }), f.view.publicCode)).status,
      409,
    );
  }
  const saved = process.env.FULFILLMENT_ENCRYPTION_KEY_BASE64;
  process.env.FULFILLMENT_ENCRYPTION_KEY_BASE64 = randomBytes(32).toString('base64');
  const response = await customerDownload(
    request('/x', { ...s, method: 'POST' }),
    f.view.publicCode,
  );
  assert.deepEqual(await response.json(), { error: { code: 'ZIP_UNAVAILABLE' } });
  process.env.FULFILLMENT_ENCRYPTION_KEY_BASE64 = saved;
});

test('P10 HTTPS first-party origin validation and issuance throttling', async () => {
  for (const url of [
    undefined,
    'http://shop.example.com',
    'https://localhost',
    'https://127.0.0.1',
    'https://10.0.0.1',
    'https://[::1]',
    'https://sumistore.me',
    'https://sub.sumistore.me',
    'https://user:pass@shop.example.com',
    'https://shop.local',
  ])
    assert.throws(() => customerWebOrigin(url));
  assert.equal(customerWebOrigin(`${origin}/payment-return`), origin);
  const f = await isolatedLivePaidFixture(db.pool, 1);
  for (let i = 0; i < 10; i++) await access.issueLinks('101', [f.view.publicCode]);
  await assert.rejects(access.issueLinks('101', [f.view.publicCode]), /RATE_LIMITED/);
});

test('P10 uncertain delivery is read-only with friendly attention state and denied ZIP', async () => {
  const f = await delivered(true);
  const s = await redeem(f.view.publicCode);
  const detail = await access.detail(s.session, f.view.publicCode);
  assert.equal(detail.status, 'ATTENTION');
  assert.equal(detail.fulfillmentState, 'DELIVERY_UNCERTAIN');
  assert.equal(detail.zipAvailable, false);
  const response = await customerDownload(
    request('/x', { ...s, method: 'POST' }),
    f.view.publicCode,
  );
  assert.deepEqual(await response.json(), { error: { code: 'DELIVERY_UNCERTAIN' } });
  assert.equal(supplierCalls, 1);
});

test('P10 historical P08 delivered order has no fake ZIP; expired/reconciling still viewable', async () => {
  await db.pool.query("ALTER TABLE orders ALTER COLUMN delivery_format SET DEFAULT 'P08'");
  try {
    const f = await delivered();
    const s = await redeem(f.view.publicCode);
    assert.equal((await access.detail(s.session, f.view.publicCode)).zipAvailable, false);
    assert.deepEqual(
      await (
        await customerDownload(request('/x', { ...s, method: 'POST' }), f.view.publicCode)
      ).json(),
      { error: { code: 'ZIP_UNAVAILABLE' } },
    );
    const expired = await isolatedLivePaidFixture(db.pool, 1, false);
    await db.pool.query("UPDATE orders SET payment_state='PAYMENT_EXPIRED' WHERE id=$1", [
      expired.orderId,
    ]);
    const e = await redeem(expired.view.publicCode);
    assert.equal((await access.detail(e.session, expired.view.publicCode)).status, 'EXPIRED');
    const attention = await isolatedLivePaidFixture(db.pool, 1);
    await db.pool.query("UPDATE orders SET purchase_state='QUEUED' WHERE id=$1", [
      attention.orderId,
    ]);
    await db.pool.query("UPDATE orders SET purchase_state='PURCHASING' WHERE id=$1", [
      attention.orderId,
    ]);
    await db.pool.query("UPDATE orders SET purchase_state='RECONCILING' WHERE id=$1", [
      attention.orderId,
    ]);
    const a = await redeem(attention.view.publicCode);
    assert.equal((await access.detail(a.session, attention.view.publicCode)).status, 'ATTENTION');
  } finally {
    await db.pool.query("ALTER TABLE orders ALTER COLUMN delivery_format SET DEFAULT 'ZIP_V1'");
  }
});

test('P10 localhost frontend redeems with local HttpOnly cookie and strict CSRF', async () => {
  const saved = process.env.CUSTOMER_WEB_BASE_URL;
  delete process.env.CUSTOMER_WEB_BASE_URL;
  try {
    const f = await isolatedLivePaidFixture(db.pool, 1);
    const local = 'http://localhost:3000';
    const localAccess = new CustomerOrderAccess(db.pool, local);
    const links = await localAccess.issueLinks('101', [f.view.publicCode]);
    assert.ok(links[f.view.publicCode]!.startsWith(`${local}/customer/orders/open#`));
    const boot = await customerSession(new NextRequest(`${local}/api/customer/session`));
    const csrfToken = (await boot.json()).data.csrfToken;
    assert.equal(boot.cookies.get('customer_dev_csrf')!.secure, false);
    assert.equal(boot.cookies.get('customer_dev_csrf')!.httpOnly, true);
    const post = await customerRedeem(
      new NextRequest(`${local}/api/customer/redeem`, {
        method: 'POST',
        headers: {
          origin: local,
          'sec-fetch-site': 'same-origin',
          'content-type': 'application/json',
          'x-customer-csrf': csrfToken,
          cookie: `customer_dev_csrf=${csrfToken}`,
        },
        body: JSON.stringify({ token: new URL(links[f.view.publicCode]!).hash.slice(7) }),
      }),
    );
    assert.equal(post.status, 200);
    const session = post.cookies.get('customer_dev_session')!;
    assert.equal(session.httpOnly, true);
    assert.equal(session.secure, false);
    assert.equal(
      (await localAccess.detail(session.value, f.view.publicCode)).publicCode,
      f.view.publicCode,
    );
  } finally {
    process.env.CUSTOMER_WEB_BASE_URL = saved;
  }
});

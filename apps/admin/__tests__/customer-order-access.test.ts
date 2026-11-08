import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { NextRequest } from 'next/server';
import { isolatedTestDatabase } from '@sumistore/database';
import { accessHash, CustomerOrderAccess } from '@sumistore/customer';
import { isolatedLivePaidFixture } from '@sumistore/fulfillment/testing';

test('P10 customer link real BFF and PostgreSQL: recovery, isolation, errors and diagnostics', async (t) => {
  const old = { ...process.env };
  Object.assign(process.env, { NODE_ENV: 'test' });
  process.env.APP_ENV = 'test';
  process.env.PAYMENT_RUNTIME_MODE = 'disabled';
  process.env.PURCHASE_RUNTIME_MODE = 'disabled';
  const db = await isolatedTestDatabase();
  const origin = 'http://localhost:3000';
  const url = new URL(process.env.TEST_DATABASE_URL || process.env.DATABASE_URL!);
  // Keep the BFF runtime schema-only so a missing object cannot silently fall
  // through to a shared public schema during outage simulation.
  url.searchParams.set('options', `-c search_path=${db.schema}`);
  const databaseUrl = url.toString();
  Object.assign(process.env, { DATABASE_URL: databaseUrl, CUSTOMER_WEB_BASE_URL: origin });
  const logs: string[] = [];
  const originalError = console.error;
  console.error = (...values) => {
    logs.push(values.join(' '));
  };
  const { customerSession, customerRedeem, customerDetail, customerDownload } =
    await import('../src/lib/server/customer-orders');
  const request = (path: string, cookie = '', method = 'GET', csrf = '', body?: string) =>
    new NextRequest(`${origin}/api/customer/${path}`, {
      method,
      headers: { origin, cookie, 'x-customer-csrf': csrf, 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body }),
    });
  const bootstrap = async (cookie = '') => {
    const response = await customerSession(request('session', cookie));
    assert.equal(response.status, 200);
    const csrf = (await response.json()).data.csrfToken;
    const sid = response.cookies.get('customer_dev_session')?.value;
    const cookies = response.cookies
      .getAll()
      .map((c) => `${c.name}=${c.value}`)
      .join('; ');
    return { csrf, sid, cookie: cookies + (sid ? '' : `; ${cookie}`) };
  };
  const access = new CustomerOrderAccess(db.pool, origin);
  const fixture = await isolatedLivePaidFixture(db.pool, 1);
  const link = async () => {
    const links = await access.issueLinks('101', [fixture.view.publicCode]);
    return new URL(links[fixture.view.publicCode]!).hash.slice('#token='.length);
  };
  const redeem = (token: string, browser: Awaited<ReturnType<typeof bootstrap>>) =>
    customerRedeem(
      request('redeem', browser.cookie, 'POST', browser.csrf, JSON.stringify({ token })),
    );
  try {
    await t.test('missing server config is safely diagnosed without using ZIP keys', async () => {
      process.env.DATABASE_URL = '';
      const browser = await bootstrap(); // CSRF bootstrap has no database dependency.
      const response = await redeem(randomBytes(32).toString('base64url'), browser);
      assert.equal(response.status, 503);
      const body = await response.json();
      assert.equal(body.error.code, 'SERVICE_UNAVAILABLE');
      assert.ok(body.requestId && response.headers.get('x-request-id') === body.requestId);
      process.env.DATABASE_URL = databaseUrl;
      process.env.CUSTOMER_WEB_BASE_URL = 'not-an-origin';
      const invalid = await customerSession(request('session'));
      assert.equal(invalid.status, 503);
      assert.equal((await invalid.json()).error.code, 'SERVICE_UNAVAILABLE');
      process.env.CUSTOMER_WEB_BASE_URL = origin;
    });
    let browser: Awaited<ReturnType<typeof bootstrap>>;
    let raw: string;
    await t.test(
      'fresh valid link opens and pre-established browser session survives a lost redeem response',
      async () => {
        browser = await bootstrap();
        assert.ok(browser.sid, 'HTTP-only browser binding must exist before consuming a token');
        raw = await link();
        assert.equal((await redeem(raw, browser)).status, 200);
        // Deliberately discard the response (and its Set-Cookie); retry with bootstrap cookies.
        const retry = await redeem(raw, browser);
        assert.equal(retry.status, 200);
        assert.ok(retry.cookies.get('customer_dev_session')?.value === browser.sid);
        const detail = await customerDetail(
          request(`orders/${fixture.view.publicCode}`, browser.cookie),
          fixture.view.publicCode,
        );
        assert.equal(detail.status, 200);
        assert.ok((await detail.json()).data.publicCode === fixture.view.publicCode);
        assert.equal(
          (await db.pool.query('SELECT count(*)::int n FROM customer_order_grants')).rows[0]!.n,
          1,
        );
        assert.equal(
          (
            await db.pool.query(
              "SELECT count(*)::int n FROM audit_logs WHERE action='CUSTOMER_LINK_REDEEMED'",
            )
          ).rows[0]!.n,
          1,
        );
      },
    );
    await t.test(
      'copied consumed token in another browser is denied and cannot reveal the order',
      async () => {
        const foreign = await bootstrap();
        const response = await redeem(raw, foreign);
        assert.equal(response.status, 410);
        assert.equal((await response.json()).error.code, 'LINK_EXPIRED');
        assert.equal(
          (await customerDetail(request('orders/foreign', foreign.cookie), fixture.view.publicCode))
            .status,
          401,
        );
      },
    );
    await t.test(
      'concurrent same-browser retry creates one grant and a different browser cannot win replay',
      async () => {
        const token = await link();
        const results = await Promise.all([redeem(token, browser), redeem(token, browser)]);
        assert.deepEqual(
          results.map((r) => r.status),
          [200, 200],
        );
        assert.equal((await redeem(token, await bootstrap())).status, 410);
        assert.equal(
          (await db.pool.query('SELECT count(*)::int n FROM customer_order_grants')).rows[0]!.n,
          1,
        );
      },
    );
    await t.test(
      'invalid, expired and revoked links consistently return 410 rather than 503',
      async () => {
        assert.equal((await redeem('invalid', browser)).status, 410);
        let token = await link();
        await db.pool.query(
          "UPDATE customer_order_links SET expires_at=now()-interval '1 second' WHERE token_hash=$1",
          [accessHash(token)],
        );
        assert.equal((await redeem(token, browser)).status, 410);
        token = await link();
        await db.pool.query(
          'UPDATE customer_order_links SET revoked_at=now() WHERE token_hash=$1',
          [accessHash(token)],
        );
        assert.equal((await redeem(token, browser)).status, 410);
      },
    );
    await t.test(
      'missing/forged cookie, foreign order and path traversal fail closed; CSRF/Origin remain enforced',
      async () => {
        for (const cookie of ['', 'customer_dev_session=forged'])
          assert.equal(
            (await customerDetail(request('orders/fixture', cookie), fixture.view.publicCode))
              .status,
            401,
          );
        assert.equal(
          (await customerDetail(request('orders/foreign', browser.cookie), 'SSFOREIGN')).status,
          404,
        );
        assert.equal(
          (await customerDetail(request('orders/foreign', browser.cookie), '../SSFOREIGN')).status,
          404,
        );
        const response = await customerDownload(
          request('orders/fixture/download', browser.cookie, 'POST', 'bad'),
          fixture.view.publicCode,
        );
        assert.equal(response.status, 403);
        const token = await link();
        const foreignOrigin = new NextRequest(`${origin}/api/customer/redeem`, {
          method: 'POST',
          headers: {
            origin: 'https://attacker.example',
            cookie: browser.cookie,
            'x-customer-csrf': browser.csrf,
            'content-type': 'application/json',
          },
          body: JSON.stringify({ token }),
        });
        assert.equal((await customerRedeem(foreignOrigin)).status, 403);
        assert.equal(
          (await customerRedeem(request('redeem', browser.cookie, 'POST', browser.csrf, '{bad')))
            .status,
          410,
        );
      },
    );
    await t.test(
      'missing schema is a real 503 and recovery preserves the unconsumed link',
      async () => {
        await db.pool.query('DELETE FROM customer_access_rates');
        const token = await link();
        await db.pool.query(
          'ALTER TABLE customer_order_links RENAME COLUMN token_hash TO missing_token_hash',
        );
        try {
          const response = await redeem(token, browser);
          assert.equal(response.status, 503);
          assert.equal((await response.json()).error.code, 'SERVICE_UNAVAILABLE');
        } finally {
          await db.pool.query(
            'ALTER TABLE customer_order_links RENAME COLUMN missing_token_hash TO token_hash',
          );
        }
        assert.equal((await redeem(token, browser)).status, 200);
      },
    );
    await t.test(
      'historical missing P17 projection reproduces detail 503; forward repair restores same grant',
      async () => {
        await db.pool.query('DROP FUNCTION p17_resolution_state(text,text,text,text,text)');
        const broken = await customerDetail(
          request('orders/test', browser.cookie),
          fixture.view.publicCode,
        );
        assert.equal(broken.status, 503);
        assert.equal((await broken.json()).error.code, 'SERVICE_UNAVAILABLE');
        assert.ok(logs.some((line) => JSON.parse(line).sqlState === '42883'));
        const before = (await db.pool.query('SELECT * FROM customer_order_grants')).rows;
        await db.pool.query(
          await readFile(
            new URL(
              '../../../supabase/migrations/0028_p17_resolution_projection.sql',
              import.meta.url,
            ),
            'utf8',
          ),
        );
        const after = await customerDetail(
          request('orders/test', browser.cookie),
          fixture.view.publicCode,
        );
        assert.equal(after.status, 200);
        assert.deepEqual((await db.pool.query('SELECT * FROM customer_order_grants')).rows, before);
      },
    );
    await t.test(
      'revoked grant and expired/revoked sessions never recover access by replay',
      async () => {
        await db.pool.query('DELETE FROM customer_order_grants');
        assert.equal(
          (await customerDetail(request('orders/fixture', browser.cookie), fixture.view.publicCode))
            .status,
          404,
        );
        assert.equal((await redeem(raw, browser)).status, 410);
        await db.pool.query(
          "UPDATE customer_web_sessions SET expires_at=now()-interval '1 second'",
        );
        assert.equal(
          (await customerDetail(request('orders/fixture', browser.cookie), fixture.view.publicCode))
            .status,
          401,
        );
        await db.pool.query(
          "UPDATE customer_web_sessions SET expires_at=now()+interval '1 minute',revoked_at=now()",
        );
        assert.equal(
          (await customerDetail(request('orders/fixture', browser.cookie), fixture.view.publicCode))
            .status,
          401,
        );
      },
    );
    await t.test('simultaneous fresh browsers have exactly one winner and one grant', async () => {
      await db.pool.query('DELETE FROM customer_access_rates');
      const token = await link();
      const a = await bootstrap(),
        b = await bootstrap();
      const outcomes = await Promise.all([redeem(token, a), redeem(token, b)]);
      assert.deepEqual(outcomes.map((r) => r.status).sort(), [200, 410]);
      const winner = outcomes[0]!.status === 200 ? a : b;
      const loser = outcomes[0]!.status === 200 ? b : a;
      assert.equal(
        (await customerDetail(request('orders/test', winner.cookie), fixture.view.publicCode))
          .status,
        200,
      );
      assert.equal(
        (await customerDetail(request('orders/test', loser.cookie), fixture.view.publicCode))
          .status,
        401,
      );
      assert.equal(
        (await db.pool.query('SELECT count(*)::int n FROM customer_order_grants')).rows[0]!.n,
        1,
      );
    });
    await t.test(
      'unexpected faults are 500 and never disguised as a dependency outage',
      async () => {
        const original = CustomerOrderAccess.prototype.detail;
        CustomerOrderAccess.prototype.detail = async () => {
          throw new Error('synthetic-internal-secret');
        };
        try {
          const response = await customerDetail(
            request('orders/test', browser.cookie),
            fixture.view.publicCode,
          );
          assert.equal(response.status, 500);
          assert.equal((await response.json()).error.code, 'INTERNAL_ERROR');
        } finally {
          CustomerOrderAccess.prototype.detail = original;
        }
        assert.ok(!logs.join().includes('synthetic-internal-secret'));
      },
    );
    await t.test('logs contain only safe diagnostic categories and request IDs', () => {
      assert.ok(logs.length >= 3);
      for (const line of logs) {
        const entry = JSON.parse(line);
        assert.ok(entry.requestId);
        assert.ok(!line.includes(databaseUrl));
        assert.ok(!line.includes(raw));
        assert.ok(!line.includes(browser.sid!));
        assert.ok(!line.includes(browser.csrf));
      }
    });
  } finally {
    console.error = originalError;
    process.env = old;
    await db.close();
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { NextRequest } from 'next/server';
import { isolatedTestDatabase } from '@sumistore/database';
import { CustomerOrderAccess } from '@sumistore/customer';
import { FulfillmentEngine } from '@sumistore/fulfillment';
import { isolatedLivePaidFixture, syntheticOptions } from '@sumistore/fulfillment/testing';

test('P10 real server-only download dual-reads keys and denies foreign/revoked/expired sessions, CSRF and missing/wrong keys', async () => {
  const db = await isolatedTestDatabase(),
    dir = await mkdtemp(join(tmpdir(), 'p10-test-'));
  const old = { ...process.env };
  const key = randomBytes(32).toString('base64'),
    v2 = randomBytes(32).toString('base64'),
    file = join(dir, 'keys.json');
  const origin = 'http://localhost:3000';
  try {
    const dbUrl = new URL(process.env.TEST_DATABASE_URL || process.env.DATABASE_URL!);
    dbUrl.searchParams.set('options', `-c search_path=${db.schema},public`);
    Object.assign(process.env, {
      NODE_ENV: 'test',
      APP_ENV: 'test',
      PURCHASE_RUNTIME_MODE: 'live',
      CUSTOMER_WEB_BASE_URL: origin,
      DATABASE_URL: dbUrl.toString(),
      FULFILLMENT_KEYRING_FILE: file,
      FULFILLMENT_ENCRYPTION_KEY_VERSION: 'v2',
    });
    process.env.FULFILLMENT_ENCRYPTION_KEY_BASE64 = v2;
    await writeFile(file, JSON.stringify({ v1: key, v2 }), { mode: 0o600 });
    const { customerSession, customerRedeem, customerDownload } =
      await import('../src/lib/server/customer-orders');
    const fixture = await isolatedLivePaidFixture(db.pool, 1);
    const engine = new FulfillmentEngine(
      db.pool,
      {
        mode: 'LIVE',
        purchase: async () => ({
          kind: 'CONFIRMED',
          httpStatus: 200,
          supplierOrderCode: 'ISOLATED_P10',
          items: ['ISOLATED_P10_ITEM'],
        }),
        findHistoricalPurchase: async () => ({ kind: 'NOT_SUPPORTED' }),
      },
      { mode: 'LIVE', sendPrivate: async () => ({ kind: 'SENT', messageId: '101' }) },
      {
        ...syntheticOptions(),
        mode: 'LIVE',
        fixtureTag: 'P08_LIVE',
        currentKeyVersion: 'v1',
        keyring: { v1: key },
      },
    );
    await engine.purchaseTick();
    await engine.deliveryTick();
    await engine.deliveryTick();
    const access = new CustomerOrderAccess(db.pool, origin);
    const links = await access.issueLinks('101', [fixture.view.publicCode]);
    const token = new URL(links[fixture.view.publicCode]!).hash.slice('#token='.length);
    const session = await customerSession(new NextRequest(`${origin}/api/customer/session`));
    const csrf = (await session.json()).data.csrfToken;
    const csrfCookie = session.cookies.get('customer_dev_csrf')!.value;
    const redeem = await customerRedeem(
      new NextRequest(`${origin}/api/customer/redeem`, {
        method: 'POST',
        headers: {
          origin,
          'content-type': 'application/json',
          'x-customer-csrf': csrf,
          cookie: `customer_dev_csrf=${csrfCookie}`,
        },
        body: JSON.stringify({ token }),
      }),
    );
    assert.equal(redeem.status, 200);
    const sid = redeem.cookies.get('customer_dev_session')!.value;
    const cookie = `customer_dev_csrf=${csrfCookie}; customer_dev_session=${sid}`;
    const request = (headers: Record<string, string> = {}) =>
      new NextRequest(`${origin}/api/customer/orders/${fixture.view.publicCode}/download`, {
        method: 'POST',
        headers: { origin, 'x-customer-csrf': csrf, cookie, ...headers },
      });
    const first = await customerDownload(request(), fixture.view.publicCode);
    assert.equal(
      first.status,
      200,
      first.status === 200 ? 'ZIP delivered' : JSON.stringify(await first.json()),
    );
    const zip = Buffer.from(await first.arrayBuffer());
    assert.equal(zip.readUInt32LE(0), 0x04034b50);
    const replay = await customerRedeem(
      new NextRequest(`${origin}/api/customer/redeem`, {
        method: 'POST',
        headers: { origin, 'content-type': 'application/json', 'x-customer-csrf': csrf, cookie },
        body: JSON.stringify({ token }),
      }),
    );
    assert.equal(replay.status, 200); // Existing valid session may recover its own granted order.
    assert.equal(
      (await customerDownload(request({ 'x-customer-csrf': 'bad' }), fixture.view.publicCode))
        .status,
      403,
    );
    assert.equal((await customerDownload(request(), 'SSFOREIGN')).status, 404);
    const another = await isolatedLivePaidFixture(db.pool, 1);
    assert.equal((await customerDownload(request(), another.view.publicCode)).status, 404);
    for (const value of [{ v2 }, { v1: v2, v2 }, { v9: v2 }]) {
      await writeFile(file, JSON.stringify(value));
      const result = await customerDownload(request(), fixture.view.publicCode);
      assert.equal(result.status, 409);
      assert.equal((await result.json()).error.code, 'ZIP_UNAVAILABLE');
    }
    await writeFile(file, JSON.stringify({ v1: key, v2 }));
    await db.pool.query('UPDATE customer_web_sessions SET revoked_at=now()');
    assert.equal((await customerDownload(request(), fixture.view.publicCode)).status, 401);
    await db.pool.query(
      "UPDATE customer_web_sessions SET revoked_at=NULL,expires_at=now()-interval '1 second'",
    );
    assert.equal((await customerDownload(request(), fixture.view.publicCode)).status, 401);
  } finally {
    process.env = old;
    await db.close();
    await rm(dir, { recursive: true, force: true });
  }
});

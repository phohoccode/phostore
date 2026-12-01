import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { isolatedTestDatabase } from '@sumistore/database';
import { localDatabaseUrl } from '@sumistore/database/pool';
import { CustomerOrderAccess } from '@sumistore/customer';
import { encryptUtf8 } from '@sumistore/security';
import { createCustomerSession, getCustomerSession } from './server/customer-auth';
import { GET as linkDetail } from '../app/api/customer/link-orders/[publicCode]/route';
import { POST as linkDownload } from '../app/api/customer/link-orders/[publicCode]/download/route';
import { GET as browserSession } from '../app/api/customer/session/route';
import { POST as redeem } from '../app/api/customer/redeem/route';
import { GET as webDetail } from '../app/api/customer/orders/[publicCode]/route';
import { POST as webDownload } from '../app/api/customer/orders/[publicCode]/download/route';
import {
  CustomerApiError,
  fetchCustomerSession,
  redeemCustomerLink,
  fetchCustomerLinkOrderDetail,
  downloadCustomerLinkArtifact,
} from './customer/client';

test('Bot link redeem, detail and ZIP keep their grant when an unrelated web login coexists', async (t) => {
  const db = await isolatedTestDatabase(); // validates a local target and creates a fresh schema
  const envNames = [
    'DATABASE_URL',
    'APP_ENV',
    'NODE_ENV',
    'CUSTOMER_WEB_BASE_URL',
    'CUSTOMER_SESSION_ENCRYPTION_KEY_BASE64',
    'CUSTOMER_SESSION_TTL_SECONDS',
    'FULFILLMENT_KEYRING_FILE',
    'FULFILLMENT_ENCRYPTION_KEY_BASE64',
    'FULFILLMENT_ENCRYPTION_KEY_VERSION',
  ];
  const previous = new Map(envNames.map((name) => [name, process.env[name]]));
  const originalFetch = globalThis.fetch;
  t.after(async () => {
    globalThis.fetch = originalFetch;
    for (const [name, value] of Array.from(previous)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    await db.close();
  });
  const databaseUrl = new URL(localDatabaseUrl());
  databaseUrl.searchParams.set('options', `-c search_path=${db.schema},public`);
  process.env.DATABASE_URL = databaseUrl.toString();
  process.env.APP_ENV = 'test';
  Object.assign(process.env, { NODE_ENV: 'test' });
  process.env.CUSTOMER_WEB_BASE_URL = 'http://localhost:3000';
  process.env.CUSTOMER_SESSION_ENCRYPTION_KEY_BASE64 = randomBytes(32).toString('base64');
  process.env.CUSTOMER_SESSION_TTL_SECONDS = '3600';
  process.env.FULFILLMENT_KEYRING_FILE = '';
  const key = randomBytes(32).toString('base64');
  process.env.FULFILLMENT_ENCRYPTION_KEY_BASE64 = key;
  process.env.FULFILLMENT_ENCRYPTION_KEY_VERSION = 'link-test';

  const owner = (
    await db.pool.query("INSERT INTO customers(telegram_user_id) VALUES('101') RETURNING id")
  ).rows[0].id;
  const publicCode = 'SSBOTLINKTEST';
  const orderId = (
    await db.pool.query(
      `INSERT INTO orders(public_code,customer_id,quantity,sale_price_snapshot_vnd,total_snapshot_vnd,
      payment_state,purchase_state,fulfillment_state,sales_channel,owner_telegram_snapshot,
      delivery_format,product_title_snapshot)
     VALUES($1,$2,1,25000,25000,'PAID','PURCHASED','DELIVERED','TELEGRAM_QR','101',
      'ZIP_V1','Synthetic link test') RETURNING id`,
      [publicCode, owner],
    )
  ).rows[0].id;
  const payload = 'link_test_account|synthetic_password';
  const encrypted = encryptUtf8(JSON.stringify([payload]), key, 'link-test', `${orderId}:101`);
  const fulfillment = (
    await db.pool.query(
      `INSERT INTO fulfillments(order_id,ciphertext,nonce,auth_tag,key_version,state,owner_telegram_snapshot,supplier_order_code_private)
     VALUES($1,$2,$3,$4,$5,'DELIVERED','101','SYNTHETIC-LINK-ORDER') RETURNING id`,
      [
        orderId,
        Buffer.from(encrypted.ciphertext, 'base64'),
        Buffer.from(encrypted.nonce, 'base64'),
        Buffer.from(encrypted.authTag, 'base64'),
        encrypted.keyVersion,
      ],
    )
  ).rows[0].id;
  await db.pool.query(
    `INSERT INTO fulfillment_delivery_parts(fulfillment_id,part_no,state,message_id,part_kind)
     VALUES($1,1,'SENT','12345','CREDENTIAL_ZIP_DOCUMENT')`,
    [fulfillment],
  );
  await db.pool.query(
    `INSERT INTO orders(public_code,customer_id,quantity,sale_price_snapshot_vnd,owner_telegram_snapshot)
     VALUES('SSUNGRANTED',$1,1,1000,'101')`,
    [owner],
  );

  // A real, encrypted Customer Auth session for a different customer, in the same cookie jar.
  const established = NextResponse.json({});
  const webSession = await createCustomerSession(established, {
    expires_in: 3600,
    access_token: 'synthetic-access',
    refresh_token: 'synthetic-refresh',
    user: {
      id: randomUUID(),
      email: 'link-audit@example.test',
      email_confirmed_at: new Date().toISOString(),
    },
  });
  assert.notEqual(webSession.customerId, owner);
  const jar = new Map<string, string>();
  const absorb = (response: NextResponse) => {
    for (const cookie of response.cookies.getAll()) jar.set(cookie.name, cookie.value);
  };
  absorb(established);
  const cookieHeader = () =>
    Array.from(jar)
      .map(([name, value]) => `${name}=${value}`)
      .join('; ');
  const request = (path: string, init: RequestInit = {}, cookies = cookieHeader()) => {
    const headers = new Headers(init.headers);
    headers.set('cookie', cookies);
    headers.set('origin', 'http://localhost:3000');
    headers.set('sec-fetch-site', 'same-origin');
    const { signal, ...restInit } = init;
    return new NextRequest(`http://localhost:3000${path}`, {
      ...restInit,
      headers,
      signal: signal ?? undefined,
    });
  };
  assert.equal((await getCustomerSession(request('/')))?.customerId, webSession.customerId);

  // Browser client + actual Next route handlers + isolated PostgreSQL, no provider/network calls.
  globalThis.fetch = async (input, init) => {
    const path = String(input);
    const req = request(path, init);
    let response: NextResponse;
    if (path === '/api/customer/session') response = await browserSession(req);
    else if (path === '/api/customer/redeem') response = await redeem(req);
    else {
      const match = path.match(/^\/api\/customer\/link-orders\/([^/]+)(\/download)?$/);
      assert.ok(match, 'Bot client must use the link-grant endpoint, not the web-auth endpoint');
      const params = Promise.resolve({ publicCode: decodeURIComponent(match[1]) });
      response = match[2] ? await linkDownload(req, { params }) : await linkDetail(req, { params });
    }
    absorb(response);
    return response;
  };
  const access = new CustomerOrderAccess(db.pool, 'http://localhost:3000');
  const links = await access.issueLinks('101', [publicCode]);
  const token = new URL(links[publicCode]).hash.slice('#token='.length);
  const csrf = await fetchCustomerSession();
  const opened = await redeemCustomerLink(token, csrf);
  assert.equal(opened.redirectPath, `/customer/orders/${publicCode}`);
  assert.equal((await redeemCustomerLink(token, csrf)).publicCode, publicCode); // lost response replay

  // Backward compatibility: an older page bundle may still call the generic
  // route. With both sessions present it must recover through the Telegram
  // grant instead of surfacing the authenticated customer's 404.
  const browserFetch = globalThis.fetch;
  let upstreamReads = 0;
  globalThis.fetch = async (input) => {
    assert.equal(new URL(String(input)).pathname, `/customer/orders/${publicCode}`);
    upstreamReads++;
    return NextResponse.json({ error: { code: 'CUSTOMER_ORDER_NOT_FOUND' } }, { status: 404 });
  };
  const oldDetail = await webDetail(request(`/api/customer/orders/${publicCode}`), {
    params: Promise.resolve({ publicCode }),
  });
  assert.equal(oldDetail.status, 200);
  assert.equal((await oldDetail.json()).data.publicCode, publicCode);
  const oldDownload = await webDownload(
    request(`/api/customer/orders/${publicCode}/download`, {
      method: 'POST',
      headers: { 'x-customer-csrf': csrf },
    }),
    { params: Promise.resolve({ publicCode }) },
  );
  assert.equal(oldDownload.status, 200);
  assert.match(oldDownload.headers.get('content-type') || '', /application\/zip/);
  assert.equal(upstreamReads, 1);

  // Authenticated dashboard requests still take priority for orders they own.
  globalThis.fetch = async () => NextResponse.json({ data: { publicCode: 'SSWEBOWNED' } });
  const ownWeb = await webDetail(request('/api/customer/orders/SSWEBOWNED'), {
    params: Promise.resolve({ publicCode: 'SSWEBOWNED' }),
  });
  assert.equal((await ownWeb.json()).data.publicCode, 'SSWEBOWNED');
  // Neither an unrelated order nor a forged/expired link session can turn the
  // canonical auth 404 into a successful read.
  globalThis.fetch = async () =>
    NextResponse.json({ error: { code: 'CUSTOMER_ORDER_NOT_FOUND' } }, { status: 404 });
  const denied = await webDetail(request('/api/customer/orders/SSUNGRANTED'), {
    params: Promise.resolve({ publicCode: 'SSUNGRANTED' }),
  });
  assert.equal(denied.status, 404);
  assert.equal((await denied.json()).error.code, 'CUSTOMER_ORDER_NOT_FOUND');
  const withoutLink = cookieHeader().replace(/customer_dev_session=[^;]*(;\s*)?/, '');
  const forged = `${withoutLink}; customer_dev_session=${randomBytes(32).toString('base64url')}`;
  for (const cookies of [withoutLink, forged]) {
    const denied = await webDetail(request('/unused', {}, cookies), {
      params: Promise.resolve({ publicCode }),
    });
    assert.equal(denied.status, 404);
    assert.equal((await denied.json()).error.code, 'CUSTOMER_ORDER_NOT_FOUND');
  }
  assert.equal(
    (
      await webDownload(
        request('/unused', {
          method: 'POST',
          headers: { 'x-customer-csrf': 'incorrect-csrf' },
        }),
        { params: Promise.resolve({ publicCode }) },
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await webDownload(
        request('/unused', {
          method: 'POST',
          headers: { 'x-customer-csrf': csrf },
          body: '{}',
        }),
        { params: Promise.resolve({ publicCode }) },
      )
    ).status,
    403,
  );
  globalThis.fetch = browserFetch;

  for (const withWebAuth of [true, false]) {
    const savedWebAuth = jar.get('customer_auth_session')!;
    if (!withWebAuth) jar.delete('customer_auth_session');
    const detail = await fetchCustomerLinkOrderDetail(publicCode);
    assert.equal(detail.status, 'DELIVERED');
    assert.equal(detail.zipAvailable, true);
    assert.equal(detail.artifactAvailable, detail.zipAvailable);
    assert.ok(!JSON.stringify(detail).includes(payload));
    assert.equal((await fetchCustomerLinkOrderDetail(publicCode)).publicCode, publicCode); // reload
    const zip = await downloadCustomerLinkArtifact(publicCode, csrf);
    assert.equal(zip.filename, `SumiStore_${publicCode}.zip`);
    assert.deepEqual(
      Array.from(new Uint8Array(await zip.blob.arrayBuffer()).slice(0, 4)),
      [80, 75, 3, 4],
    );
    if (!withWebAuth) jar.set('customer_auth_session', savedWebAuth);
  }

  const fileBytes = Buffer.from([0, 255, 10, 1]);
  const filePayload = JSON.stringify({
    __delivery_entitlement_v1: 'file',
    filename: 'supplier.data',
    mimeType: 'application/x-supplier',
    base64: fileBytes.toString('base64'),
  });
  const fileEncrypted = encryptUtf8(
    JSON.stringify([filePayload]),
    key,
    'link-test',
    `${orderId}:101`,
  );
  await db.pool.query('UPDATE fulfillments SET ciphertext=$2,nonce=$3,auth_tag=$4 WHERE id=$1', [
    fulfillment,
    Buffer.from(fileEncrypted.ciphertext, 'base64'),
    Buffer.from(fileEncrypted.nonce, 'base64'),
    Buffer.from(fileEncrypted.authTag, 'base64'),
  ]);
  for (const suffix of ['', '?format=zip']) {
    const response = await linkDownload(
      request(`/api/customer/link-orders/${publicCode}/download${suffix}`, {
        method: 'POST',
        headers: { 'x-customer-csrf': csrf },
      }),
      { params: Promise.resolve({ publicCode }) },
    );
    assert.equal(response.status, 200);
    assert.equal(
      response.headers.get('content-type'),
      suffix ? 'application/zip' : 'application/octet-stream',
    );
    const downloaded = Buffer.from(await response.arrayBuffer());
    if (suffix) assert.deepEqual([...downloaded.subarray(0, 4)], [80, 75, 3, 4]);
    else {
      assert.deepEqual(downloaded, fileBytes);
      assert.match(response.headers.get('content-disposition')!, /supplier\.data/);
    }
  }

  const errorStatus = (status: number) => (error: unknown) =>
    error instanceof CustomerApiError && error.status === status;
  await assert.rejects(fetchCustomerLinkOrderDetail('SSUNGRANTED'), errorStatus(404));
  await assert.rejects(downloadCustomerLinkArtifact('SSUNGRANTED', csrf), errorStatus(404));
  await db.pool.query(
    `INSERT INTO orders(public_code,customer_id,quantity,sale_price_snapshot_vnd)
     VALUES('SSWEBONLY',$1,1,1000)`,
    [webSession.customerId],
  );
  await assert.rejects(fetchCustomerLinkOrderDetail('SSWEBONLY'), errorStatus(404));
  await assert.rejects(
    downloadCustomerLinkArtifact(publicCode, 'incorrect-csrf'),
    errorStatus(403),
  );
  const params = Promise.resolve({ publicCode });
  const downloadPath = `/api/customer/link-orders/${publicCode}/download`;
  const crossOrigin = request(downloadPath, {
    method: 'POST',
    headers: { 'x-customer-csrf': csrf },
  });
  crossOrigin.headers.set('origin', 'https://other.example');
  assert.equal((await linkDownload(crossOrigin, { params })).status, 403);
  assert.equal(
    (
      await linkDownload(
        request(downloadPath, {
          method: 'POST',
          headers: { 'x-customer-csrf': csrf },
          body: '{}',
        }),
        { params },
      )
    ).status,
    403,
  );
  const authOnly = Array.from(jar)
    .filter(([name]) => name !== 'customer_dev_session')
    .map(([name, value]) => `${name}=${value}`)
    .join('; ');
  assert.equal((await linkDetail(request('/unused', {}, authOnly), { params })).status, 401);
  assert.equal(
    (
      await linkDownload(
        request(
          downloadPath,
          {
            method: 'POST',
            headers: { 'x-customer-csrf': csrf },
          },
          authOnly,
        ),
        { params },
      )
    ).status,
    401,
  );
  const stolen = request(
    '/api/customer/redeem',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-customer-csrf': csrf },
      body: JSON.stringify({ token }),
    },
    `customer_dev_csrf=${csrf}; customer_dev_session=${randomBytes(32).toString('base64url')}`,
  );
  assert.equal((await redeem(stolen)).status, 410);
  await db.pool.query('UPDATE customer_web_sessions SET revoked_at=now()');
  await assert.rejects(fetchCustomerLinkOrderDetail(publicCode), errorStatus(401));
  await assert.rejects(downloadCustomerLinkArtifact(publicCode, csrf), errorStatus(401));
  // Expired links remain expired; a new Bot link can establish a fresh grant.
  const freshLinks = await access.issueLinks('101', [publicCode]);
  const freshToken = new URL(freshLinks[publicCode]).hash.slice('#token='.length);
  await redeemCustomerLink(freshToken, csrf);
  assert.equal((await fetchCustomerLinkOrderDetail(publicCode)).publicCode, publicCode);
  await db.pool.query("UPDATE customer_web_sessions SET expires_at=now()-interval '1 second'");
  await assert.rejects(fetchCustomerLinkOrderDetail(publicCode), errorStatus(401));
  await db.pool.query("UPDATE customer_order_links SET expires_at=now()-interval '1 second'");
  await assert.rejects(redeemCustomerLink(freshToken, csrf), errorStatus(410));

  // Verify per-caller rate-limit isolation across different client IPs (prevents global 'web' DoS).
  const prevHops = process.env.CUSTOMER_AUTH_TRUSTED_PROXY_HOPS;
  process.env.CUSTOMER_AUTH_TRUSTED_PROXY_HOPS = '1';
  try {
    const isolatedLinks = await access.issueLinks('101', [publicCode]);
    const validToken = new URL(isolatedLinks[publicCode]).hash.slice('#token='.length);
    for (let i = 0; i < 20; i++) {
      const spam = await redeem(
        request('/api/customer/redeem', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-customer-csrf': csrf,
            'x-forwarded-for': '198.51.100.10',
          },
          body: JSON.stringify({ token: 'invalid-token' }),
        }),
      );
      assert.equal(spam.status, 410);
    }
    const blocked = await redeem(
      request('/api/customer/redeem', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-customer-csrf': csrf,
          'x-forwarded-for': '198.51.100.10',
        },
        body: JSON.stringify({ token: validToken }),
      }),
    );
    assert.equal(blocked.status, 429);

    const otherCaller = await redeem(
      request('/api/customer/redeem', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-customer-csrf': csrf,
          'x-forwarded-for': '198.51.100.11',
        },
        body: JSON.stringify({ token: validToken }),
      }),
    );
    assert.equal(otherCaller.status, 200);
  } finally {
    if (prevHops === undefined) delete process.env.CUSTOMER_AUTH_TRUSTED_PROXY_HOPS;
    else process.env.CUSTOMER_AUTH_TRUSTED_PROXY_HOPS = prevHops;
  }
});

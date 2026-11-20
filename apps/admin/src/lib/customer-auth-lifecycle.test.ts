import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { isolatedTestDatabase } from '@sumistore/database';
import { localDatabaseUrl } from '@sumistore/database/pool';
import {
  createCustomerSession,
  getCustomerSession,
  getCustomerSessionWithBearerToken,
  beginGoogleLogin,
  beginTelegramLogin,
  bindCustomerOAuthStart,
  consumeCustomerOAuthCallback,
} from './server/customer-auth';
import { POST as resend } from '../app/api/customer/auth/resend-confirmation/route';
import { POST as register } from '../app/api/customer/auth/register/route';
import { POST as recover } from '../app/api/customer/auth/forgot-password/route';
import { GET as callback } from '../app/auth/callback/route';

let db: Awaited<ReturnType<typeof isolatedTestDatabase>>;
const names = [
  'DATABASE_URL',
  'APP_ENV',
  'CUSTOMER_WEB_BASE_URL',
  'CUSTOMER_SESSION_ENCRYPTION_KEY_BASE64',
  'CUSTOMER_SESSION_TTL_SECONDS',
  'CUSTOMER_GOOGLE_OIDC_ENABLED',
  'CUSTOMER_TELEGRAM_OIDC_ENABLED',
  'SUPABASE_URL',
  'SUPABASE_ANON_KEY',
];
const previous = new Map(names.map((name) => [name, process.env[name]]));
const originalFetch = globalThis.fetch;
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const auth = (subject = randomUUID(), provider?: 'google' | 'custom:telegram') => ({
  access_token: 'synthetic-access',
  refresh_token: 'synthetic-refresh',
  expires_in: 3600,
  user: {
    id: subject,
    email: 'verified@example.test',
    email_confirmed_at: new Date().toISOString(),
    identities: provider ? [{ provider, identity_data: { sub: `synthetic-${subject}` } }] : [],
  },
});
const request = (url: string, cookies = '') =>
  new NextRequest(url, { headers: { cookie: cookies } });
function cookieHeader(response: NextResponse): string {
  return response.cookies
    .getAll()
    .filter((cookie) => cookie.value)
    .map((cookie) => `${cookie.name}=${cookie.value}`)
    .join('; ');
}

before(async () => {
  db = await isolatedTestDatabase();
  const url = new URL(localDatabaseUrl());
  url.searchParams.set('options', `-c search_path=${db.schema},public`);
  Object.assign(process.env, {
    DATABASE_URL: url.toString(),
    APP_ENV: 'test',
    CUSTOMER_WEB_BASE_URL: 'https://public.example.test',
    CUSTOMER_SESSION_ENCRYPTION_KEY_BASE64: randomBytes(32).toString('base64'),
    CUSTOMER_SESSION_TTL_SECONDS: '7200',
    CUSTOMER_GOOGLE_OIDC_ENABLED: 'true',
    CUSTOMER_TELEGRAM_OIDC_ENABLED: 'true',
    SUPABASE_URL: 'https://provider.example.test',
    SUPABASE_ANON_KEY: 'synthetic-public-key',
  });
});
after(async () => {
  globalThis.fetch = originalFetch;
  for (const [name, value] of previous) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  await db.close();
});

test('all email starts use the public callback and resend code is exchanged exactly once', async () => {
  let redirect = new URL('https://invalid.example');
  globalThis.fetch = async (url, init) => {
    const target = new URL(String(url));
    assert.equal(target.hostname, 'provider.example.test');
    assert(init?.signal);
    const body = JSON.parse(String(init?.body));
    if (target.searchParams.get('grant_type') === 'pkce') {
      assert(body.code_verifier);
      return Response.json(auth());
    }
    redirect = new URL(target.searchParams.get('redirect_to')!);
    assert.equal(redirect.origin, 'https://public.example.test');
    assert.equal(redirect.pathname, '/auth/callback');
    assert(body.code_challenge);
    return Response.json({});
  };
  for (const [route, action, provider] of [
    [register, 'register', 'signup'],
    [recover, 'forgot-password', 'recovery'],
    [resend, 'resend-confirmation', 'signup'],
  ] as const) {
    const response = await route(
      new NextRequest(`http://0.0.0.0:3000/api/customer/auth/${action}`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: 'https://public.example.test',
          'x-forwarded-for': `test-${action}`,
        },
        body: JSON.stringify({ email: 'user@example.test', password: 'password1234' }),
      }),
    );
    assert([200, 202].includes(response.status), action);
    assert.equal(redirect.searchParams.get('provider'), provider);
  }
  redirect.searchParams.set('code', 'synthetic-code');
  const response = await callback(request(redirect.toString()));
  assert.equal(response.headers.get('location'), 'https://public.example.test/account');
  assert(cookieHeader(response).includes('customer_auth'));
  assert(response.cookies.get('customer_auth_csrf')?.value);
  assert(
    await getCustomerSession(
      request('https://public.example.test/account', cookieHeader(response)),
    ),
  );
  const repeated = await callback(request(redirect.toString()));
  assert(repeated.headers.get('location')?.includes('AUTH_STATE_INVALID'));
});

test('real session refresh follows access expiry, rotates once, and keeps provider outages recoverable', async () => {
  const established = NextResponse.json({});
  const fixture = auth();
  await createCustomerSession(established, { ...fixture, expires_in: 1 });
  const cookies = cookieHeader(established);
  const record = (
    await db.pool.query('SELECT * FROM customer_auth_sessions WHERE auth_subject=$1', [
      fixture.user.id,
    ])
  ).rows[0];
  let calls = 0;
  globalThis.fetch = async () => {
    ++calls;
    await new Promise((resolve) => setTimeout(resolve, 20));
    return Response.json({ ...fixture, access_token: 'rotated-access' });
  };
  const results = await Promise.all([
    getCustomerSessionWithBearerToken(request('https://public.example.test/a', cookies)),
    getCustomerSessionWithBearerToken(request('https://public.example.test/b', cookies)),
  ]);
  assert.equal(calls, 1);
  assert(results.every((value) => value?.bearerToken === 'rotated-access'));
  const updated = (
    await db.pool.query('SELECT * FROM customer_auth_sessions WHERE session_hash=$1', [
      record.session_hash,
    ])
  ).rows[0];
  assert.equal(updated.expires_at.getTime(), record.expires_at.getTime());
  await db.pool.query(
    'UPDATE customer_auth_sessions SET access_expires_at=now() WHERE session_hash=$1',
    [record.session_hash],
  );
  globalThis.fetch = async () => Response.json({ error: 'outage' }, { status: 503 });
  await assert.rejects(
    getCustomerSession(request('https://public.example.test/c', cookies)),
    /AUTH_PROVIDER_UNAVAILABLE/,
  );
  assert.equal(
    (
      await db.pool.query('SELECT revoked_at FROM customer_auth_sessions WHERE session_hash=$1', [
        record.session_hash,
      ])
    ).rows[0].revoked_at,
    null,
  );
  globalThis.fetch = async () => Response.json({ error: 'invalid refresh' }, { status: 400 });
  assert.equal(await getCustomerSession(request('https://public.example.test/d', cookies)), null);
});

test('OAuth transactions bind provider, verifier, next and original linking session across tabs', async () => {
  const response = NextResponse.json({});
  const fixture = auth();
  const owner = await createCustomerSession(response, fixture);
  const cookies = cookieHeader(response);
  const start = await beginTelegramLogin('/account/security', owner.customerId);
  const make = () =>
    bindCustomerOAuthStart(
      request('https://public.example.test/start', cookies),
      start,
      'TELEGRAM_OIDC',
      '/account/security',
      owner.customerId,
    );
  const first = await make(),
    second = await make();
  assert.notEqual(first.cookieName, second.cookieName);
  const appState = (bound: { url: string }) =>
    new URL(new URL(bound.url).searchParams.get('redirect_to')!).searchParams.get('app_state')!;
  await assert.rejects(
    consumeCustomerOAuthCallback(
      request('https://public.example.test/callback', cookies),
      appState(first),
      'GOOGLE',
      start.verifier,
    ),
    /AUTH_STATE_INVALID/,
  );
  await assert.rejects(
    consumeCustomerOAuthCallback(
      request('https://public.example.test/callback', 'customer_auth_session=different'),
      appState(second),
      'TELEGRAM_OIDC',
      start.verifier,
    ),
    /AUTH_STATE_INVALID/,
  );
  const valid = await make();
  assert.deepEqual(
    await consumeCustomerOAuthCallback(
      request('https://public.example.test/callback', cookies),
      appState(valid),
      'TELEGRAM_OIDC',
      start.verifier,
    ),
    { nextPath: '/account/security', customerId: owner.customerId },
  );
  await assert.rejects(
    consumeCustomerOAuthCallback(
      request('https://public.example.test/callback', cookies),
      appState(valid),
      'TELEGRAM_OIDC',
      start.verifier,
    ),
    /AUTH_STATE_INVALID/,
  );

  const google = await beginGoogleLogin('/account?tab=orders');
  const bound = await bindCustomerOAuthStart(
    request('https://public.example.test/start'),
    google,
    'GOOGLE',
    '/account?tab=orders',
  );
  globalThis.fetch = async () => Response.json(auth(randomUUID(), 'google'));
  const target = new URL(new URL(bound.url).searchParams.get('redirect_to')!);
  target.searchParams.set('code', 'supabase-code');
  target.searchParams.set('next', '/tampered');
  const result = await callback(
    request(target.toString(), `${bound.cookieName}=${google.verifier}`),
  );
  assert.equal(result.headers.get('location'), 'https://public.example.test/account?tab=orders');
  assert.equal(result.cookies.get(bound.cookieName)?.value, '');
  assert(
    (
      await db.pool.query('SELECT consumed_at FROM customer_auth_states WHERE state_hash=$1', [
        hash(appState(bound)),
      ])
    ).rows[0].consumed_at,
  );
});

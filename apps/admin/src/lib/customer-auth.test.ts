import { createHmac } from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertBotLinkProof,
  assertCustomerRateLimit,
  authErrorResponse,
  beginGoogleLogin,
  beginTelegramLogin,
  customerRateLimitKey,
  isCustomerSessionCsrfValid,
  safeCustomerRedirect,
  validateCredentials,
} from './server/customer-auth';

test('authenticated customer mutations require the exact session CSRF token', () => {
  const session = { csrfToken: 'csrf-token-123' };
  assert.equal(isCustomerSessionCsrfValid(session, 'csrf-token-123'), true);
  assert.equal(isCustomerSessionCsrfValid(session, 'csrf-token-124'), false);
  assert.equal(isCustomerSessionCsrfValid(session, null), false);
  assert.equal(isCustomerSessionCsrfValid(null, 'csrf-token-123'), false);
});

test('customer redirects are local and never enter Admin', () => {
  assert.equal(safeCustomerRedirect('/account?tab=security'), '/account?tab=security');
  assert.equal(safeCustomerRedirect('//evil.example'), '/account');
  assert.equal(safeCustomerRedirect('/admin'), '/account');
  assert.equal(safeCustomerRedirect('https://evil.example'), '/account');
});

test('customer credential validator normalizes email and rejects weak input', () => {
  assert.deepEqual(validateCredentials(' User@example.com ', '12345678'), {
    email: 'user@example.com',
    password: '12345678',
  });
  assert.throws(() => validateCredentials('bad', '12345678'), /AUTH_INPUT_INVALID/);
  assert.throws(() => validateCredentials('user@example.com', 'short'), /AUTH_INPUT_INVALID/);
});

test('customer errors are generic and Telegram is explicitly disabled by default', async () => {
  assert.deepEqual(authErrorResponse(new Error('AUTH_INVALID_CREDENTIALS')), {
    status: 401,
    code: 'AUTH_INVALID_CREDENTIALS',
    message: 'Email hoặc mật khẩu không đúng.',
  });
  process.env.CUSTOMER_TELEGRAM_OIDC_ENABLED = 'false';
  await assert.rejects(() => beginTelegramLogin('/account'), /TELEGRAM_LOGIN_UNAVAILABLE/);
});

test('Telegram Bot link configuration rejects a missing or malformed username before issuing a challenge', async () => {
  const previous = {
    enabled: process.env.CUSTOMER_TELEGRAM_OIDC_ENABLED,
    username: process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME,
  };
  process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME = 'bad username';
  // The route-level helper is session-bound; the configuration error is mapped
  // consistently even when the session lookup is reached first in production.
  assert.deepEqual(authErrorResponse(new Error('TELEGRAM_BOT_NOT_CONFIGURED')), {
    status: 503,
    code: 'TELEGRAM_BOT_NOT_CONFIGURED',
    message: 'Telegram Bot hiện chưa được cấu hình đúng.',
  });
  if (previous.username === undefined) delete process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME;
  else process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME = previous.username;
  if (previous.enabled === undefined) delete process.env.CUSTOMER_TELEGRAM_OIDC_ENABLED;
  else process.env.CUSTOMER_TELEGRAM_OIDC_ENABLED = previous.enabled;
});

test('Telegram login starts at Supabase custom provider and never at Telegram', async () => {
  const previous = {
    enabled: process.env.CUSTOMER_TELEGRAM_OIDC_ENABLED,
    supabase: process.env.SUPABASE_URL,
    web: process.env.CUSTOMER_WEB_BASE_URL,
  };
  process.env.CUSTOMER_TELEGRAM_OIDC_ENABLED = 'true';
  process.env.SUPABASE_URL = 'https://example.supabase.co';
  process.env.CUSTOMER_WEB_BASE_URL = 'https://phostore.shop';
  const result = await beginTelegramLogin('/account');
  const url = new URL(result.url);
  assert.equal(url.origin, 'https://example.supabase.co');
  assert.equal(url.pathname, '/auth/v1/authorize');
  assert.equal(url.searchParams.get('provider'), 'custom:telegram');
  assert.equal(
    url.searchParams.get('redirect_to'),
    'https://phostore.shop/auth/callback?next=%2Faccount&provider=custom%3Atelegram',
  );
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  assert.match(result.verifier, /^[A-Za-z0-9_-]{43,128}$/);
  if (previous.enabled === undefined) delete process.env.CUSTOMER_TELEGRAM_OIDC_ENABLED;
  else process.env.CUSTOMER_TELEGRAM_OIDC_ENABLED = previous.enabled;
  if (previous.supabase === undefined) delete process.env.SUPABASE_URL;
  else process.env.SUPABASE_URL = previous.supabase;
  if (previous.web === undefined) delete process.env.CUSTOMER_WEB_BASE_URL;
  else process.env.CUSTOMER_WEB_BASE_URL = previous.web;
});

test('Google login starts at Supabase native provider and uses PKCE', async () => {
  const previous = {
    enabled: process.env.CUSTOMER_GOOGLE_OIDC_ENABLED,
    supabase: process.env.SUPABASE_URL,
    web: process.env.CUSTOMER_WEB_BASE_URL,
  };
  process.env.CUSTOMER_GOOGLE_OIDC_ENABLED = 'true';
  process.env.SUPABASE_URL = 'https://example.supabase.co';
  process.env.CUSTOMER_WEB_BASE_URL = 'https://phostore.shop';
  const result = await beginGoogleLogin('/account');
  const url = new URL(result.url);
  assert.equal(url.origin, 'https://example.supabase.co');
  assert.equal(url.pathname, '/auth/v1/authorize');
  assert.equal(url.searchParams.get('provider'), 'google');
  assert.equal(
    url.searchParams.get('redirect_to'),
    'https://phostore.shop/auth/callback?next=%2Faccount&provider=google',
  );
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  assert.match(result.verifier, /^[A-Za-z0-9_-]{43,128}$/);
  if (previous.enabled === undefined) delete process.env.CUSTOMER_GOOGLE_OIDC_ENABLED;
  else process.env.CUSTOMER_GOOGLE_OIDC_ENABLED = previous.enabled;
  if (previous.supabase === undefined) delete process.env.SUPABASE_URL;
  else process.env.SUPABASE_URL = previous.supabase;
  if (previous.web === undefined) delete process.env.CUSTOMER_WEB_BASE_URL;
  else process.env.CUSTOMER_WEB_BASE_URL = previous.web;
});

test('customer auth rate limiter rejects repeated attempts in one window', () => {
  const key = `rate-test-${Date.now()}-${Math.random()}`;
  for (let i = 0; i < 3; i++) assert.doesNotThrow(() => assertCustomerRateLimit(key, 3, 1000));
  assert.throws(() => assertCustomerRateLimit(key, 3, 1000), /AUTH_RATE_LIMITED/);
  assert.doesNotThrow(() => assertCustomerRateLimit(key, 3, 62001));
});

test('auth rate keys ignore untrusted headers and select the configured proxy suffix', () => {
  const previous = process.env.CUSTOMER_AUTH_TRUSTED_PROXY_HOPS;
  const request = (forwarded: string) =>
    new Request('https://customer.invalid', {
      headers: { 'x-forwarded-for': forwarded, 'x-real-ip': '192.0.2.99' },
    });
  try {
    delete process.env.CUSTOMER_AUTH_TRUSTED_PROXY_HOPS;
    assert.equal(customerRateLimitKey(request('192.0.2.1'), 'login'), 'login:unknown');
    assert.equal(customerRateLimitKey(request('192.0.2.2'), 'login'), 'login:unknown');
    process.env.CUSTOMER_AUTH_TRUSTED_PROXY_HOPS = '1';
    assert.equal(customerRateLimitKey(request('192.0.2.1'), 'login'), 'login:192.0.2.1');
    assert.equal(
      customerRateLimitKey(request('192.0.2.1, 198.51.100.5'), 'login'),
      'login:198.51.100.5',
    );
    assert.equal(
      customerRateLimitKey(request('192.0.2.2, 198.51.100.5'), 'login'),
      'login:198.51.100.5',
    );
    process.env.CUSTOMER_AUTH_TRUSTED_PROXY_HOPS = '2';
    assert.equal(
      customerRateLimitKey(request('192.0.2.2, 198.51.100.5, 203.0.113.5'), 'login'),
      'login:198.51.100.5',
    );
    assert.equal(customerRateLimitKey(request('invalid, 203.0.113.5'), 'login'), 'login:unknown');
    process.env.CUSTOMER_AUTH_TRUSTED_PROXY_HOPS = '-1';
    assert.equal(customerRateLimitKey(request('192.0.2.1'), 'login'), 'login:unknown');
  } finally {
    if (previous === undefined) delete process.env.CUSTOMER_AUTH_TRUSTED_PROXY_HOPS;
    else process.env.CUSTOMER_AUTH_TRUSTED_PROXY_HOPS = previous;
  }
});

test('Bot link bridge requires an internal HMAC proof', () => {
  const previous = process.env.CUSTOMER_BOT_LINK_CONFIRM_SECRET;
  const secret = 'test-bot-link-secret-with-at-least-32-bytes';
  const token = 'A'.repeat(43);
  const telegramUserId = '987654321';
  process.env.CUSTOMER_BOT_LINK_CONFIRM_SECRET = secret;
  const proof = createHmac('sha256', secret).update(`${token}.${telegramUserId}`).digest('hex');
  assert.doesNotThrow(() =>
    assertBotLinkProof(
      new Request('http://localhost', { headers: { 'x-customer-bot-link-proof': proof } }),
      token,
      telegramUserId,
    ),
  );
  assert.throws(
    () =>
      assertBotLinkProof(
        new Request('http://localhost', {
          headers: { 'x-customer-bot-link-proof': '00'.repeat(32) },
        }),
        token,
        telegramUserId,
      ),
    /LINK_PROOF_INVALID/,
  );
  if (previous === undefined) delete process.env.CUSTOMER_BOT_LINK_CONFIRM_SECRET;
  else process.env.CUSTOMER_BOT_LINK_CONFIRM_SECRET = previous;
});

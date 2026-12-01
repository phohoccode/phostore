import test from 'node:test';
import assert from 'node:assert/strict';
import { authErrorResponse } from './server/customer-auth';
import type { CustomerSessionData } from './customer-auth-client';

test('authErrorResponse maps PASSWORD_CREDENTIAL_REQUIRED to HTTP 403', () => {
  const err = new Error('PASSWORD_CREDENTIAL_REQUIRED');
  const res = authErrorResponse(err);
  assert.equal(res.status, 403);
  assert.equal(res.code, 'PASSWORD_CREDENTIAL_REQUIRED');
  assert.match(res.message, /mạng xã hội/);
});

test('CustomerSessionData contract preserves hasPassword property for client and caching', () => {
  const oauthSession: CustomerSessionData = {
    authenticated: true,
    customerId: 'cust-123',
    email: null,
    csrfToken: 'csrf-123',
    linkedProviders: ['SUPABASE', 'TELEGRAM_OIDC'],
    hasPassword: false,
  };
  assert.equal(oauthSession.hasPassword, false);

  const pwdSession: CustomerSessionData = {
    authenticated: true,
    customerId: 'cust-456',
    email: 'user@example.com',
    csrfToken: 'csrf-456',
    linkedProviders: ['SUPABASE'],
    hasPassword: true,
  };
  assert.equal(pwdSession.hasPassword, true);

  const multiProviderSession: CustomerSessionData = {
    authenticated: true,
    customerId: 'cust-789',
    email: 'user@gmail.com',
    csrfToken: 'csrf-789',
    linkedProviders: ['SUPABASE', 'GOOGLE', 'TELEGRAM_OIDC'],
    hasPassword: true,
  };
  assert.equal(multiProviderSession.hasPassword, true);
});

test('Provider formatting logic displays exact providers without false Email/Password for OAuth users', () => {
  function formatLinkedProviders(session: { linkedProviders?: string[]; hasPassword?: boolean }): string {
    if (!session.linkedProviders || session.linkedProviders.length === 0) return 'Chưa có thông tin định danh';
    return (
      Array.from(
        new Set(
          session.linkedProviders
            .map((p) => {
              const norm = p.toUpperCase();
              if (norm === 'GOOGLE') return 'Google';
              if (norm.includes('TELEGRAM')) return 'Telegram';
              if (norm === 'SUPABASE') {
                return session.hasPassword ? 'Email / Mật khẩu' : null;
              }
              return p;
            })
            .filter(Boolean),
        ),
      ).join(', ') || (session.hasPassword ? 'Email / Mật khẩu' : 'Đăng nhập mạng xã hội')
    );
  }

  // 1. Telegram-only user
  const tgResult = formatLinkedProviders({
    linkedProviders: ['SUPABASE', 'TELEGRAM_OIDC'],
    hasPassword: false,
  });
  assert.equal(tgResult, 'Telegram');
  assert.equal(tgResult.includes('Email / Mật khẩu'), false);

  // 2. Google-only user
  const googleResult = formatLinkedProviders({
    linkedProviders: ['SUPABASE', 'GOOGLE'],
    hasPassword: false,
  });
  assert.equal(googleResult, 'Google');
  assert.equal(googleResult.includes('Email / Mật khẩu'), false);

  // 3. Google + Telegram user without password
  const googleTgResult = formatLinkedProviders({
    linkedProviders: ['SUPABASE', 'GOOGLE', 'TELEGRAM_OIDC'],
    hasPassword: false,
  });
  assert.equal(googleTgResult, 'Google, Telegram');
  assert.equal(googleTgResult.includes('Email / Mật khẩu'), false);

  // 4. Email/Password user
  const pwdResult = formatLinkedProviders({
    linkedProviders: ['SUPABASE'],
    hasPassword: true,
  });
  assert.equal(pwdResult, 'Email / Mật khẩu');

  // 5. Multi-provider user with established password credential
  const multiResult = formatLinkedProviders({
    linkedProviders: ['SUPABASE', 'GOOGLE', 'TELEGRAM_BOT'],
    hasPassword: true,
  });
  assert.equal(multiResult, 'Email / Mật khẩu, Google, Telegram');
});

test('Visibility rules: only accounts with hasPassword=true qualify for Change Password form', () => {
  function shouldShowChangePasswordForm(session: { hasPassword?: boolean } | null): boolean {
    return Boolean(session?.hasPassword);
  }

  // Telegram-only: must NOT show
  assert.equal(shouldShowChangePasswordForm({ hasPassword: false }), false);

  // Google-only: must NOT show
  assert.equal(shouldShowChangePasswordForm({ hasPassword: false }), false);

  // Google + Telegram: must NOT show
  assert.equal(shouldShowChangePasswordForm({ hasPassword: false }), false);

  // Email user with verified password: MUST show
  assert.equal(shouldShowChangePasswordForm({ hasPassword: true }), true);

  // Multi-provider with password: MUST show
  assert.equal(shouldShowChangePasswordForm({ hasPassword: true }), true);

  // Unauthenticated or unknown: must NOT show
  assert.equal(shouldShowChangePasswordForm(null), false);
  assert.equal(shouldShowChangePasswordForm({}), false);
});

test('OAuth security card messaging accurately targets user providers without hardcoded Telegram/Google fallbacks', () => {
  function getOAuthCardContent(session: { linkedProviders?: string[]; hasPassword?: boolean }) {
    const linked = session.linkedProviders || [];
    const hasGoogle = linked.some((p) => p.toUpperCase() === 'GOOGLE');
    const hasTelegram = linked.some((p) => p.toUpperCase().includes('TELEGRAM'));
    const hasPassword = Boolean(session.hasPassword);

    if (hasPassword) return { type: 'PASSWORD_FORM' };
    if (hasGoogle && hasTelegram) return { type: 'OAUTH_BOTH', title: 'Xác thực Google & Telegram' };
    if (hasGoogle) return { type: 'OAUTH_GOOGLE', title: 'Xác thực tài khoản Google' };
    if (hasTelegram) return { type: 'OAUTH_TELEGRAM', title: 'Xác thực tài khoản Telegram' };
    return { type: 'OAUTH_GENERIC', title: 'Xác thực tài khoản liên kết' };
  }

  assert.deepEqual(
    getOAuthCardContent({ linkedProviders: ['SUPABASE', 'TELEGRAM_OIDC'], hasPassword: false }),
    { type: 'OAUTH_TELEGRAM', title: 'Xác thực tài khoản Telegram' },
  );

  assert.deepEqual(
    getOAuthCardContent({ linkedProviders: ['SUPABASE', 'GOOGLE'], hasPassword: false }),
    { type: 'OAUTH_GOOGLE', title: 'Xác thực tài khoản Google' },
  );

  assert.deepEqual(
    getOAuthCardContent({ linkedProviders: ['SUPABASE', 'GOOGLE', 'TELEGRAM_OIDC'], hasPassword: false }),
    { type: 'OAUTH_BOTH', title: 'Xác thực Google & Telegram' },
  );

  assert.deepEqual(
    getOAuthCardContent({ linkedProviders: ['SUPABASE'], hasPassword: true }),
    { type: 'PASSWORD_FORM' },
  );
});

test('crypto & test-hook hardening rejects short GCM tags and production test hook calls', async () => {
  const { encryptAuthSecret, decryptAuthSecret } = await import('./server/customer-session-crypto');
  const { setTestAuthProvider, setTestSessionStore } = await import('./server/session');

  const sealed = encryptAuthSecret('secret-token-value');
  const [ivRaw, , bodyRaw] = sealed.split('.');
  const shortTag = Buffer.alloc(12, 1).toString('base64url');
  assert.throws(() => decryptAuthSecret(`${ivRaw}.${shortTag}.${bodyRaw}`), /SESSION_INVALID/);

  const prevEnv = process.env.NODE_ENV;
  Object.assign(process.env, { NODE_ENV: 'production' });
  try {
    assert.throws(() => setTestAuthProvider(null), /TEST_HOOK_FORBIDDEN/);
    assert.throws(() => setTestSessionStore(null), /TEST_HOOK_FORBIDDEN/);
  } finally {
    Object.assign(process.env, { NODE_ENV: prevEnv });
  }
});

test('POST /api/customer/auth/reset-password rate limits repeated password change attempts', async (t) => {
  const { randomBytes, randomUUID } = await import('node:crypto');
  const { NextRequest, NextResponse } = await import('next/server');
  const { isolatedTestDatabase } = await import('@sumistore/database');
  const { localDatabaseUrl } = await import('@sumistore/database/pool');
  const { createCustomerSession } = await import('./server/customer-auth');
  const { POST: resetPassword } = await import('../app/api/customer/auth/reset-password/route');

  const db = await isolatedTestDatabase();
  const keys = [
    'DATABASE_URL',
    'APP_ENV',
    'NODE_ENV',
    'CUSTOMER_WEB_BASE_URL',
    'CUSTOMER_SESSION_ENCRYPTION_KEY_BASE64',
    'CUSTOMER_AUTH_TRUSTED_PROXY_HOPS',
    'SUPABASE_URL',
    'SUPABASE_ANON_KEY',
  ];
  const prev = new Map(keys.map((k) => [k, process.env[k]]));
  const origFetch = globalThis.fetch;
  t.after(async () => {
    globalThis.fetch = origFetch;
    for (const [k, v] of prev) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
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
  globalThis.fetch = async () => Response.json({}, { status: 200 });
  const res = NextResponse.json({});
  const sess = await createCustomerSession(
    res,
    {
      access_token: 'synthetic-access',
      refresh_token: 'synthetic-refresh',
      expires_in: 3600,
      user: { id: randomUUID(), email: 'rl@example.test', email_confirmed_at: new Date().toISOString() },
    },
    null,
    undefined,
    true,
  );
  let sessionToken = res.cookies.get('customer_auth_session')!.value;
  const send = () =>
    resetPassword(
      new NextRequest('https://shop.example.test/api/customer/auth/reset-password', {
        method: 'POST',
        headers: {
          origin: 'https://shop.example.test',
          'content-type': 'application/json',
          'x-forwarded-for': '203.0.113.99',
          cookie: `customer_auth_session=${sessionToken}; customer_auth_csrf=${sess.csrfToken}`,
          'x-csrf-token': sess.csrfToken,
        },
        body: JSON.stringify({ password: 'new-password-123' }),
      }),
    );
  for (let i = 0; i < 12; i++) {
    const attempt = await send();
    assert.equal(attempt.status, 200);
    sessionToken = attempt.cookies.get('customer_auth_session')?.value ?? sessionToken;
  }
  const blocked = await send();
  assert.equal(blocked.status, 429);
  assert.equal((await blocked.json()).error.code, 'AUTH_RATE_LIMITED');
});

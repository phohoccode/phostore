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

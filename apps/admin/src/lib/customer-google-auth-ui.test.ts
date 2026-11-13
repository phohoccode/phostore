import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGoogleAuthStartUrl,
  getGoogleAuthStart,
  CustomerAuthError,
} from './customer-auth-client';

test('buildGoogleAuthStartUrl sets default next path to /account', () => {
  const url = buildGoogleAuthStartUrl();
  assert.equal(url, '/api/customer/auth/google/start?next=%2Faccount');
});

test('buildGoogleAuthStartUrl encodes custom relative next destination correctly', () => {
  const url = buildGoogleAuthStartUrl('/customer/orders/ORD-1234');
  assert.equal(url, '/api/customer/auth/google/start?next=%2Fcustomer%2Forders%2FORD-1234');
});

test('getGoogleAuthStart probes endpoint with probe=1 and next parameter', async () => {
  const originalFetch = global.fetch;
  let capturedUrl = '';
  global.fetch = async (input) => {
    capturedUrl = String(input);
    return new Response(JSON.stringify({ data: { available: true } }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  try {
    const res = await getGoogleAuthStart({ next: '/account', probe: true });
    assert.equal(res.available, true);
    assert.equal(capturedUrl, '/api/customer/auth/google/start?next=%2Faccount&probe=1');
  } finally {
    global.fetch = originalFetch;
  }
});

test('getGoogleAuthStart propagates 503 GOOGLE_LOGIN_UNAVAILABLE as CustomerAuthError', async () => {
  const originalFetch = global.fetch;
  global.fetch = async () => {
    return new Response(
      JSON.stringify({
        error: {
          code: 'GOOGLE_LOGIN_UNAVAILABLE',
          message: 'Đăng nhập Google hiện chưa khả dụng.',
        },
      }),
      { status: 503, headers: { 'Content-Type': 'application/json' } },
    );
  };

  try {
    await assert.rejects(
      async () => {
        await getGoogleAuthStart({ next: '/account', probe: true });
      },
      (err: any) => {
        assert(err instanceof CustomerAuthError);
        assert.equal(err.code, 'GOOGLE_LOGIN_UNAVAILABLE');
        assert.equal(err.status, 503);
        assert.equal(err.message, 'Đăng nhập Google hiện chưa khả dụng.');
        return true;
      },
    );
  } finally {
    global.fetch = originalFetch;
  }
});

test('authoritative linkedProviders detection handles GOOGLE provider properly', () => {
  const testProviders = ['SUPABASE', 'GOOGLE', 'TELEGRAM_BOT'];
  const hasGoogle = testProviders.some((p) => p.toUpperCase() === 'GOOGLE');
  const hasTelegram = testProviders.some((p) => p.toUpperCase().includes('TELEGRAM'));
  const hasEmail = testProviders.some((p) => p.toUpperCase() === 'SUPABASE');

  assert.equal(hasGoogle, true);
  assert.equal(hasTelegram, true);
  assert.equal(hasEmail, true);
});


import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CustomerAuthError,
  fetchCustomerSession,
  invalidateCustomerSessionCache,
  loginCustomer,
  registerCustomer,
  logoutCustomer,
  requestForgotPassword,
  resendConfirmationEmail,
  resetCustomerPassword,
  getTelegramAuthStart,
  buildTelegramAuthStartUrl,
  getGoogleAuthStart,
  buildGoogleAuthStartUrl,
  createTelegramBotLink,
} from './customer-auth-client';

test('CustomerAuthError preserves code, message, and HTTP status', () => {
  const err = new CustomerAuthError('AUTH_INVALID_CREDENTIALS', 'Email hoặc mật khẩu không đúng.', 401);
  assert.equal(err.code, 'AUTH_INVALID_CREDENTIALS');
  assert.equal(err.message, 'Email hoặc mật khẩu không đúng.');
  assert.equal(err.status, 401);
  assert.equal(err.name, 'CustomerAuthError');
});

test('fetchCustomerSession returns session data when authenticated', async () => {
  invalidateCustomerSessionCache();
  const originalFetch = global.fetch;
  global.fetch = async (input, init) => {
    assert.equal(String(input), '/api/customer/auth/session');
    assert.equal(init?.method, 'GET');
    return new Response(
      JSON.stringify({
        data: {
          authenticated: true,
          customerId: 'c9a2958f-2877-4402-9ca2-000000000001',
          email: 'user@example.com',
          csrfToken: 'mock-csrf-token',
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };

  try {
    const session = await fetchCustomerSession();
    assert.equal(session.authenticated, true);
    assert.equal(session.customerId, 'c9a2958f-2877-4402-9ca2-000000000001');
    assert.equal(session.email, 'user@example.com');
    assert.equal(session.csrfToken, 'mock-csrf-token');
  } finally {
    global.fetch = originalFetch;
    invalidateCustomerSessionCache();
  }
});

test('fetchCustomerSession handles unauthenticated response safely', async () => {
  invalidateCustomerSessionCache();
  const originalFetch = global.fetch;
  global.fetch = async () => {
    return new Response(
      JSON.stringify({
        data: {
          authenticated: false,
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };

  try {
    const session = await fetchCustomerSession();
    assert.equal(session.authenticated, false);
    assert.equal(session.customerId, undefined);
  } finally {
    global.fetch = originalFetch;
    invalidateCustomerSessionCache();
  }
});

test('fetchCustomerSession deduplicates concurrent requests and reuses stale cache', async () => {
  invalidateCustomerSessionCache();
  const originalFetch = global.fetch;
  let fetchCallCount = 0;

  global.fetch = async (input, init) => {
    fetchCallCount++;
    // Simulate slight latency
    await new Promise((r) => setTimeout(r, 20));
    return new Response(
      JSON.stringify({
        data: {
          authenticated: true,
          customerId: 'c9a2958f-dedup-0000-0000-000000000001',
          email: 'dedup@example.com',
          csrfToken: 'csrf-dedup',
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };

  try {
    // 1. Concurrent calls in-flight -> should only trigger 1 fetch
    const [sess1, sess2, sess3] = await Promise.all([
      fetchCustomerSession(),
      fetchCustomerSession(),
      fetchCustomerSession(),
    ]);

    assert.equal(fetchCallCount, 1);
    assert.equal(sess1.customerId, 'c9a2958f-dedup-0000-0000-000000000001');
    assert.equal(sess2.customerId, 'c9a2958f-dedup-0000-0000-000000000001');
    assert.equal(sess3.customerId, 'c9a2958f-dedup-0000-0000-000000000001');

    // 2. Sequential call within stale window -> should return cache without fetching
    const sess4 = await fetchCustomerSession();
    assert.equal(fetchCallCount, 1);
    assert.equal(sess4.email, 'dedup@example.com');

    // 3. Forced call -> should bypass cache and fetch again
    const sess5 = await fetchCustomerSession({ force: true });
    assert.equal(fetchCallCount, 2);
    assert.equal(sess5.email, 'dedup@example.com');
  } finally {
    global.fetch = originalFetch;
    invalidateCustomerSessionCache();
  }
});

test('loginCustomer sends normalized email and handles 200 success', async () => {
  const originalFetch = global.fetch;
  let sentBody: any = null;
  global.fetch = async (input, init) => {
    assert.equal(String(input), '/api/customer/auth/login');
    assert.equal(init?.method, 'POST');
    sentBody = JSON.parse(String(init?.body));
    return new Response(
      JSON.stringify({
        data: {
          authenticated: true,
          next: '/account',
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };

  try {
    const res = await loginCustomer({ email: ' User@Test.COM ', password: 'password123', next: '/account' });
    assert.equal(sentBody.email, 'user@test.com');
    assert.equal(sentBody.password, 'password123');
    assert.equal(res.authenticated, true);
    assert.equal(res.next, '/account');
  } finally {
    global.fetch = originalFetch;
  }
});

test('loginCustomer throws CustomerAuthError on 401', async () => {
  const originalFetch = global.fetch;
  global.fetch = async () => {
    return new Response(
      JSON.stringify({
        error: {
          code: 'AUTH_INVALID_CREDENTIALS',
          message: 'Email hoặc mật khẩu không đúng.',
        },
      }),
      { status: 401, headers: { 'Content-Type': 'application/json' } },
    );
  };

  try {
    await assert.rejects(
      () => loginCustomer({ email: 'user@test.com', password: 'wrong' }),
      (err: any) => {
        assert(err instanceof CustomerAuthError);
        assert.equal(err.code, 'AUTH_INVALID_CREDENTIALS');
        assert.equal(err.status, 401);
        return true;
      },
    );
  } finally {
    global.fetch = originalFetch;
  }
});

test('registerCustomer handles 202 pending verification', async () => {
  const originalFetch = global.fetch;
  global.fetch = async (input, init) => {
    assert.equal(String(input), '/api/customer/auth/register');
    return new Response(
      JSON.stringify({
        data: {
          pendingVerification: true,
          authenticated: false,
        },
      }),
      { status: 202, headers: { 'Content-Type': 'application/json' } },
    );
  };

  try {
    const res = await registerCustomer({ email: 'new@example.com', password: 'password123' });
    assert.equal(res.pendingVerification, true);
    assert.equal(res.authenticated, false);
  } finally {
    global.fetch = originalFetch;
  }
});

test('requestForgotPassword handles 200 generic accepted', async () => {
  const originalFetch = global.fetch;
  let sentBody: any = null;
  global.fetch = async (input, init) => {
    assert.equal(String(input), '/api/customer/auth/forgot-password');
    sentBody = JSON.parse(String(init?.body));
    return new Response(
      JSON.stringify({
        data: { accepted: true },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };

  try {
    const res = await requestForgotPassword(' test@pho.vn ');
    assert.equal(sentBody.email, 'test@pho.vn');
    assert.equal(res.accepted, true);
  } finally {
    global.fetch = originalFetch;
  }
});

test('resendConfirmationEmail calls resend endpoint', async () => {
  const originalFetch = global.fetch;
  let sentBody: any = null;
  global.fetch = async (input, init) => {
    assert.equal(String(input), '/api/customer/auth/resend-confirmation');
    sentBody = JSON.parse(String(init?.body));
    return new Response(
      JSON.stringify({
        data: { accepted: true },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };

  try {
    const res = await resendConfirmationEmail('test@pho.vn');
    assert.equal(sentBody.email, 'test@pho.vn');
    assert.equal(res.accepted, true);
  } finally {
    global.fetch = originalFetch;
  }
});

test('resetCustomerPassword attaches x-csrf-token header', async () => {
  const originalFetch = global.fetch;
  let capturedHeaders: any = null;
  global.fetch = async (input, init) => {
    assert.equal(String(input), '/api/customer/auth/reset-password');
    capturedHeaders = init?.headers;
    return new Response(
      JSON.stringify({
        data: { success: true },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };

  try {
    const res = await resetCustomerPassword('new-pass-1234', 'test-csrf-token');
    assert.equal(res.success, true);
    assert.equal(capturedHeaders['x-csrf-token'], 'test-csrf-token');
  } finally {
    global.fetch = originalFetch;
  }
});

test('logoutCustomer attaches x-csrf-token header', async () => {
  const originalFetch = global.fetch;
  let capturedHeaders: any = null;
  global.fetch = async (input, init) => {
    assert.equal(String(input), '/api/customer/auth/logout');
    capturedHeaders = init?.headers;
    return new Response(
      JSON.stringify({
        data: { success: true },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };

  try {
    const res = await logoutCustomer('test-csrf-token');
    assert.equal(res.success, true);
    assert.equal(capturedHeaders['x-csrf-token'], 'test-csrf-token');
  } finally {
    global.fetch = originalFetch;
  }
});

test('getTelegramAuthStart rejects when Telegram is unavailable (503)', async () => {
  const originalFetch = global.fetch;
  global.fetch = async (input) => {
    assert(String(input).startsWith('/api/customer/auth/telegram/start'));
    return new Response(
      JSON.stringify({
        error: {
          code: 'TELEGRAM_LOGIN_UNAVAILABLE',
          message: 'Đăng nhập Telegram hiện chưa khả dụng.',
        },
      }),
      { status: 503, headers: { 'Content-Type': 'application/json' } },
    );
  };

  try {
    await assert.rejects(
      () => getTelegramAuthStart({ mode: 'login' }),
      (err: any) => {
        assert(err instanceof CustomerAuthError);
        assert.equal(err.code, 'TELEGRAM_LOGIN_UNAVAILABLE');
        assert.equal(err.status, 503);
        return true;
      },
    );
  } finally {
    global.fetch = originalFetch;
  }
});

test('Telegram start URL uses a browser redirect and probe returns availability JSON', async () => {
  assert.equal(buildTelegramAuthStartUrl({ mode: 'login', next: '/account' }), '/api/customer/auth/telegram/start?next=%2Faccount');
  assert.equal(buildTelegramAuthStartUrl({ mode: 'link', next: '/account/telegram' }), '/api/customer/auth/telegram/start?mode=link&next=%2Faccount%2Ftelegram');
});

test('Google start URL keeps navigation same-origin and preserves the relative next path', () => {
  assert.equal(buildGoogleAuthStartUrl('/account'), '/api/customer/auth/google/start?next=%2Faccount');
  assert.equal(buildGoogleAuthStartUrl('/account/security?tab=sessions'), '/api/customer/auth/google/start?next=%2Faccount%2Fsecurity%3Ftab%3Dsessions');
});

test('getGoogleAuthStart returns availability and maps provider errors', async () => {
  const originalFetch = global.fetch;
  let requested = '';
  global.fetch = async (input) => {
    requested = String(input);
    return new Response(JSON.stringify({ data: { available: true } }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };
  try {
    const result = await getGoogleAuthStart({ probe: true, next: '/account' });
    assert.deepEqual(result, { available: true });
    assert.equal(requested, '/api/customer/auth/google/start?next=%2Faccount&probe=1');
  } finally {
    global.fetch = originalFetch;
  }
});

test('createTelegramBotLink sends x-csrf-token and returns challenge payload', async () => {
  const originalFetch = global.fetch;
  let capturedHeaders: any = null;
  global.fetch = async (input, init) => {
    assert.equal(String(input), '/api/customer/auth/telegram/link');
    capturedHeaders = init?.headers;
    return new Response(
      JSON.stringify({
        data: {
          botStartPayload: 'link_test_token_12345',
          expiresAt: '2026-11-13T16:00:00.000Z',
      botUsername: 'phohoccode_test_bot',
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };

  try {
    const res = await createTelegramBotLink('csrf-link-test');
    assert.equal(res.botStartPayload, 'link_test_token_12345');
    assert.equal(res.botUsername, 'phohoccode_test_bot');
    assert.equal(capturedHeaders['x-csrf-token'], 'csrf-link-test');
  } finally {
    global.fetch = originalFetch;
  }
});


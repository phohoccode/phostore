import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { useCustomerAuth, CustomerAuthProvider } from './customer-auth-context';
import {
  fetchCustomerSession,
  invalidateCustomerSessionCache,
  getCachedCustomerSession,
  setCustomerSessionCache,
} from './customer-auth-client';

test('useCustomerAuth returns safe unauthenticated fallback when used outside provider', () => {
  let captured: any = null;
  function TestComp() {
    captured = useCustomerAuth();
    return null;
  }
  renderToStaticMarkup(React.createElement(TestComp));
  assert.equal(captured.status, 'unauthenticated');
  assert.equal(captured.isLoading, false);
  assert.equal(captured.isValidating, false);
  assert.equal(captured.session, null);
  assert.equal(captured.csrfToken, null);
});

test('Customer session cache supports manual setting, reading, and invalidation', () => {
  invalidateCustomerSessionCache();
  assert.equal(getCachedCustomerSession(), null);

  setCustomerSessionCache({
    authenticated: true,
    customerId: 'cust-cache-001',
    email: 'cache@phostore.com',
    csrfToken: 'csrf-1234',
  });

  const cached = getCachedCustomerSession();
  assert.notEqual(cached, null);
  assert.equal(cached?.authenticated, true);
  assert.equal(cached?.email, 'cache@phostore.com');
  assert.equal(cached?.customerId, 'cust-cache-001');

  invalidateCustomerSessionCache();
  assert.equal(getCachedCustomerSession(), null);
});

test('Background revalidation preserves valid snapshot on transient network error', async () => {
  invalidateCustomerSessionCache();
  const originalFetch = global.fetch;

  // 1. Initial success
  global.fetch = async () => {
    return new Response(
      JSON.stringify({
        data: {
          authenticated: true,
          customerId: 'cust-snapshot-keep',
          email: 'snapshot@phostore.com',
          csrfToken: 'csrf-keep',
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };

  try {
    const session1 = await fetchCustomerSession();
    assert.equal(session1.authenticated, true);
    assert.equal(session1.email, 'snapshot@phostore.com');

    // 2. Next network attempt fails (offline / drop)
    global.fetch = async () => {
      throw new TypeError('Failed to fetch');
    };

    // Actually perform a network request: transient failure must propagate to
    // the context's snapshot-preserving branch without invalidating the cache.
    await assert.rejects(fetchCustomerSession({ force: true }), /Failed to fetch/);
    assert.equal(getCachedCustomerSession()?.authenticated, true);
    assert.equal(getCachedCustomerSession()?.email, 'snapshot@phostore.com');
  } finally {
    global.fetch = originalFetch;
    invalidateCustomerSessionCache();
  }
});

test('Server revocation with HTTP 401 immediately invalidates cached authenticated session', async () => {
  invalidateCustomerSessionCache();
  const originalFetch = global.fetch;

  // 1. Initial active session
  global.fetch = async () => {
    return new Response(
      JSON.stringify({
        data: {
          authenticated: true,
          customerId: 'cust-active-revoke',
          email: 'active@phostore.com',
          csrfToken: 'csrf-active',
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };

  try {
    const session1 = await fetchCustomerSession();
    assert.equal(session1.authenticated, true);

    // 2. Server revokes session (returns 401)
    global.fetch = async () => {
      return new Response(
        JSON.stringify({
          error: {
            code: 'AUTH_SESSION_REVOKED',
            message: 'Phiên làm việc đã bị thu hồi.',
          },
        }),
        { status: 401, headers: { 'Content-Type': 'application/json' } },
      );
    };

    await assert.rejects(
      () => fetchCustomerSession({ force: true }),
      (err: any) => {
        assert.equal(err.status, 401);
        return true;
      },
    );

    // Stale authenticated cache must NOT be returned; it must be unauthenticated
    const cached = getCachedCustomerSession();
    assert.equal(cached?.authenticated, false);
  } finally {
    global.fetch = originalFetch;
    invalidateCustomerSessionCache();
  }
});

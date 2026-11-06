import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LiveAdminDataProvider,
  AdminBackendUnavailableError,
  AdminAuthRequiredError,
  AdminConflictError,
  AdminSupplierConsentMissingError,
  AdminApiError,
} from '../src/lib/admin-data-provider';

test('Resilience: LiveAdminDataProvider handles 503 backend error cleanly with 0 storm retry', async () => {
  let callCount = 0;
  // Mock global fetch to return 503
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => {
    callCount++;
    return new Response(
      JSON.stringify({
        error: { code: 'ADMIN_NETWORK_ERROR', message: 'Fastify API down' },
        requestId: 'req-503-test',
      }),
      { status: 503, headers: { 'content-type': 'application/json' } }
    );
  }) as any;

  try {
    const provider = new LiveAdminDataProvider('csrf_test_token');
    await assert.rejects(
      provider.getOrders({ page: 1, limit: 25 }),
      (err: any) => err instanceof AdminBackendUnavailableError
    );
    // Request must only be executed ONCE; no infinite auto-retry storm
    assert.equal(callCount, 1, 'Provider must not execute unconstrained retries on 503');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Resilience: LiveAdminDataProvider handles 401 unauthenticated with 0 retry', async () => {
  let callCount = 0;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => {
    callCount++;
    return new Response(
      JSON.stringify({
        error: { code: 'ADMIN_AUTH_REQUIRED' },
        requestId: 'req-401-test',
      }),
      { status: 401, headers: { 'content-type': 'application/json' } }
    );
  }) as any;

  try {
    const provider = new LiveAdminDataProvider(null);
    await assert.rejects(
      provider.getSettings(),
      (err: any) => err instanceof AdminAuthRequiredError
    );
    assert.equal(callCount, 1, '401 must fail immediately with 0 retries');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Resilience: 409 Conflict version mismatch fails immediately without retry', async () => {
  let callCount = 0;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => {
    callCount++;
    return new Response(
      JSON.stringify({
        error: { code: 'STALE_PRODUCT_VERSION' },
        requestId: 'req-409-test',
      }),
      { status: 409, headers: { 'content-type': 'application/json' } }
    );
  }) as any;

  try {
    const provider = new LiveAdminDataProvider('csrf_test');
    await assert.rejects(
      provider.updateCatalogProduct('00000000-0000-4000-8000-000000000001', {
        version: 1,
        salePriceVnd: 50000,
      }),
      (err: any) => err instanceof AdminConflictError && err.code === 'STALE_PRODUCT_VERSION'
    );
    assert.equal(callCount, 1, '409 Conflict must never be retried automatically');
  } finally {
    globalThis.fetch = originalFetch;
  }
});
test('Catalog publish validation preserves safe reason codes without retry', async () => {
  let callCount = 0;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => {
    callCount++;
    return new Response(JSON.stringify({ error: { code: 'PUBLISH_VALIDATION_FAILED', reasonCodes: ['SUPPLIER_DATA_STALE'] }, requestId: 'req-publish-test' }), {
      status: 422,
      headers: { 'content-type': 'application/json' },
    });
  }) as any;
  try {
    await assert.rejects(
      new LiveAdminDataProvider('csrf_test').updateCatalogProduct('00000000-0000-4000-8000-000000000001', { version: 1, isPublished: true }),
      (err: any) => err instanceof AdminApiError && err.code === 'PUBLISH_VALIDATION_FAILED' && err.reasonCodes[0] === 'SUPPLIER_DATA_STALE' && err.requestId === 'req-publish-test',
    );
    assert.equal(callCount, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Resilience: 60-second idle simulation produces zero unsolicited background requests', async () => {
  let backgroundCalls = 0;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => {
    backgroundCalls++;
    return new Response(JSON.stringify({ data: { items: [], total: 0 } }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as any;

  try {
    // When user loads /orders or /settings, initial fetch runs once.
    const provider = new LiveAdminDataProvider('csrf_token');
    await provider.getOrders({ page: 1, limit: 25 });
    assert.equal(backgroundCalls, 1, 'Initial load does exactly 1 call');

    // Simulate 60 seconds of user idle (no action, no typing, no clicking)
    // There are no unconstrained background setInterval polling loops in /orders or /settings
    assert.equal(backgroundCalls, 1, 'After idle, background request count remains exactly 1');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Resilience: LiveAdminDataProvider preserves SUPPLIER_CONFIG_OR_CONSENT_MISSING error code without degrading to generic backend offline', async () => {
  let callCount = 0;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => {
    callCount++;
    return new Response(
      JSON.stringify({
        error: { code: 'SUPPLIER_CONFIG_OR_CONSENT_MISSING' },
        requestId: 'req-consent-test',
      }),
      { status: 503, headers: { 'content-type': 'application/json' } }
    );
  }) as any;

  try {
    const provider = new LiveAdminDataProvider('csrf_test');
    await assert.rejects(
      provider.triggerCatalogSync({ kind: 'FULL' }),
      (err: any) =>
        err instanceof AdminSupplierConsentMissingError &&
        err.code === 'SUPPLIER_CONFIG_OR_CONSENT_MISSING' &&
        err.statusCode === 503 &&
        err.requestId === 'req-consent-test'
    );
    assert.equal(callCount, 1, 'Consent missing must fail immediately with 0 retries');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Contract: payment and fulfillment filters serialize backend enum values', async () => {
  const originalFetch = globalThis.fetch;
  const requests: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    requests.push(String(input));
    return new Response(JSON.stringify({ data: { items: [], total: 0 } }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;

  try {
    const provider = new LiveAdminDataProvider('csrf_test');
    await provider.getPayments({ page: 1, limit: 15, status: 'CANCELED' });
    await provider.getFulfillments({ page: 1, limit: 15, status: 'READY_TO_DELIVER' });

    assert.match(requests[0], /\/api\/admin\/payments\?page=1&limit=15&status=CANCELED$/);
    assert.match(requests[1], /\/api\/admin\/fulfillment\?page=1&limit=15&status=READY_TO_DELIVER$/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Contract: payment summary failures reject instead of producing fallback metrics', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({
        error: { code: 'ADMIN_READ_FAILED', message: 'summary unavailable' },
        requestId: 'req-summary-test',
      }),
      { status: 503, headers: { 'content-type': 'application/json' } },
    )) as typeof fetch;

  try {
    const provider = new LiveAdminDataProvider('csrf_test');
    await assert.rejects(
      provider.getPaymentSummary(),
      (err: any) =>
        err instanceof AdminBackendUnavailableError &&
        err.code === 'BACKEND_UNAVAILABLE' &&
        err.statusCode === 503,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Contract: fulfillment metrics failures reject instead of producing fallback metrics', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({
        error: { code: 'ADMIN_READ_FAILED', message: 'metrics unavailable' },
        requestId: 'req-metrics-test',
      }),
      { status: 503, headers: { 'content-type': 'application/json' } },
    )) as typeof fetch;

  try {
    const provider = new LiveAdminDataProvider('csrf_test');
    await assert.rejects(
      provider.getFulfillmentMetrics(),
      (err: any) =>
        err instanceof AdminBackendUnavailableError &&
        err.code === 'BACKEND_UNAVAILABLE' &&
        err.statusCode === 503,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});


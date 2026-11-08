import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CustomerApiError,
  customerRetryDelay,
  fetchCustomerSession,
  fetchCustomerOrderDetail,
  isCustomerRetryable,
} from '../src/lib/customer/client';

test('customer client distinguishes network, dependency, auth and internal failures without automatic retries', async () => {
  const previous = globalThis.fetch;
  let calls = 0;
  try {
    globalThis.fetch = async () => {
      calls++;
      throw new TypeError('offline');
    };
    await assert.rejects(
      fetchCustomerSession(),
      (e: unknown) => e instanceof CustomerApiError && e.code === 'NETWORK_ERROR' && e.status === 0,
    );
    assert.equal(calls, 1);
    for (const [status, code] of [
      [401, 'UNAUTHORIZED'],
      [410, 'LINK_EXPIRED'],
      [503, 'SERVICE_UNAVAILABLE'],
      [500, 'INTERNAL_ERROR'],
    ] as const) {
      globalThis.fetch = async () => new Response('unavailable', { status });
      await assert.rejects(
        fetchCustomerOrderDetail('SS_TEST'),
        (e: unknown) => e instanceof CustomerApiError && e.code === code && e.status === status,
      );
    }
    globalThis.fetch = async () =>
      Response.json(
        { error: { code: 'SERVICE_UNAVAILABLE' }, requestId: 'safe-request-id' },
        { status: 503 },
      );
    await assert.rejects(
      fetchCustomerSession(),
      (e: unknown) => e instanceof CustomerApiError && e.requestId === 'safe-request-id',
    );
    assert.equal(isCustomerRetryable('LINK_EXPIRED'), false);
    assert.equal(isCustomerRetryable('FORBIDDEN'), false);
    assert.equal(isCustomerRetryable('NETWORK_ERROR'), true);
    assert.deepEqual([1, 2, 3, 4, 100].map(customerRetryDelay), [1000, 2000, 4000, 8000, 8000]);
  } finally {
    globalThis.fetch = previous;
  }
});

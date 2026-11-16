import test from 'node:test';
import assert from 'node:assert/strict';
import { isCanbosoWalletResponse, type CanbosoWalletSnapshot } from '@sumistore/contracts';
import { LiveAdminDataProvider } from './admin-data-provider';
import { AdminApiError, AdminAuthRequiredError } from './admin-errors';
import { errorFromResponse } from './admin-feedback';

const snapshot: CanbosoWalletSnapshot = {
  supplier_id: 'canboso',
  fetched_at: '2026-11-16T00:00:00.000Z',
  last_attempt_at: '2026-11-16T00:00:00.000Z',
  is_stale: false,
  error_code: null,
  configured: true,
  refresh_available_at: '2026-11-16T00:01:00.000Z',
  data: {
    supplierId: 'canboso',
    money: { amount: '9007199254740993.123456789123456789', currency: 'USD' },
    balanceVnd: '0',
    usdtBalance: '0.000000000000000001',
    updatedAt: null,
  },
};

test('provider GET and POST preserve snapshot metadata, exact decimals and zero through BFF envelope', async () => {
  const original = globalThis.fetch;
  const calls: { url: string; method: string; csrf: string | null }[] = [];
  globalThis.fetch = async (input, init) => {
    calls.push({ url: String(input), method: init?.method ?? 'GET', csrf: new Headers(init?.headers).get('x-csrf-token') });
    return Response.json({ data: { snapshot }, requestId: 'test-only' });
  };
  try {
    const provider = new LiveAdminDataProvider('synthetic-csrf');
    assert.deepEqual(await provider.getCanbosoBalance(), { snapshot });
    assert.deepEqual(await provider.refreshCanboso('balance'), { snapshot });
    assert.deepEqual(calls, [
      { url: '/api/admin/suppliers/canboso/balance', method: 'GET', csrf: null },
      { url: '/api/admin/suppliers/canboso/refresh', method: 'POST', csrf: 'synthetic-csrf' },
    ]);
  } finally {
    globalThis.fetch = original;
  }
});

test('wallet contract rejects stripped envelopes, missing freshness and numeric CanBoSo amounts', () => {
  assert.equal(isCanbosoWalletResponse(snapshot.data), false);
  assert.equal(isCanbosoWalletResponse({ snapshot: { ...snapshot, is_stale: undefined } }), false);
  assert.equal(isCanbosoWalletResponse({ snapshot: { ...snapshot, data: { ...snapshot.data, money: { amount: 0, currency: 'VND' } } } }), false);
  assert.equal(isCanbosoWalletResponse({ snapshot: { ...snapshot, data: null } }), false);
  assert.equal(isCanbosoWalletResponse({ snapshot: { ...snapshot, fetched_at: null, data: null, is_stale: true, error_code: 'CANBOSO_SNAPSHOT_NOT_AVAILABLE' } }), true);
  assert.equal(isCanbosoWalletResponse({ snapshot: { ...snapshot, data: { ...snapshot.data, money: { amount: '0', currency: 'CUSTOM UNIT' } } } }), true);
});

test('malformed GET and refresh fail closed before the page can infer a green status', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ data: snapshot.data });
  try {
    const provider = new LiveAdminDataProvider('synthetic-csrf');
    await assert.rejects(provider.getCanbosoBalance(), { code: 'MALFORMED_RESPONSE' });
    await assert.rejects(provider.refreshCanboso('balance'), { code: 'MALFORMED_RESPONSE' });
  } finally {
    globalThis.fetch = original;
  }
});

test('supplier auth stays distinct from Admin session auth and retry metadata reaches browser errors', async () => {
  for (const code of ['CANBOSO_AUTH_FAILED', 'CANBOSO_FORBIDDEN']) {
    const error = errorFromResponse({ error: { code } }, 503, 'supplier-error');
    assert.ok(error instanceof AdminApiError);
    assert.equal(error instanceof AdminAuthRequiredError, false);
    assert.equal(error.statusCode, 503);
    assert.equal(error.code, code);
  }
  assert.ok(errorFromResponse({ error: { code: 'ADMIN_AUTH_REQUIRED' } }, 401) instanceof AdminAuthRequiredError);
  const original = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ error: { code: 'CANBOSO_RATE_LIMITED', retryAfterSeconds: 42 }, requestId: 'rate-id' }, { status: 429 });
  try {
    await assert.rejects(new LiveAdminDataProvider('synthetic-csrf').refreshCanboso('balance'), (error: unknown) => {
      assert.ok(error instanceof AdminApiError);
      assert.equal(error.retryAfterSeconds, 42);
      assert.equal(error.requestId, 'rate-id');
      return true;
    });
  } finally {
    globalThis.fetch = original;
  }
});

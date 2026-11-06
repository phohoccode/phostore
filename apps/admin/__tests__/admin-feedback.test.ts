import test from 'node:test';
import assert from 'node:assert/strict';
import { AdminApiError, LiveAdminDataProvider } from '../src/lib/admin-data-provider';
import { friendlyError, normalizeApiError, errorFromResponse, copyText } from '../src/lib/admin-feedback';
import { NotificationStore } from '../src/lib/notification-store';
test('maps domain error without technical details', () => { const text = friendlyError(new AdminApiError('raw', 422, 'PUBLISH_VALIDATION_FAILED', 'secret', ['PRICE_REQUIRED']), 'productPublish'); assert.match(text, /Chưa thể bật bán/); assert.doesNotMatch(text, /PUBLISH|secret|raw/); });
test('normalizes network outcome as uncertain', () => { const e = normalizeApiError(new TypeError('fetch failed')); assert.equal(e.uncertain, true); assert.match(friendlyError(new TypeError('fetch failed')), /kiểm tra trạng thái/); });
test('maps HTTP categories', () => { assert.match(friendlyError(new AdminApiError('', 429, 'RATE_LIMITED')), /quá nhanh/); assert.match(friendlyError(new AdminApiError('', 403, 'FORBIDDEN')), /không có quyền/); });
test('keeps login credential failure distinct from expired session', () => { assert.match(friendlyError(errorFromResponse({ error: { code: 'INVALID_CREDENTIALS' } }, 401), 'login'), /không chính xác/); assert.match(friendlyError(errorFromResponse({ error: { code: 'ADMIN_AUTH_REQUIRED' } }, 401)), /đăng nhập lại/); });

test('accepts actual response variants, preserves diagnostics and rejects unsafe reasons', () => {
  for (const body of [{ error: 'INVALID_QUERY', requestId: 'qa-request' }, { code: 'INVALID_QUERY', message: 'SQL secret' }, { error: { code: 'INVALID_QUERY', message: 'token=secret' } }]) {
    const e = errorFromResponse(body, 400);
    assert.equal(e.code, 'INVALID_QUERY');
    assert.match(friendlyError(e), /bộ lọc/);
    assert.doesNotMatch(e.message, /INVALID_QUERY|SQL|token|secret/);
  }
  const e = errorFromResponse({ error: { code: 'PUBLISH_VALIDATION_FAILED', details: { reasonCodes: ['PRICE_REQUIRED', 'SQL_SECRET'] } }, requestId: 'qa-request' }, 422);
  assert.deepEqual(e.reasonCodes, ['PRICE_REQUIRED']);
  assert.equal(e.requestId, 'qa-request');
  assert.match(e.message, /giá bán/);
  const upstream = errorFromResponse({ error: { code: 'ADMIN_READ_FAILED' }, requestId: 'qa-upstream' }, 503);
  assert.equal(upstream.sourceCode, 'ADMIN_READ_FAILED');
  assert.equal(upstream.requestId, 'qa-upstream');
});

test('all required categories have safe Vietnamese guidance', () => {
  const cases: Array<[string, number, RegExp]> = [
    ['PUBLISH_VALIDATION_FAILED', 422, /bật bán/], ['INVALID_QUERY', 400, /bộ lọc/],
    ['ADMIN_AUTH_REQUIRED', 401, /đăng nhập lại/], ['FORBIDDEN', 403, /quyền/],
    ['AUTH_PROVIDER_MALFORMED_RESPONSE', 502, /xác minh đăng nhập/],
    ['INVALID_CREDENTIALS', 401, /không chính xác/], ['payment_processing_disabled', 503, /Thanh toán/],
    ['STALE_PRODUCT_VERSION', 409, /tải lại/], ['OTHER_CONFLICT', 409, /đã thay đổi/],
    ['VALIDATION', 422, /các trường/], ['LIMIT', 429, /quá nhanh/], ['SERVER', 500, /sự cố/],
  ];
  for (const [code, status, expected] of cases) {
    const text = friendlyError(errorFromResponse({ error: { code, message: 'secret SQL requestId' } }, status));
    assert.match(text, expected);
    assert.doesNotMatch(text, /secret|SQL|requestId|\b[45]\d\d\b/);
  }
  assert.match(friendlyError(new Error('SECRET_EXCEPTION')), /Thao tác chưa hoàn tất/);
  assert.match(friendlyError(new DOMException('SECRET', 'TimeoutError')), /kiểm tra trạng thái/);
});

test('a business error inside HTTP success and malformed success never resolve a mutation', async () => {
  const previous = globalThis.fetch;
  try {
    for (const body of [JSON.stringify({ error: { code: 'PUBLISH_VALIDATION_FAILED' } }), 'invalid json']) {
      let calls = 0;
      globalThis.fetch = async () => { calls++; return new Response(body, { status: 200 }); };
      await assert.rejects(new LiveAdminDataProvider().updateCatalogProduct('qa', { version: 1, salePriceVnd: 20000 }), AdminApiError);
      assert.equal(calls, 1);
    }
  } finally { globalThis.fetch = previous; }
});

test('notifications dedupe pending, resolve in place, bound list and respect dismissal', () => {
  const store = new NotificationStore();
  let changes = 0;
  const unsubscribe = store.subscribe(() => changes++);
  const id = store.push({ kind: 'info', title: 'Đang xử lý', pending: true, dedupeKey: 'sync' });
  assert.equal(store.push({ kind: 'info', title: 'duplicate', pending: true, dedupeKey: 'sync' }), id);
  assert.equal(changes, 1);
  assert.equal(store.getSnapshot()[0].expiresAt, undefined);
  store.resolve(id, { kind: 'error', title: 'Chưa hoàn tất' });
  assert.equal(store.getSnapshot().length, 1);
  assert.equal(store.getSnapshot()[0].id, id);
  assert.equal(store.getSnapshot()[0].pending, undefined);
  assert.ok(store.getSnapshot()[0].expiresAt! > Date.now());
  store.dismiss(id);
  store.resolve(id, { kind: 'success', title: 'must not reappear' });
  assert.equal(store.getSnapshot().length, 0);
  for (let i = 0; i < 7; i++) store.push({ kind: 'info', title: String(i) });
  assert.equal(store.getSnapshot().length, 4);
  assert.equal(new NotificationStore().getSnapshot().length, 0);
  unsubscribe();
});

test('clipboard completion waits for browser confirmation and fails honestly', async () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  let finish!: () => void;
  let settled = false;
  try {
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { clipboard: { writeText: () => new Promise<void>((resolve) => { finish = resolve; }) } } });
    const pending = copyText('QA').then((ok) => { settled = true; return ok; });
    await Promise.resolve();
    assert.equal(settled, false);
    finish();
    assert.equal(await pending, true);
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { clipboard: { writeText: async () => { throw new Error('denied'); } } } });
    assert.equal(await copyText('QA'), false);
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {} });
    assert.equal(await copyText('QA'), false);
  } finally { if (descriptor) Object.defineProperty(globalThis, 'navigator', descriptor); }
});

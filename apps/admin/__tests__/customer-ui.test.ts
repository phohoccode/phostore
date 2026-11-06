import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatCurrencyVnd,
  formatIctDateTime,
  CUSTOMER_STATUS_META,
  CUSTOMER_ERROR_MESSAGES,
} from '../src/lib/customer/formatters';
import { CustomerApiError, redeemCustomerLink } from '../src/lib/customer/client';

test('Redemption transport failures are not mislabeled as expired links', async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response('Bad Gateway', { status: 502 });
    await assert.rejects(redeemCustomerLink('dummy', 'dummy'), (e: unknown) =>
      e instanceof CustomerApiError && e.code === 'SERVICE_UNAVAILABLE' && e.status === 502);
    globalThis.fetch = async () => Response.json({ error: { code: 'LINK_EXPIRED' } }, { status: 410 });
    await assert.rejects(redeemCustomerLink('dummy', 'dummy'), (e: unknown) =>
      e instanceof CustomerApiError && e.code === 'LINK_EXPIRED' && e.status === 410);
  } finally {
    globalThis.fetch = original;
  }
});

test('formatCurrencyVnd formats amounts in Vietnamese Dong properly', () => {
  const result50k = formatCurrencyVnd(50000);
  assert.ok(result50k.includes('50.000'), `Expected 50.000 in ${result50k}`);
  assert.ok(result50k.includes('₫'), `Expected ₫ in ${result50k}`);

  const result0 = formatCurrencyVnd(0);
  assert.ok(result0.includes('0'), `Expected 0 in ${result0}`);

  assert.equal(formatCurrencyVnd(null), '0 ₫');
  assert.equal(formatCurrencyVnd(undefined), '0 ₫');
  assert.equal(formatCurrencyVnd(NaN), '0 ₫');
});

test('formatIctDateTime formats ISO dates into Asia/Ho_Chi_Minh time', () => {
  // 2026-11-07T00:00:00.000Z in UTC is 07:00:00 in ICT (UTC+7)
  const formatted = formatIctDateTime('2026-11-07T00:00:00.000Z');
  assert.equal(formatted, '07/11/2026 07:00');

  // Check invalid or null inputs
  assert.equal(formatIctDateTime(null), '—');
  assert.equal(formatIctDateTime(undefined), '—');
  assert.equal(formatIctDateTime('invalid-date'), '—');
});

test('CUSTOMER_STATUS_META maps all CustomerOrderWebView statuses to steps and badges', () => {
  const statuses = [
    'PENDING_PAYMENT',
    'PAID',
    'PROCESSING',
    'DELIVERED',
    'EXPIRED',
    'ATTENTION',
  ] as const;

  for (const s of statuses) {
    const meta = CUSTOMER_STATUS_META[s];
    assert.ok(meta, `Missing meta for status: ${s}`);
    assert.ok(meta.label.length > 0, `Empty label for ${s}`);
    assert.ok(meta.badgeClass.length > 0, `Empty badgeClass for ${s}`);
    assert.ok(meta.step >= 1 && meta.step <= 3, `Invalid step for ${s}`);
    assert.ok(meta.stepDescription.length > 0, `Empty stepDescription for ${s}`);
  }

  // Specifically verify DELIVERED is step 3
  assert.equal(CUSTOMER_STATUS_META.DELIVERED.step, 3);
  assert.equal(CUSTOMER_STATUS_META.DELIVERED.label, 'Đã giao');
});

test('CUSTOMER_ERROR_MESSAGES covers all contract error codes without tech stack leaks', () => {
  const contractCodes = [
    'UNAUTHORIZED',
    'FORBIDDEN',
    'NOT_FOUND',
    'LINK_EXPIRED',
    'NOT_DELIVERED',
    'DELIVERY_UNCERTAIN',
    'ZIP_UNAVAILABLE',
    'RATE_LIMITED',
    'SERVICE_UNAVAILABLE',
  ];

  for (const code of contractCodes) {
    const errorInfo = CUSTOMER_ERROR_MESSAGES[code];
    assert.ok(errorInfo, `Missing error info for code: ${code}`);
    assert.ok(errorInfo.title.length > 0);
    assert.ok(errorInfo.description.length > 0);
    assert.ok(errorInfo.actionText.length > 0);

    // Ensure no leaks of sql, exception, internal tables
    const fullText = `${errorInfo.title} ${errorInfo.description}`.toLowerCase();
    assert.ok(!fullText.includes('sql'), `Found leak of sql in ${code}`);
    assert.ok(!fullText.includes('select'), `Found leak of select in ${code}`);
    assert.ok(!fullText.includes('token'), `User copy should not leak token in ${code}`);
  }
});

test('CustomerApiError sets code and status properly', () => {
  const err = new CustomerApiError('LINK_EXPIRED', 410, 'Link has expired');
  assert.equal(err.name, 'CustomerApiError');
  assert.equal(err.code, 'LINK_EXPIRED');
  assert.equal(err.status, 410);
  assert.equal(err.message, 'Link has expired');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateDiscount,
  discountInputSchema,
  normalizeDiscountCode,
  discountMinimumFromEnv,
} from './discounts.js';

test('minimum payment env accepts positive VND integers and falls back only when unset', () => {
  assert.equal(discountMinimumFromEnv('2000'), 2000);
  assert.equal(discountMinimumFromEnv(' 5000 '), 5000);
  assert.equal(discountMinimumFromEnv(undefined), undefined);
  assert.equal(discountMinimumFromEnv(' '), undefined);
  for (const value of ['0', '-1', '1.5', '2e3', 'abc', 'Infinity', '9007199254740992'])
    assert.throws(() => discountMinimumFromEnv(value), /DISCOUNTS_UNAVAILABLE/);
});
const rule = {
  discountType: 'PERCENT' as const,
  discountValue: 10,
  maxDiscountVnd: null,
  minOrderVnd: 0,
};
test('codes normalize ASCII only and reject multiple codes or invalid length', () => {
  assert.equal(normalizeDiscountCode(' save-10_ '), 'SAVE-10_');
  for (const v of ['ab', 'x'.repeat(33), 'SAVE A', 'SAVE,A', 'ſave', 'ßave', 'SAVE\nX'])
    assert.throws(() => normalizeDiscountCode(v), /DISCOUNT_INVALID/);
});
test('percentage floors once, caps; fixed clamps and rejects below provider minimum', () => {
  assert.deepEqual(calculateDiscount(rule, 19999, 1, 100, 1000), {
    subtotalVnd: 19999,
    discountVnd: 1999,
    totalVnd: 18000,
  });
  assert.equal(
    calculateDiscount({ ...rule, maxDiscountVnd: 500 }, 10000, 1, 100, 1000).discountVnd,
    500,
  );
  assert.equal(
    calculateDiscount(
      { ...rule, discountType: 'FIXED_VND', discountValue: 1234 },
      10000,
      1,
      100,
      1000,
    ).totalVnd,
    8766,
  );
  assert.throws(
    () =>
      calculateDiscount(
        { ...rule, discountType: 'FIXED_VND', discountValue: 20000 },
        10000,
        1,
        0,
        0,
      ),
    /DISCOUNT_PAYMENT_MINIMUM/,
  );
  assert.throws(
    () => calculateDiscount({ ...rule, discountValue: 100 }, 10000, 1, 0, 0),
    /DISCOUNT_PAYMENT_MINIMUM/,
  );
  assert.throws(
    () => calculateDiscount({ ...rule, minOrderVnd: 10001 }, 10000, 1, 100, 0),
    /DISCOUNT_MIN_ORDER/,
  );
});
test('safe arithmetic, invalid money and actual margin policy', () => {
  assert.equal(
    calculateDiscount({ ...rule, discountValue: 1 }, Number.MAX_SAFE_INTEGER, 1, 0, 0).discountVnd,
    Number(BigInt(Number.MAX_SAFE_INTEGER) / 100n),
  );
  for (const subtotal of [0, -1, 1.5, Infinity, Number.MAX_SAFE_INTEGER + 1])
    assert.throws(() => calculateDiscount(rule, subtotal, 1, 0, 0));
  for (const value of [0, -1, 101, 1.5])
    assert.throws(() => calculateDiscount({ ...rule, discountValue: value }, 10000, 1, 0, 0));
  assert.throws(() => calculateDiscount(rule, 10000, 1, 8500, 1000), /DISCOUNT_NOT_APPLICABLE/);
});
test('schema rejects stacking, invalid scopes, percent and date ranges', () => {
  const base = {
    code: 'SAVE',
    discountType: 'PERCENT',
    discountValue: 10,
    startsAt: '2026-01-01T00:00:00Z',
  };
  assert.ok(discountInputSchema.safeParse(base).success);
  for (const extra of [
    { codes: ['SAVE', 'OTHER'] },
    { discountValue: 101 },
    { scope: 'PRODUCTS', scopeIds: [] },
    { expiresAt: base.startsAt },
    { discountType: 'FIXED_VND', maxDiscountVnd: 2 },
    { code: 'ſave' },
  ])
    assert.equal(discountInputSchema.safeParse({ ...base, ...extra }).success, false);
});

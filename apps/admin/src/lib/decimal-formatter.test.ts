import test from 'node:test';
import assert from 'node:assert/strict';
import { formatDecimalAmount, formatCurrencyDecimal } from './decimal-formatter';

test('formatDecimalAmount handles exact arbitrary precision without float truncation', () => {
  // Extreme precision (> 53 bits integer + 18 fractional digits)
  const huge = '9007199254740993.123456789123456789';
  assert.equal(formatDecimalAmount(huge), '9.007.199.254.740.993,123456789123456789');

  // Exact zero
  assert.equal(formatDecimalAmount('0'), '0');

  // Minute fractional balance
  const tiny = '0.000000000000000001';
  assert.equal(formatDecimalAmount(tiny), '0,000000000000000001');

  // Common integer balance
  assert.equal(formatDecimalAmount('100000'), '100.000');
  assert.equal(formatDecimalAmount('123456789'), '123.456.789');

  // Negative balance if encountered
  assert.equal(formatDecimalAmount('-50000.25'), '-50.000,25');

  // Custom separators
  assert.equal(
    formatDecimalAmount('1234567.89', { thousandSeparator: ',', decimalSeparator: '.' }),
    '1,234,567.89',
  );
});

test('formatDecimalAmount safely rejects null, undefined and invalid strings', () => {
  assert.equal(formatDecimalAmount(null), null);
  assert.equal(formatDecimalAmount(undefined), null);
  assert.equal(formatDecimalAmount(''), null);
  assert.equal(formatDecimalAmount('abc'), null);
  assert.equal(formatDecimalAmount('12.34.56'), null);
  assert.equal(formatDecimalAmount('NaN'), null);
});

test('formatCurrencyDecimal handles various currency symbols and arbitrary units', () => {
  assert.equal(formatCurrencyDecimal('150000', 'VND'), '150.000 ₫');
  assert.equal(formatCurrencyDecimal('0', 'VND'), '0 ₫');
  assert.equal(formatCurrencyDecimal('25.50', 'USD'), '25,50 USD');
  assert.equal(formatCurrencyDecimal('150.750000', 'USDT'), '150,750000 USDT');

  // Arbitrary bounded currency
  assert.equal(formatCurrencyDecimal('1000', 'CREDIT'), '1.000 CREDIT');
  assert.equal(formatCurrencyDecimal('99.99', 'EUR'), '99,99 EUR');

  // Missing currency returns formatted amount
  assert.equal(formatCurrencyDecimal('500', null), '500');
  assert.equal(formatCurrencyDecimal(null, 'USD'), null);
});

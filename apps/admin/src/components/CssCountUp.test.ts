import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CssCountUp, parseDisplayMetric } from './CssCountUp';

test('parseDisplayMetric parses plain numbers, unit suffixes, and vi-VN thousand-grouped currency', () => {
  assert.deepEqual(parseDisplayMetric(42), {
    target: 42,
    prefix: '',
    suffix: '',
    grouped: false,
    displayText: '42',
  });

  assert.deepEqual(parseDisplayMetric('12 gói'), {
    target: 12,
    prefix: '',
    suffix: ' gói',
    grouped: false,
    displayText: '12 gói',
  });

  assert.deepEqual(parseDisplayMetric('50%'), {
    target: 50,
    prefix: '',
    suffix: '%',
    grouped: false,
    displayText: '50%',
  });

  assert.deepEqual(parseDisplayMetric('1.250.000\u00a0₫'), {
    target: 1250000,
    prefix: '',
    suffix: '\u00a0₫',
    grouped: true,
    displayText: '1.250.000\u00a0₫',
  });

  assert.deepEqual(parseDisplayMetric('290.000 đ'), {
    target: 290000,
    prefix: '',
    suffix: ' đ',
    grouped: true,
    displayText: '290.000 đ',
  });
});

test('parseDisplayMetric rejects non-numeric text, negatives, decimals, and multi-number strings', () => {
  assert.equal(parseDisplayMetric('—'), null);
  assert.equal(parseDisplayMetric('Đang hoạt động'), null);
  assert.equal(parseDisplayMetric('-50.000 ₫'), null);
  assert.equal(parseDisplayMetric('12.5%'), null);
  assert.equal(parseDisplayMetric('10 / 20 đơn'), null);
  assert.equal(parseDisplayMetric(1_000_000_000), null);
});

test('CssCountUp renders pure CSS target variable, accessible fallback text, and grouped segments', () => {
  const currencyHtml = renderToStaticMarkup(
    React.createElement(CssCountUp, { value: '1.250.000 ₫', durationMs: 650, delayMs: 50 }),
  );
  assert.match(currencyHtml, /data-count-animated="true"/);
  assert.match(currencyHtml, /data-count-mode="grouped"/);
  assert.match(currencyHtml, /--count-target:1250000/);
  assert.match(currencyHtml, /--count-duration:650ms/);
  assert.match(currencyHtml, /--count-delay:50ms/);
  assert.match(currencyHtml, /1\.250\.000 ₫/);
  assert.match(currencyHtml, /class="css-count-affix"> ₫<\/span>/);

  const unitHtml = renderToStaticMarkup(React.createElement(CssCountUp, { value: '1568 gói' }));
  assert.match(unitHtml, /class="css-count-affix"> gói<\/span>/);

  const zeroHtml = renderToStaticMarkup(React.createElement(CssCountUp, { value: 0 }));
  assert.doesNotMatch(zeroHtml, /data-count-animated/);
  assert.match(zeroHtml, />0</);

  const labelHtml = renderToStaticMarkup(
    React.createElement(CssCountUp, { value: 'Đang hoạt động' }),
  );
  assert.doesNotMatch(labelHtml, /data-count-animated/);
  assert.match(labelHtml, /Đang hoạt động/);
});

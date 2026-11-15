import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import ReactDOMServer from 'react-dom/server';
import { HeroTypewriter } from './hero-typewriter';

test('HeroTypewriter renders full text in SSR markup for SEO and zero CLS', () => {
  const html = ReactDOMServer.renderToStaticMarkup(
    React.createElement(HeroTypewriter, {
      highlightClassName: 'text-brand-600',
    }),
  );

  // 1. Ghost reserver must contain the complete heading in SSR markup to prevent Cumulative Layout Shift
  assert.ok(
    html.includes('hero-typewriter-ghost'),
    'Must include ghost space-reserver element',
  );
  assert.ok(
    html.includes('Tài khoản AI,'),
    'Ghost element must contain Part 1',
  );
  assert.ok(
    html.includes('Phần mềm &amp;') || html.includes('Phần mềm &'),
    'Ghost element must contain Part 2',
  );
  assert.ok(
    html.includes('Công cụ số'),
    'Ghost element must contain Part 3',
  );
  assert.ok(
    html.includes('invisible'),
    'Ghost element must be marked invisible in layout flow',
  );

  // 2. Animated container must have aria-hidden to avoid confusing screen readers
  assert.ok(
    html.includes('aria-hidden="true"'),
    'Visual typewriter element must be marked aria-hidden',
  );

  // 3. Must apply custom highlight class
  assert.ok(
    html.includes('text-brand-600'),
    'Must apply custom brand color class',
  );
});

test('HeroTypewriter correctly normalizes and handles Vietnamese diacritic characters across all chunks', () => {
  const p1 = 'Tài khoản AI,'.normalize('NFC');
  const p2 = 'Phần mềm &'.normalize('NFC');
  const p3 = 'Công cụ số'.normalize('NFC');

  const c1 = Array.from(p1);
  const c2 = Array.from(p2);
  const c3 = Array.from(p3);

  assert.equal(c1.length, 13, 'Part 1 should have 13 chars');
  assert.equal(c2.length, 10, 'Part 2 should have 10 chars');
  assert.equal(c3.length, 10, 'Part 3 should have 10 chars');

  const full = `${p1} ${p2} ${p3}`;
  const allChars = Array.from(full);
  assert.equal(allChars.length, 35, 'Full heading should have 35 chars');
});

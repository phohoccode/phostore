import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import ReactDOMServer from 'react-dom/server';
import { StorefrontFooter } from './storefront-footer';
import { DECREE_248_POLICIES } from '@/config/site-legal';

test('StorefrontFooter renders all 4 required information groups and Decree 248/2026/ND-CP policies in exact order', () => {
  const html = ReactDOMServer.renderToStaticMarkup(React.createElement(StorefrontFooter));

  // 1. PhoStore brand & overview
  assert.ok(html.includes('PhoStore'));
  assert.ok(html.includes('Digital Goods'));
  assert.ok(html.includes('https://t.me/phohoccode'));
  assert.ok(html.includes('@phohoccode'));
  assert.ok(html.includes('248/2026/NĐ-CP'));

  // 2. All 12 mandatory Decree 248/2026/ND-CP policies present in exact legal order (Điều 4 -> Điều 16, omitting Điều 12 livestream)
  const expectedOrder = [
    '/policies/owner',
    '/policies/privacy',
    '/policies/terms',
    '/support/complaints',
    '/policies/pricing',
    '/policies/conditions',
    '/policies/payment',
    '/policies/display-priority',
    '/policies/delivery',
    '/policies/refund',
    '/policies/service-delivery',
    '/policies/service-termination',
  ];

  assert.deepEqual(
    DECREE_248_POLICIES.map((p) => p.href),
    expectedOrder,
  );

  // Scope ordering check to the <ol> list of mandatory policies in the footer
  const olStart = html.indexOf('<ol');
  const olEnd = html.indexOf('</ol>', olStart);
  assert.ok(olStart !== -1 && olEnd > olStart, 'Expected ordered list of Decree 248 policies');
  const policyListHtml = html.slice(olStart, olEnd);

  let previousPosition = -1;
  for (const href of expectedOrder) {
    const pos = policyListHtml.indexOf(`href="${href}"`);
    assert.ok(pos !== -1, `Missing mandatory policy link in footer: ${href}`);
    assert.ok(
      pos > previousPosition,
      `Policy link ${href} is out of Decree 248 order (pos ${pos} <= prev ${previousPosition})`,
    );
    previousPosition = pos;
  }

  // Must NOT include livestream regulation since PhoStore has no livestreaming
  assert.equal(html.toLowerCase().includes('livestream'), false);

  // 3. Customer support group links
  assert.ok(html.includes('href="/guide/purchase"'));
  assert.ok(html.includes('Hướng dẫn mua hàng'));
  assert.ok(html.includes('href="/policies/warranty"'));
  assert.ok(html.includes('Chính sách bảo hành'));
  assert.ok(html.includes('href="/account/orders"'));

  // 4. Legal / Business owner info group (Điều 4)
  assert.ok(html.includes('Thông tin chủ quản'));
  assert.ok(
    html.includes('Nghị định số 248/2026/NĐ-CP') || html.includes('Chủ quản nền tảng'),
  );

  // Bottom copyright
  const currentYear = new Date().getFullYear().toString();
  assert.ok(html.includes(currentYear));
  assert.ok(
    html.includes('Bản quyền nội dung &amp; phần mềm thuộc PhoStore') ||
      html.includes('Bản quyền nội dung & phần mềm thuộc PhoStore'),
  );

  // Must not render unverified MoIT badge by default
  assert.equal(html.includes('ĐÃ THÔNG BÁO'), false);
  assert.equal(html.includes('ĐÃ ĐĂNG KÝ'), false);
});

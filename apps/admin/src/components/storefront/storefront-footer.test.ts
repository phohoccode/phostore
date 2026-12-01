import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import ReactDOMServer from 'react-dom/server';
import { StorefrontFooter } from './storefront-footer';
import { getSiteLegalConfig } from '@/config/site-legal';

test('StorefrontFooter renders all 4 required information groups in production Flat UI', () => {
  const html = ReactDOMServer.renderToStaticMarkup(React.createElement(StorefrontFooter));

  // 1. PhoStore brand & overview
  assert.ok(html.includes('PhoStore'));
  assert.ok(html.includes('Digital Goods'));
  assert.ok(html.includes('https://t.me/phohoccode'));
  assert.ok(html.includes('@phohoccode'));

  // 2. Policy group links
  assert.ok(html.includes('href="/policies/terms"'));
  assert.ok(html.includes('Điều khoản sử dụng'));
  assert.ok(html.includes('href="/policies/privacy"'));
  assert.ok(html.includes('Bảo mật dữ liệu cá nhân'));
  assert.ok(html.includes('href="/policies/payment"'));
  assert.ok(html.includes('Chính sách thanh toán'));
  assert.ok(html.includes('href="/policies/pricing"'));
  assert.ok(html.includes('Chính sách giá'));
  assert.ok(html.includes('href="/policies/delivery"'));
  assert.ok(html.includes('Giao nhận sản phẩm số'));
  assert.ok(html.includes('href="/policies/refund"'));
  assert.ok(html.includes('Đổi trả &amp; Hoàn tiền') || html.includes('Đổi trả & Hoàn tiền'));
  assert.ok(html.includes('href="/policies/warranty"'));
  assert.ok(html.includes('Chính sách bảo hành'));

  // 3. Customer support group links
  assert.ok(html.includes('href="/guide/purchase"'));
  assert.ok(html.includes('Hướng dẫn mua hàng'));
  assert.ok(html.includes('href="/account/orders"'));
  assert.ok(html.includes('href="/support/complaints"'));
  assert.ok(html.includes('Quy trình giải quyết khiếu nại'));

  // 4. Legal / Business info group
  assert.ok(html.includes('Thông tin chủ thể'));
  // Unconfigured environment must display honest transparent status, never fake company or address
  assert.ok(
    html.includes('hoàn thiện hồ sơ thông báo website thương mại điện tử') ||
      html.includes('Đơn vị chủ quản'),
  );

  // Bottom copyright
  const currentYear = new Date().getFullYear().toString();
  assert.ok(html.includes(currentYear));
  assert.ok(html.includes('Bản quyền nội dung &amp; phần mềm thuộc PhoStore') || html.includes('Bản quyền nội dung & phần mềm thuộc PhoStore'));

  // Must not render unverified MoIT badge by default
  assert.equal(html.includes('ĐÃ THÔNG BÁO'), false);
  assert.equal(html.includes('ĐÃ ĐĂNG KÝ'), false);
});

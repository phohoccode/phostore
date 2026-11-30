import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  SupplierBalanceNotice,
  isSupplierBalanceCode,
} from './supplier-balance-notice';

test('isSupplierBalanceCode detects supplier balance error codes accurately', () => {
  assert.equal(isSupplierBalanceCode('SUPPLIER_BALANCE_INSUFFICIENT'), true);
  assert.equal(isSupplierBalanceCode('SUPPLIER_BALANCE_UNAVAILABLE'), true);
  assert.equal(isSupplierBalanceCode('PRODUCT_UNAVAILABLE'), false);
  assert.equal(isSupplierBalanceCode('QUANTITY_UNAVAILABLE'), false);
  assert.equal(isSupplierBalanceCode('SALES_MAINTENANCE'), false);
  assert.equal(isSupplierBalanceCode(null), false);
  assert.equal(isSupplierBalanceCode(undefined), false);
});

test('SupplierBalanceNotice returns null for non-supplier balance error codes', () => {
  const html = renderToStaticMarkup(
    React.createElement(SupplierBalanceNotice, { code: 'QUANTITY_UNAVAILABLE' }),
  );
  assert.equal(html, '');
});

test('SupplierBalanceNotice renders inline alert for SUPPLIER_BALANCE_INSUFFICIENT with Telegram link', () => {
  const html = renderToStaticMarkup(
    React.createElement(SupplierBalanceNotice, {
      code: 'SUPPLIER_BALANCE_INSUFFICIENT',
      mode: 'inline',
    }),
  );

  assert.match(html, /Sản phẩm tạm thời chưa thể thanh toán/);
  assert.match(html, /Sản phẩm này tạm thời chưa thể thanh toán tự động/);
  assert.match(html, /Liên hệ Telegram/);
  assert.match(html, /href="https:\/\/t\.me\/phohoccode"/);
  assert.match(html, /target="_blank"/);
  assert.match(html, /rel="noopener noreferrer"/);

  // Security & UX audit: no leaked internals
  assert.doesNotMatch(html, /admin hết tiền/i);
  assert.doesNotMatch(html, /giá nhập/i);
  assert.doesNotMatch(html, /số dư/i);
  assert.doesNotMatch(html, /supplier/i);
});

test('SupplierBalanceNotice renders inline alert for SUPPLIER_BALANCE_UNAVAILABLE with retry button', () => {
  const html = renderToStaticMarkup(
    React.createElement(SupplierBalanceNotice, {
      code: 'SUPPLIER_BALANCE_UNAVAILABLE',
      mode: 'inline',
      onRetry: () => {},
    }),
  );

  assert.match(html, /Tạm thời chưa đặt mua được sản phẩm/);
  assert.match(html, /Vui lòng thử lại sau hoặc liên hệ hỗ trợ/);
  assert.match(html, /Thử lại/);
  assert.match(html, /Liên hệ Telegram/);
  assert.match(html, /href="https:\/\/t\.me\/phohoccode"/);
});

test('SupplierBalanceNotice respects custom supportUrl and custom message from backend envelope', () => {
  const html = renderToStaticMarkup(
    React.createElement(SupplierBalanceNotice, {
      code: 'SUPPLIER_BALANCE_INSUFFICIENT',
      message: 'Thông báo tùy biến từ backend.',
      supportUrl: 'https://t.me/phohoccode_custom',
      mode: 'inline',
    }),
  );

  assert.match(html, /Thông báo tùy biến từ backend\./);
  assert.match(html, /href="https:\/\/t\.me\/phohoccode_custom"/);
});

test('SupplierBalanceNotice in modal mode renders accessible dialog structure with Telegram CTA', () => {
  const html = renderToStaticMarkup(
    React.createElement(SupplierBalanceNotice, {
      code: 'SUPPLIER_BALANCE_INSUFFICIENT',
      mode: 'modal',
      isOpen: true,
      onClose: () => {},
    }),
  );

  assert.match(html, /role="alertdialog"/);
  assert.match(html, /aria-modal="true"/);
  assert.match(html, /Sản phẩm tạm thời chưa thể thanh toán/);
  assert.match(html, /Liên hệ Telegram/);
  assert.match(html, /href="https:\/\/t\.me\/phohoccode"/);
  assert.match(html, /Đóng/);
});

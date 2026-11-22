import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SupplierBadge, ProductTypeBadge, SupplierStockBadge } from '../components/StatusBadge';
import { ORDER_PURCHASE_STAGE_META, PURCHASE_STATE_META, formatCurrencyVnd } from './formatters';

test('SupplierBadge renders correct tone and labels for SumiStore and CanBoSo', () => {
  const sumiHtml = renderToStaticMarkup(
    React.createElement(SupplierBadge, { supplierId: 'sumistore' }),
  );
  assert.match(sumiHtml, /SumiStore/);
  // tone 'info' uses blue styles
  assert.match(sumiHtml, /bg-blue-100/);

  const canbosoHtml = renderToStaticMarkup(
    React.createElement(SupplierBadge, {
      supplierId: 'canboso',
      supplierTitle: 'CanBoSo Provider',
    }),
  );
  assert.match(canbosoHtml, /CanBoSo Provider/);
  // tone 'purple' uses purple styles
  assert.match(canbosoHtml, /bg-purple-100/);

  const defaultHtml = renderToStaticMarkup(React.createElement(SupplierBadge, {}));
  assert.match(defaultHtml, /SumiStore/);
});

test('stock zero is out of stock and null remains unknown', () => {
  for (const status of ['UNKNOWN', 'IN_STOCK']) {
    const html = renderToStaticMarkup(
      React.createElement(SupplierStockBadge, { status, availableStock: 0 }),
    );
    assert.match(html, /Nguồn tạm hết hàng/);
    assert.doesNotMatch(html, /Còn hàng/);
  }
  const html = renderToStaticMarkup(
    React.createElement(SupplierStockBadge, { status: 'UNKNOWN', availableStock: null }),
  );
  assert.match(html, /Chưa xác minh/);
});

test('ProductTypeBadge renders specialized labels and tones', () => {
  const slotHtml = renderToStaticMarkup(
    React.createElement(ProductTypeBadge, { productType: 'slot_chatgpt_business' }),
  );
  assert.match(slotHtml, /Slot dùng chung/);
  assert.match(slotHtml, /bg-blue-100/);

  const upgradeHtml = renderToStaticMarkup(
    React.createElement(ProductTypeBadge, { productType: 'upgrade_account' }),
  );
  assert.match(upgradeHtml, /Nâng cấp chính chủ/);
  assert.match(upgradeHtml, /bg-brand-100/);

  const accountHtml = renderToStaticMarkup(
    React.createElement(ProductTypeBadge, { productType: 'account' }),
  );
  assert.match(accountHtml, /Tài khoản/);
  assert.match(accountHtml, /bg-slate-100/);
});

test('multi-supplier formatters do not hardcode SumiStore in purchase state stages', () => {
  for (const [key, meta] of Object.entries(ORDER_PURCHASE_STAGE_META)) {
    assert.ok(
      !meta.label.includes('SumiStore'),
      `Stage ${key} must use generalized supplier wording: ${meta.label}`,
    );
  }

  for (const [key, meta] of Object.entries(PURCHASE_STATE_META)) {
    assert.ok(
      !meta.label.includes('SumiStore'),
      `PurchaseState ${key} must not hardcode SumiStore: ${meta.label}`,
    );
  }
});

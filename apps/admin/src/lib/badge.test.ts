import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  ActionBadge,
  BADGE_TONE_STYLES,
  CategoryBadge,
  FilterChip,
  StatusBadge,
  inferBadgeToneFromClasses,
} from '../components/Badge';
import { OverdueBadge, ResolutionStatusBadge, SupplierStockBadge } from '../components/StatusBadge';
import {
  BALANCE_FRESHNESS_META,
  BOT_HEALTH_META,
  DELIVERY_STATE_META,
  ORDER_STATUS_META,
  PAYMENT_STATE_META,
  PRODUCT_STATUS_META,
  PURCHASE_STATE_META,
  SYNC_STATE_META,
} from './formatters';

test('badge semantic tokens contain no default animate-pulse or line-through', () => {
  for (const [tone, style] of Object.entries(BADGE_TONE_STYLES)) {
    assert.ok(!style.container.includes('animate-pulse'), `${tone} container should not pulse`);
  }

  const metaDictionaries = [
    ORDER_STATUS_META,
    PRODUCT_STATUS_META,
    BOT_HEALTH_META,
    SYNC_STATE_META,
    BALANCE_FRESHNESS_META,
    PAYMENT_STATE_META,
    PURCHASE_STATE_META,
    DELIVERY_STATE_META,
  ];
  for (const dict of metaDictionaries) {
    for (const [key, meta] of Object.entries(dict)) {
      assert.ok(!meta.badgeClass.includes('animate-pulse'), `${key} badgeClass must not pulse`);
      assert.ok(!meta.badgeClass.includes('line-through'), `${key} badgeClass must stay legible`);
    }
  }
});

test('inferBadgeToneFromClasses maps domain color families deterministically', () => {
  assert.equal(
    inferBadgeToneFromClasses('bg-emerald-50 text-emerald-700 border-emerald-200'),
    'success',
  );
  assert.equal(inferBadgeToneFromClasses('bg-rose-50 text-rose-700 border-rose-200'), 'danger');
  assert.equal(inferBadgeToneFromClasses('bg-amber-50 text-amber-800 border-amber-200'), 'warning');
  assert.equal(inferBadgeToneFromClasses('bg-blue-50 text-blue-700 border-blue-200'), 'info');
  assert.equal(
    inferBadgeToneFromClasses('bg-purple-50 text-purple-800 border-purple-200'),
    'purple',
  );
  assert.equal(
    inferBadgeToneFromClasses('bg-slate-100 text-slate-700 border-slate-200'),
    'neutral',
  );
});

test('StatusBadge, ActionBadge, CategoryBadge, and FilterChip enforce unified geometry and separation', () => {
  const StatusBadgeComp = StatusBadge as React.ComponentType<
    Omit<React.ComponentProps<typeof StatusBadge>, 'children'>
  >;
  const ActionBadgeComp = ActionBadge as React.ComponentType<
    Omit<React.ComponentProps<typeof ActionBadge>, 'children'>
  >;

  const statusHtml = renderToStaticMarkup(
    React.createElement(StatusBadgeComp, { tone: 'success' }, 'Đang bán'),
  );
  assert.match(statusHtml, /\bpx-2\b/);
  assert.match(statusHtml, /\bpy-0\.5\b/);
  assert.match(statusHtml, /\brounded-none\b/);
  assert.match(statusHtml, /text-\[10px\]/);
  assert.match(statusHtml, /font-bold/);
  assert.ok(!statusHtml.includes('border-'), 'StatusBadge should use the compact no-border style');
  assert.ok(!statusHtml.includes('w-1.5 h-1.5'), 'StatusBadge must not render a status dot');
  assert.ok(!statusHtml.includes('animate-pulse'));

  const actionHtml = renderToStaticMarkup(
    React.createElement(ActionBadgeComp, { tone: 'warning', title: 'Cần đặt giá' }, 'Chưa đặt giá'),
  );
  assert.match(actionHtml, /\bpx-2\b/);
  assert.match(actionHtml, /\bpy-0\.5\b/);
  assert.match(actionHtml, /\brounded-none\b/);
  assert.ok(!actionHtml.includes('border-'), 'ActionBadge should use the compact no-border style');
  assert.ok(!actionHtml.includes('w-1.5 h-1.5'), 'ActionBadge must not render a status dot');

  const categoryHtml = renderToStaticMarkup(
    React.createElement(CategoryBadge, { label: 'Microsoft 365' }),
  );
  assert.match(categoryHtml, /\bpx-2\b/);
  assert.match(categoryHtml, /\bpy-0\.5\b/);
  assert.match(categoryHtml, /\brounded-none\b/);
  assert.ok(
    !categoryHtml.includes('border-'),
    'CategoryBadge should use the compact no-border style',
  );
  assert.ok(!categoryHtml.includes('w-1.5 h-1.5'));
  assert.match(categoryHtml, /title="Microsoft 365"/);

  const chipHtml = renderToStaticMarkup(
    React.createElement(FilterChip, {
      label: 'Còn hàng',
      count: 280,
      countTone: 'success',
      selected: true,
    }),
  );
  assert.match(chipHtml, /^<button /);
  assert.match(chipHtml, /aria-pressed="true"/);
  assert.match(chipHtml, /focus-visible:ring-2/);
});

test('SupplierStockBadge and Resolution/Overdue badges render all product/admin states accurately', () => {
  const inStockHtml = renderToStaticMarkup(
    React.createElement(SupplierStockBadge, { status: 'IN_STOCK', availableStock: 38 }),
  );
  assert.match(inStockHtml, /Còn hàng \(38\)/);
  assert.match(inStockHtml, /bg-emerald-100/);
  assert.ok(!inStockHtml.includes('w-1.5 h-1.5'), 'Stock badge must not render a status dot');

  const outOfStockHtml = renderToStaticMarkup(
    React.createElement(SupplierStockBadge, { status: 'OUT_OF_STOCK', availableStock: 0 }),
  );
  assert.match(outOfStockHtml, /Nguồn tạm hết hàng \(0\)/);
  assert.match(outOfStockHtml, /bg-rose-100/);
  assert.ok(!outOfStockHtml.includes('w-1.5 h-1.5'), 'Stock badge must not render a status dot');

  const staleHtml = renderToStaticMarkup(
    React.createElement(SupplierStockBadge, {
      stale: true,
      status: 'IN_STOCK',
      availableStock: 10,
    }),
  );
  assert.match(staleHtml, /Dữ liệu cũ · Cần kiểm tra/);
  assert.match(staleHtml, /bg-amber-100/);
  assert.ok(!staleHtml.includes('w-1.5 h-1.5'), 'Stale action badge must have no dot');

  const updatingHtml = renderToStaticMarkup(
    React.createElement(SupplierStockBadge, { status: 'UPDATING' }),
  );
  assert.match(updatingHtml, /Đang cập nhật/);
  assert.match(updatingHtml, /bg-blue-100/);
  assert.match(updatingHtml, /animate-spin/);

  const unknownHtml = renderToStaticMarkup(
    React.createElement(SupplierStockBadge, { status: 'UNKNOWN', availableStock: null }),
  );
  assert.match(unknownHtml, /Chưa xác minh/);
  assert.match(unknownHtml, /bg-slate-100/);

  const needsReviewHtml = renderToStaticMarkup(
    React.createElement(ResolutionStatusBadge, { status: 'NEEDS_REVIEW' }),
  );
  assert.match(needsReviewHtml, /Cần xử lý/);
  assert.ok(!needsReviewHtml.includes('w-1.5 h-1.5'));

  const overdueHtml = renderToStaticMarkup(React.createElement(OverdueBadge));
  assert.match(overdueHtml, /Quá hạn 24h/);
  assert.ok(!overdueHtml.includes('w-1.5 h-1.5'));
});

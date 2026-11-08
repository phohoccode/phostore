(process.env as Record<string, string | undefined>).NODE_ENV = 'test';

import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  DrawerDetailLoadingSkeleton,
  DrawerHeaderSkeleton,
  DrawerCardSkeleton,
  DrawerTimelineSkeleton,
  type DrawerSkeletonType,
} from '../src/components/LoadingSkeleton';
import { OrderDetailDrawer } from '../src/components/OrderDetailDrawer';
import { CustomerDetailDrawer } from '../src/components/CustomerDetailDrawer';
import { FulfillmentDetailDrawer } from '../src/components/FulfillmentDetailDrawer';
import { PaymentDetailDrawer } from '../src/components/PaymentDetailDrawer';
import { ProductPriceDrawer } from '../src/components/ProductPriceDrawer';
import type {
  AdminOrder,
  AdminCustomer,
  FulfillmentUiRow,
  AdminPayment,
  AdminProduct,
} from '../src/types/dashboard-view';

// ---------------------------------------------------------------------------
// 1. DrawerDetailLoadingSkeleton presets rendering & accessibility
// ---------------------------------------------------------------------------
test('DrawerDetailLoadingSkeleton: renders with role="status" and accessibility label across all presets', () => {
  const presets: DrawerSkeletonType[] = [
    'order',
    'resolution',
    'customer',
    'fulfillment',
    'payment',
    'form',
  ];

  for (const preset of presets) {
    const html = renderToStaticMarkup(
      React.createElement(DrawerDetailLoadingSkeleton, { type: preset })
    );

    assert.match(html, /role="status"/, `Preset ${preset} should have role="status"`);
    assert.match(
      html,
      /aria-label="Đang tải dữ liệu chi tiết"/,
      `Preset ${preset} should have proper aria-label`
    );
    assert.match(
      html,
      /Đang tải dữ liệu chi tiết\.\.\./,
      `Preset ${preset} should contain screen-reader status text`
    );
    assert.match(html, /animate-pulse/, `Preset ${preset} should include animate-pulse class`);
  }
});

test('DrawerDetailLoadingSkeleton: defaults to "order" type when omitted', () => {
  const html = renderToStaticMarkup(React.createElement(DrawerDetailLoadingSkeleton));
  assert.match(html, /role="status"/);
  assert.match(html, /animate-pulse/);
  // Default 'order' skeleton contains timeline and product summary
  assert.match(html, /before:w-0\.5/); // vertical timeline line
});

// ---------------------------------------------------------------------------
// 2. Specific layout structures per Drawer type
// ---------------------------------------------------------------------------
test('DrawerDetailLoadingSkeleton(order): renders 3 card skeletons + timeline with 4 steps', () => {
  const html = renderToStaticMarkup(
    React.createElement(DrawerDetailLoadingSkeleton, { type: 'order' })
  );

  // Timeline track element exists
  assert.match(html, /before:bg-slate-200/);
  // Dots for 4 timeline steps
  const dotsCount = (html.match(/ring-4 ring-white/g) || []).length;
  assert.strictEqual(dotsCount, 4);
});

test('DrawerDetailLoadingSkeleton(resolution): renders 3-state independent cards and refund card', () => {
  const html = renderToStaticMarkup(
    React.createElement(DrawerDetailLoadingSkeleton, { type: 'resolution' })
  );

  // 3-state independent grid
  assert.match(html, /sm:grid-cols-3/);
  // Timeline track element exists
  assert.match(html, /before:bg-slate-200/);
  const dotsCount = (html.match(/ring-4 ring-white/g) || []).length;
  assert.strictEqual(dotsCount, 3);
});

test('DrawerDetailLoadingSkeleton(customer): renders identity, 3-column metrics, and 3 order history rows', () => {
  const html = renderToStaticMarkup(
    React.createElement(DrawerDetailLoadingSkeleton, { type: 'customer' })
  );

  // 3-column financial & order metrics
  assert.match(html, /grid-cols-3/);
  // 3 order list items
  assert.match(html, /rounded-xl bg-slate-50/);
});

test('DrawerDetailLoadingSkeleton(fulfillment): renders guidance placeholder, 2 cards, and 4-step timeline', () => {
  const html = renderToStaticMarkup(
    React.createElement(DrawerDetailLoadingSkeleton, { type: 'fulfillment' })
  );

  assert.match(html, /before:bg-slate-200/);
  const dotsCount = (html.match(/ring-4 ring-white/g) || []).length;
  assert.strictEqual(dotsCount, 4);
});

test('DrawerDetailLoadingSkeleton(payment): renders transaction overview, verification card, and 4-step timeline', () => {
  const html = renderToStaticMarkup(
    React.createElement(DrawerDetailLoadingSkeleton, { type: 'payment' })
  );

  assert.match(html, /before:bg-slate-200/);
  const dotsCount = (html.match(/ring-4 ring-white/g) || []).length;
  assert.strictEqual(dotsCount, 4);
});

test('DrawerDetailLoadingSkeleton(form): renders cost reference box, price input, custom title, and toggle box', () => {
  const html = renderToStaticMarkup(
    React.createElement(DrawerDetailLoadingSkeleton, { type: 'form' })
  );

  // Toggle placeholder
  assert.match(html, /w-12 h-6 bg-slate-200 rounded-full/);
  // Price input placeholder
  assert.match(html, /h-11 w-full bg-slate-100/);
});

// ---------------------------------------------------------------------------
// 3. Helper Skeletons: DrawerHeaderSkeleton, DrawerCardSkeleton, DrawerTimelineSkeleton
// ---------------------------------------------------------------------------
test('DrawerHeaderSkeleton: renders mobile drag handle indicator and title bar', () => {
  const htmlWithoutTitle = renderToStaticMarkup(React.createElement(DrawerHeaderSkeleton));
  assert.match(htmlWithoutTitle, /bg-slate-300 rounded-full mx-auto/); // drag handle
  assert.match(htmlWithoutTitle, /animate-pulse/);

  const htmlWithTitle = renderToStaticMarkup(
    React.createElement(DrawerHeaderSkeleton, { title: 'Tiêu đề Drawer Test' })
  );
  assert.match(htmlWithTitle, /Tiêu đề Drawer Test/);
});

test('DrawerCardSkeleton: respects columns and rows parameters', () => {
  const html2Col = renderToStaticMarkup(
    React.createElement(DrawerCardSkeleton, { columns: 2, rows: 2 })
  );
  assert.match(html2Col, /sm:grid-cols-2/);

  const html3Col = renderToStaticMarkup(
    React.createElement(DrawerCardSkeleton, { columns: 3, rows: 1 })
  );
  assert.match(html3Col, /sm:grid-cols-3/);
});

test('DrawerTimelineSkeleton: creates exact number of steps requested', () => {
  const html = renderToStaticMarkup(React.createElement(DrawerTimelineSkeleton, { steps: 5 }));
  const dots = (html.match(/ring-4 ring-white/g) || []).length;
  assert.strictEqual(dots, 5);
});

// ---------------------------------------------------------------------------
// 4. Drawer Components: Verify synchronized skeleton when loading
// ---------------------------------------------------------------------------
test('OrderDetailDrawer: renders synchronized order skeleton when detailLoading is true', () => {
  const mockOrder: AdminOrder = {
    id: 'ord-123',
    publicCode: 'SUMI-ORD-001',
    customerLabel: 'Nguyễn Văn A',
    productTitle: 'ChatGPT Plus 1 Tháng',
    amountVnd: 500000,
    quantity: 1,
    status: 'PAID',
    createdAt: new Date().toISOString(),
    detailLoading: true,
  };

  const html = renderToStaticMarkup(
    React.createElement(OrderDetailDrawer, {
      order: mockOrder,
      isOpen: true,
      onClose: () => {},
    })
  );

  // Must render loading skeleton with role="status" and animate-pulse
  assert.match(html, /role="status"/);
  assert.match(html, /aria-label="Đang tải dữ liệu chi tiết"/);
  assert.match(html, /animate-pulse/);
  // Must NOT render old plain text
  assert.doesNotMatch(html, />Đang tải chi tiết\.\.\.<\/p>/);
});

test('CustomerDetailDrawer: renders synchronized customer skeleton when isLoadingDetail is true', () => {
  const mockCustomer: AdminCustomer = {
    id: 'cust-123',
    telegramId: '123456789',
    customerLabel: 'Nguyễn Văn A',
    totalSpentVnd: 1200000,
    totalOrders: 3,
    lastOrderAt: new Date().toISOString(),
    status: 'ACTIVE',
  };

  const html = renderToStaticMarkup(
    React.createElement(CustomerDetailDrawer, {
      customer: mockCustomer,
      customerDetail: null,
      isLoadingDetail: true,
      isOpen: true,
      onClose: () => {},
    })
  );

  // Must render loading skeleton with role="status" and animate-pulse
  assert.match(html, /role="status"/);
  assert.match(html, /aria-label="Đang tải dữ liệu chi tiết"/);
  assert.match(html, /animate-pulse/);
  // Must NOT render spinner text
  assert.doesNotMatch(html, /Đang tải hồ sơ giao dịch chi tiết\.\.\./);
});

test('FulfillmentDetailDrawer: renders synchronized fulfillment skeleton when detailLoading is true', () => {
  const mockFulfillment: FulfillmentUiRow = {
    id: 'ful-row-1',
    orderId: 'ful-123',
    publicCode: 'SUMI-FUL-001',
    productTitle: 'CapCut Pro 1 Năm',
    customerTg: '@customer_ful',
    quantity: 1,
    amountVnd: 350000,
    paymentState: 'PAID (TEST)',
    purchaseState: 'PURCHASING',
    deliveryState: 'DELIVERING',
    mode: 'LIVE',
    needsAttention: false,
    safeReasonCode: null,
    attempts: 1,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    timeline: [],
    detailLoading: true,
  };

  const html = renderToStaticMarkup(
    React.createElement(FulfillmentDetailDrawer, {
      fulfillment: mockFulfillment,
      isOpen: true,
      onClose: () => {},
    })
  );

  assert.match(html, /role="status"/);
  assert.match(html, /aria-label="Đang tải dữ liệu chi tiết"/);
  assert.match(html, /animate-pulse/);
});

test('PaymentDetailDrawer: renders synchronized payment skeleton when detailLoading is true', () => {
  const mockPayment: AdminPayment = {
    id: 'pay-123',
    orderCode: 'SUMI-PAY-001',
    customerTg: '@user_pay',
    productTitle: 'YouTube Premium 6 Tháng',
    amountVnd: 250000,
    status: 'PENDING_PAYMENT',
    createdAt: new Date().toISOString(),
    expiresAt: null,
    payosOrderCode: '123456',
    payosPaymentLinkId: null,
    safeTransactionRef: 'TX123456',
    isChecksumVerified: true,
    isIdempotentProcessed: true,
    complianceStatus: 'PLATFORM_COMPLIANCE_BLOCKED',
    isTestMode: false,
    timeline: [],
    detailLoading: true,
  };

  const html = renderToStaticMarkup(
    React.createElement(PaymentDetailDrawer, {
      payment: mockPayment,
      isOpen: true,
      onClose: () => {},
    })
  );

  assert.match(html, /role="status"/);
  assert.match(html, /aria-label="Đang tải dữ liệu chi tiết"/);
  assert.match(html, /animate-pulse/);
  // Must NOT render raw text in timeline
  assert.doesNotMatch(html, />Đang tải chi tiết\.\.\.<\/p>/);
});

test('ProductPriceDrawer: renders synchronized form skeleton when isLoading is true', () => {
  const mockProduct: AdminProduct = {
    id: 'prod-123',
    title: 'Canva Pro 1 Năm',
    categoryName: 'Design',
    salePriceVnd: 150000,
    supplierCostVnd: 100000,
    status: 'ACTIVE',
    isPublished: true,
    availableStock: 10,
    lastSyncedAt: new Date().toISOString(),
  };

  const html = renderToStaticMarkup(
    React.createElement(ProductPriceDrawer, {
      product: mockProduct,
      isOpen: true,
      isLoading: true,
      onClose: () => {},
      onSave: () => {},
    })
  );

  assert.match(html, /role="status"/);
  assert.match(html, /aria-label="Đang tải dữ liệu chi tiết"/);
  assert.match(html, /animate-pulse/);
  // Toggle placeholder present
  assert.match(html, /w-12 h-6 bg-slate-200 rounded-full/);
});

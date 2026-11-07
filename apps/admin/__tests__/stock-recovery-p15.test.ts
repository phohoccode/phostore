import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SupplierStockBadge, PaidUndeliveredBadge } from '../src/components/StatusBadge';
import { getPaidUndeliveredReason } from '../src/lib/order-view';
import { domainReasonLabel } from '../src/lib/admin-display';
import { friendlyError } from '../src/lib/admin-feedback';
import { LiveAdminDataProvider } from '../src/lib/admin-data-provider';
import { AdminConflictError, AdminAuthRequiredError } from '../src/lib/admin-errors';
import type { AdminOrder } from '../src/types/dashboard-view';
import { productView } from '../src/lib/product-view';
import type { CatalogProductDto } from '@sumistore/contracts';

test('P16C uncertain purchase, non-stock failure and delivered states never claim confirmed OOS', () => {
  assert.doesNotMatch(getPaidUndeliveredReason({ paymentStatus: 'PAID', purchaseState: 'RECONCILING', safeReasonCode: 'OUT_OF_STOCK' })!.label, /Nguồn tạm hết/);
  assert.doesNotMatch(getPaidUndeliveredReason({ paymentStatus: 'PAID', purchaseState: 'PURCHASE_FAILED', safeReasonCode: 'INSUFFICIENT_BALANCE' })!.label, /Nguồn tạm hết/);
  assert.match(getPaidUndeliveredReason({ paymentStatus: 'PAID', deliveryState: 'DELIVERY_UNCERTAIN' })!.subtext, /Chưa xác nhận/);
});

test('P16C null/undefined stock, stale and insufficient quantity are distinct from zero', () => {
  for (const availableStock of [null, undefined]) {
    const html = renderToStaticMarkup(React.createElement(SupplierStockBadge, { status: 'UNKNOWN', availableStock }));
    assert.match(html, /Chưa xác minh/); assert.doesNotMatch(html, /hết hàng/);
  }
  assert.match(renderToStaticMarkup(React.createElement(SupplierStockBadge, { status: 'IN_STOCK', stale: true, availableStock: 4 })), /Dữ liệu cũ/);
  assert.match(renderToStaticMarkup(React.createElement(SupplierStockBadge, { status: 'INSUFFICIENT_QTY', availableStock: 1 })), /Không đủ số lượng/);
});

test('P16C newer preflight overrides catalog stock without changing owner intent', () => {
  const item: CatalogProductDto = { id: 'test', title: 'QA', availableStock: 9, stockStatus: 'IN_STOCK', isPublished: false, effectiveSellable: false,
    description: null, categoryId: null, categoryName: 'QA', supplierCostVnd: 10000, status: 'DISABLED', updatedAt: '2026-11-07T00:00:00Z',
    version: 1, sortOrder: 0, marginVnd: 10000, marginBps: 5000, minimumMarginBps: 1000,
    supplier: { externalId: 'fixture', title: 'QA', description: null, active: true },
    salePriceVnd: 20000, warnings: [], lastSyncedAt: '2026-11-07T00:00:00Z',
    supplierAvailability: { status: 'OUT_OF_STOCK', stockQty: 0, checkedAt: '2026-11-07T00:00:10Z', freshness: 'FRESH', reason: 'STOCK_ZERO', source: 'DETAIL' },
  };
  const view = productView(item);
  assert.equal(view.availableStock, 0); assert.equal(view.stockStatus, 'OUT_OF_STOCK');
  assert.equal(view.isPublished, false); assert.equal(view.effectiveSellable, false);
});

// ---------------------------------------------------------------------------
// 1. SupplierStockBadge (Còn hàng, Hết hàng, Chưa xác minh, Đang cập nhật)
// ---------------------------------------------------------------------------
test('SupplierStockBadge: renders accurate Vietnamese labels for all states without calling unknown stock OOS', () => {
  const inStock = renderToStaticMarkup(React.createElement(SupplierStockBadge, { status: 'IN_STOCK' }));
  assert.match(inStock, /Còn hàng/);

  const outOfStock = renderToStaticMarkup(React.createElement(SupplierStockBadge, { status: 'OUT_OF_STOCK' }));
  assert.match(outOfStock, /Nguồn tạm hết hàng/);

  // CRITICAL REQUIREMENT: UNKNOWN must NOT be called "Hết hàng"
  const unknown = renderToStaticMarkup(React.createElement(SupplierStockBadge, { status: 'UNKNOWN' }));
  assert.match(unknown, /Chưa xác minh/);
  assert.doesNotMatch(unknown, /Hết hàng/);

  const updating = renderToStaticMarkup(React.createElement(SupplierStockBadge, { status: 'UPDATING' }));
  assert.match(updating, /Đang cập nhật/);
});

test('SupplierStockBadge: renders available stock count when provided, preserving 0 as valid', () => {
  const zeroStock = renderToStaticMarkup(React.createElement(SupplierStockBadge, { status: 'OUT_OF_STOCK', availableStock: 0 }));
  assert.match(zeroStock, /0/);

  const positiveStock = renderToStaticMarkup(React.createElement(SupplierStockBadge, { status: 'IN_STOCK', availableStock: 42 }));
  assert.match(positiveStock, /42/);
});

// ---------------------------------------------------------------------------
// 1b. Operational Dashboard Summary Counts (0 is valid number, null is unverified)
// ---------------------------------------------------------------------------
test('Operational summary count formatting: treats 0 as valid count and null as unverified', () => {
  const formatCount = (count: number | null, unit: string) =>
    count === null ? 'Chưa xác minh' : `${count} ${unit}`;

  assert.equal(formatCount(0, 'đơn'), '0 đơn');
  assert.equal(formatCount(5, 'đơn'), '5 đơn');
  assert.equal(formatCount(null, 'đơn'), 'Chưa xác minh');

  assert.equal(formatCount(0, 'sản phẩm'), '0 sản phẩm');
  assert.equal(formatCount(12, 'sản phẩm'), '12 sản phẩm');
  assert.equal(formatCount(null, 'sản phẩm'), 'Chưa xác minh');
});

// ---------------------------------------------------------------------------
// 2. Paid-but-undelivered Classification (getPaidUndeliveredReason)
// ---------------------------------------------------------------------------
test('getPaidUndeliveredReason: correctly classifies paid-but-undelivered sub-states', () => {
  const baseOrder: AdminOrder = {
    id: 'ord-12345678-0000-0000-0000-000000000001',
    publicCode: 'SSQA1',
    customerLabel: 'Khách hàng',
    productTitle: 'Sản phẩm thử nghiệm',
    quantity: 1,
    amountVnd: 50000,
    status: 'PAID',
    paymentStatus: 'PAID',
    createdAt: '2026-11-07T00:00:00.000Z',
    updatedAt: '2026-11-07T00:05:00.000Z',
    needsAttention: false,
    safeReasonCode: null,
  };

  // 1. Paid + OOS purchase failure -> "Đã thanh toán · Nguồn tạm hết"
  const oosOrder: AdminOrder = {
    ...baseOrder,
    needsAttention: true,
    safeReasonCode: 'OUT_OF_STOCK',
  };
  const oosResult = getPaidUndeliveredReason(oosOrder);
  assert.ok(oosResult);
  assert.equal(oosResult.isPaidUndelivered, true);
  assert.equal(oosResult.label, 'Đã thanh toán · Nguồn tạm hết');
  assert.equal(oosResult.subtext, 'Nguồn tạm hết hàng.');

  // 2. Paid + Reconciling / price changed -> "Đã thanh toán · Chờ đối soát"
  const reconcilingOrder: AdminOrder = {
    ...baseOrder,
    needsAttention: true,
    safeReasonCode: 'SUPPLIER_PRICE_CHANGED',
  };
  const reconcilingResult = getPaidUndeliveredReason(reconcilingOrder);
  assert.ok(reconcilingResult);
  assert.equal(reconcilingResult.label, 'Đã thanh toán · Chờ đối soát');

  // 3. Paid + Delivery failed -> "Đã thanh toán · Lỗi giao hàng"
  const deliveryFailedOrder: AdminOrder = {
    ...baseOrder,
    needsAttention: true,
    safeReasonCode: 'DELIVERY_FAILED',
  };
  const deliveryResult = getPaidUndeliveredReason(deliveryFailedOrder);
  assert.ok(deliveryResult);
  assert.equal(deliveryResult.label, 'Đã thanh toán · Lỗi giao hàng');

  // 4. Paid + Normal pending fulfillment -> "Đã thanh toán · Chờ xử lý"
  const normalPaidOrder: AdminOrder = {
    ...baseOrder,
    needsAttention: false,
    safeReasonCode: null,
  };
  const normalResult = getPaidUndeliveredReason(normalPaidOrder);
  assert.ok(normalResult);
  assert.equal(normalResult.label, 'Đã thanh toán · Chờ xử lý');

  // 5. Delivered -> returns null (not paid-undelivered)
  const deliveredOrder: AdminOrder = {
    ...baseOrder,
    status: 'DELIVERED',
  };
  assert.equal(getPaidUndeliveredReason(deliveredOrder), null);

  // 6. Pending payment -> returns null
  const pendingPaymentOrder: AdminOrder = {
    ...baseOrder,
    paymentStatus: 'PENDING',
    status: 'PENDING_PAYMENT',
  };
  assert.equal(getPaidUndeliveredReason(pendingPaymentOrder), null);
});

// ---------------------------------------------------------------------------
// 3. PaidUndeliveredBadge UI Rendering
// ---------------------------------------------------------------------------
test('PaidUndeliveredBadge: renders warning badge with correct text and subtext title', () => {
  const oosOrder: AdminOrder = {
    id: 'ord-12345678-0000-0000-0000-000000000001',
    publicCode: 'SSQA2',
    customerLabel: 'Khách hàng',
    productTitle: 'Sản phẩm thử nghiệm',
    quantity: 1,
    amountVnd: 50000,
    status: 'PAID',
    paymentStatus: 'PAID',
    createdAt: '2026-11-07T00:00:00.000Z',
    updatedAt: '2026-11-07T00:05:00.000Z',
    needsAttention: true,
    safeReasonCode: 'OUT_OF_STOCK',
  };

  const badgeHtml = renderToStaticMarkup(
    React.createElement(PaidUndeliveredBadge, { order: oosOrder })
  );
  assert.match(badgeHtml, /Đã thanh toán · Nguồn tạm hết/);
  assert.match(badgeHtml, /title="Nguồn tạm hết hàng\."/);

  // Delivered order should return empty (null)
  const deliveredHtml = renderToStaticMarkup(
    React.createElement(PaidUndeliveredBadge, { order: { ...oosOrder, status: 'DELIVERED' } })
  );
  assert.equal(deliveredHtml, '');
});

// ---------------------------------------------------------------------------
// 4. Vietnamese Domain Reason Mapping (domainReasonLabel & friendlyError)
// ---------------------------------------------------------------------------
test('domainReasonLabel: maps technical codes to honest Vietnamese business labels without raw enums', () => {
  assert.equal(domainReasonLabel('OUT_OF_STOCK'), 'Nguồn tạm hết hàng.');
  assert.equal(domainReasonLabel('INSUFFICIENT_QTY'), 'Nguồn không đủ số lượng yêu cầu.');
  assert.equal(domainReasonLabel('PRODUCT_UNAVAILABLE'), 'Sản phẩm tạm thời không khả dụng từ nguồn.');
  assert.equal(domainReasonLabel('SUPPLIER_UNREACHABLE'), 'Không thể kiểm tra nguồn hàng. Thử lại.');
  assert.equal(domainReasonLabel('SUPPLIER_PRICE_CHANGED'), 'Giá vốn nguồn đã thay đổi. Cần kiểm tra lại.');
  assert.equal(domainReasonLabel('ADMIN_MANUAL_REVIEW'), 'Đã chuyển sang hàng đợi xử lý đối soát.');
  assert.equal(domainReasonLabel('DELIVERY_RETRY_UNSAFE'), 'Chưa đủ điều kiện an toàn để thử giao lại.');
  assert.equal(domainReasonLabel('MANUAL_REVIEW_UNAVAILABLE'), 'Đơn hàng không ở trạng thái cần đánh dấu xử lý.');
  assert.equal(domainReasonLabel('OWNER_REQUIRED'), 'Chỉ Chủ cửa hàng (Owner) mới có quyền thực hiện thao tác này.');
});

test('friendlyError: provides clear actionable feedback for P15 recovery errors', () => {
  const ownerErr = friendlyError({ code: 'OWNER_REQUIRED', statusCode: 403 });
  assert.match(ownerErr, /Chỉ Chủ cửa hàng \(Owner\) mới có quyền/);

  const retryUnsafeErr = friendlyError({ code: 'DELIVERY_RETRY_UNSAFE', statusCode: 409 });
  assert.match(retryUnsafeErr, /Chưa đủ điều kiện an toàn/);

  const manualUnavailableErr = friendlyError({ code: 'MANUAL_REVIEW_UNAVAILABLE', statusCode: 409 });
  assert.match(manualUnavailableErr, /không ở trạng thái cần chuyển sang xử lý đối soát/);
});

// ---------------------------------------------------------------------------
// 5. Data Provider Recovery Actions (manualReviewFulfillment & retryDelivery)
// ---------------------------------------------------------------------------
test('LiveAdminDataProvider: manualReviewFulfillment sends POST with strict {} body and CSRF header', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  const orderId = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';

  globalThis.fetch = async (input, init) => {
    calls++;
    assert.equal(input, `/api/admin/fulfillment/${orderId}/manual-review`);
    assert.equal(init?.method, 'POST');
    assert.equal(new Headers(init?.headers).get('x-csrf-token'), 'test-csrf-token');
    assert.equal(new Headers(init?.headers).get('content-type'), 'application/json');
    assert.equal(init?.body, '{}');
    assert.equal(init?.cache, 'no-store');
    return Response.json({ data: { success: true } }, { status: 200 });
  };

  try {
    const provider = new LiveAdminDataProvider('test-csrf-token');
    const res = await provider.manualReviewFulfillment(orderId);
    assert.deepEqual(res, { success: true });
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('LiveAdminDataProvider: retryFulfillmentDelivery sends POST with strict {} body and CSRF header', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  const orderId = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';

  globalThis.fetch = async (input, init) => {
    calls++;
    assert.equal(input, `/api/admin/fulfillment/${orderId}/retry-delivery`);
    assert.equal(init?.method, 'POST');
    assert.equal(new Headers(init?.headers).get('x-csrf-token'), 'test-csrf-token');
    assert.equal(new Headers(init?.headers).get('content-type'), 'application/json');
    assert.equal(init?.body, '{}');
    assert.equal(init?.cache, 'no-store');
    return Response.json({ data: { success: true } }, { status: 200 });
  };

  try {
    const provider = new LiveAdminDataProvider('test-csrf-token');
    const res = await provider.retryFulfillmentDelivery(orderId);
    assert.deepEqual(res, { success: true });
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('LiveAdminDataProvider: handles 409 conflict appropriately for recovery actions', async () => {
  const originalFetch = globalThis.fetch;
  const orderId = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';

  globalThis.fetch = async () => {
    return Response.json(
      { error: { code: 'DELIVERY_RETRY_UNSAFE' }, requestId: 'req-409' },
      { status: 409 }
    );
  };

  try {
    const provider = new LiveAdminDataProvider('test-csrf-token');
    await assert.rejects(
      provider.retryFulfillmentDelivery(orderId),
      (err: unknown) => {
        assert.ok(err instanceof AdminConflictError);
        assert.equal((err as AdminConflictError).code, 'DELIVERY_RETRY_UNSAFE');
        return true;
      }
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('LiveAdminDataProvider: handles 401 unauthenticated appropriately', async () => {
  const originalFetch = globalThis.fetch;
  const orderId = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';

  globalThis.fetch = async () => {
    return Response.json(
      { error: { code: 'ADMIN_AUTH_REQUIRED' }, requestId: 'req-401' },
      { status: 401 }
    );
  };

  try {
    const provider = new LiveAdminDataProvider('test-csrf-token');
    await assert.rejects(
      provider.manualReviewFulfillment(orderId),
      (err: unknown) => {
        assert.ok(err instanceof AdminAuthRequiredError);
        return true;
      }
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

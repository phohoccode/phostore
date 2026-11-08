import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  ResolutionStatusBadge,
  OverdueBadge,
  RefundStatusBadge,
} from '../src/components/StatusBadge';
import { OrderResolutionsTable } from '../src/components/OrderResolutionsTable';
import { LiveAdminDataProvider } from '../src/lib/admin-data-provider';
import { friendlyError, actionSuccess } from '../src/lib/admin-feedback';
import type { AdminOrderResolutionDto, OrderResolutionState } from '@sumistore/contracts';

// ---------------------------------------------------------------------------
// 1. ResolutionStatusBadge & OverdueBadge rendering
// ---------------------------------------------------------------------------
test('ResolutionStatusBadge: renders exact Vietnamese labels according to P17 contract', () => {
  const cases: Array<[OrderResolutionState, RegExp]> = [
    ['NEEDS_REVIEW', /Cần xử lý/],
    ['RECONCILING', /Đang đối soát/],
    ['SUPPLIER_UNKNOWN', /Đang đối soát/],
    ['REFUND_REQUESTED', /Yêu cầu hoàn tiền/],
    ['REFUND_REVIEW', /Đang xác minh hoàn/],
    ['REFUND_PENDING_CONFIRMATION', /Đang chờ xác nhận/],
    ['REFUNDED', /Đã hoàn tiền/],
    ['RESOLVED_DELIVERED', /Đã giao/],
    ['NONE', /Bình thường/],
  ];

  for (const [state, pattern] of cases) {
    const html = renderToStaticMarkup(React.createElement(ResolutionStatusBadge, { status: state }));
    assert.match(html, pattern, `Failed for resolution state: ${state}`);
    // CRITICAL: Must NEVER display "Chờ có hàng" or "Hết hàng"
    assert.doesNotMatch(html, /Chờ có hàng/i);
    assert.doesNotMatch(html, /Hết hàng/i);
  }
});

test('OverdueBadge: renders alert badge with 24h indicator', () => {
  const html = renderToStaticMarkup(React.createElement(OverdueBadge));
  assert.match(html, /Quá hạn 24h/);
});

test('RefundStatusBadge: renders correct status badges for refund request lifecycle', () => {
  const statuses = [
    { status: 'REQUESTED' as const, match: /Khách yêu cầu/ },
    { status: 'REVIEW' as const, match: /Đang xem xét/ },
    { status: 'PENDING_CONFIRMATION' as const, match: /Chờ xác nhận/ },
    { status: 'REFUNDED' as const, match: /Đã hoàn tiền/ },
    { status: 'REJECTED' as const, match: /Đã từ chối/ },
  ];

  for (const { status, match } of statuses) {
    const html = renderToStaticMarkup(React.createElement(RefundStatusBadge, { status }));
    assert.match(html, match);
  }
});

// ---------------------------------------------------------------------------
// 2. OrderResolutionsTable rendering
// ---------------------------------------------------------------------------
test('OrderResolutionsTable: renders empty state when no items needing attention', () => {
  const html = renderToStaticMarkup(
    React.createElement(OrderResolutionsTable, {
      items: [],
      isLoading: false,
      onSelectResolution: () => {},
    }),
  );
  assert.match(html, /Không có đơn cần xử lý/);
});

test('OrderResolutionsTable: renders resolution row with server-sourced data and badges without leaking secrets', () => {
  const fixture: AdminOrderResolutionDto = {
    orderId: '00000000-0000-4000-8000-000000000001',
    publicCode: 'SSREFUND01',
    productTitle: 'ChatGPT Plus 1 Month',
    quantity: 1,
    amountVnd: 50000,
    currency: 'VND',
    capturedAmountVnd: 50000,
    capturedCurrency: 'VND',
    paymentState: 'PAID',
    purchaseState: 'RECONCILING',
    fulfillmentState: 'NOT_READY',
    refundState: 'NONE',
    resolutionState: 'REFUND_REQUESTED',
    refundRequest: {
      id: 'ref-01',
      status: 'REQUESTED',
      amountVnd: 50000,
      createdAt: '2026-11-07T12:00:00.000Z',
      updatedAt: '2026-11-07T12:00:00.000Z',
    },
    canRequestRefund: false,
    canReview: true,
    canRecordRefund: false,
    canVerifyRefund: false,
    needsAttention: true,
    timeline: [],
    revision: 2,
    lastUpdatedAt: '2026-11-07T12:00:00.000Z',
    recoveryNotice: null,
    supplierEvidenceRedacted: { purchaseState: 'RECONCILING', attemptCount: 1 },
    stockFreshness: null,
    canRetryDelivery: false,
    slaDueAt: '2026-11-08T12:00:00.000Z',
    slaOverdue: true,
  };

  const html = renderToStaticMarkup(
    React.createElement(OrderResolutionsTable, {
      items: [fixture],
      isLoading: false,
      onSelectResolution: () => {},
    }),
  );

  assert.match(html, /SSREFUND01/);
  assert.match(html, /50\.000\s*₫/);
  assert.match(html, /Yêu cầu hoàn tiền/);
  assert.match(html, /Quá hạn 24h/);
  assert.match(html, /v2/);
  assert.match(html, /ChatGPT Plus 1 Month/);

  // Security checks: No telegram ID, secrets, raw supplier responses in DOM
  assert.doesNotMatch(html, /owner_telegram_snapshot/);
  assert.doesNotMatch(html, /supplier_key/);
  assert.doesNotMatch(html, /secret/i);
});

test('OrderResolutionsTable: does not turn an unverified capture into a paid amount', () => {
  const html = renderToStaticMarkup(
    React.createElement(OrderResolutionsTable, {
      items: [{
        orderId: '00000000-0000-4000-8000-000000000002',
        publicCode: 'SSUNKNOWN01',
        productTitle: null,
        quantity: 2,
        amountVnd: 50000,
        currency: 'VND',
        capturedAmountVnd: null,
        capturedCurrency: null,
        paymentState: 'PAID',
        purchaseState: 'RECONCILING',
        fulfillmentState: 'NOT_READY',
        refundState: 'NONE',
        resolutionState: 'RECONCILING',
        refundRequest: null,
        canRequestRefund: false,
        canReview: false,
        canRecordRefund: false,
        canVerifyRefund: false,
        needsAttention: true,
        timeline: [],
        revision: null,
        lastUpdatedAt: '2026-11-07T12:00:00.000Z',
        recoveryNotice: null,
        supplierEvidenceRedacted: null,
        stockFreshness: null,
        canRetryDelivery: false,
        slaDueAt: null,
        slaOverdue: false,
      }],
      isLoading: false,
      onSelectResolution: () => {},
    }),
  );
  assert.match(html, /Chưa xác minh/);
  assert.doesNotMatch(html, /50\.000/);
});

// ---------------------------------------------------------------------------
// 3. friendlyError & actionSuccess for P17
// ---------------------------------------------------------------------------
test('friendlyError: accurately translates P17 resolution and refund error codes', () => {
  assert.match(friendlyError({ code: 'REFUND_NOT_VERIFIED' }), /chưa cấu hình kênh ngân hàng tin cậy/);
  assert.match(friendlyError({ code: 'REFUND_VERIFICATION_FAILED' }), /Xác minh hoàn tiền với đối tác ngân hàng thất bại/);
  assert.match(friendlyError({ code: 'REVISION_CONFLICT' }), /Dữ liệu đã có thay đổi mới từ phiên khác/);
  assert.match(friendlyError({ code: 'REFUND_TRANSITION_CONFLICT' }), /Trạng thái đơn hàng không hợp lệ/);
  assert.match(friendlyError({ code: 'REFUND_EVIDENCE_REQUIRED' }), /Cần nhập đầy đủ mã tham chiếu giao dịch và mã băm SHA-256/);
  assert.match(friendlyError({ code: 'EVIDENCE_PAIR_REQUIRED' }), /Cần nhập đủ cả cặp mã tham chiếu và mã băm SHA-256/);
  assert.match(friendlyError({ code: 'REFUND_NOT_ELIGIBLE' }), /không đủ điều kiện xử lý hoàn tiền/);
  assert.match(friendlyError({ code: 'REFUND_OUTCOME_UNCERTAIN' }), /Kết quả mua nguồn hoặc giao hàng chưa xác định/);
  assert.match(friendlyError({ code: 'REFUND_DELIVERY_CONFLICT' }), /tiến trình giao hàng hoặc mua hàng đang xử lý/);
  assert.match(friendlyError({ code: 'OWNER_REQUIRED' }), /Chỉ Chủ cửa hàng \(Owner\)/);
});

test('actionSuccess: returns correct concise toast messages for P17 actions', () => {
  assert.equal(actionSuccess('resolutionReview').title, 'Đã tiếp nhận xem xét yêu cầu hoàn tiền');
  assert.equal(actionSuccess('resolutionPendingConfirmation').title, 'Đã ghi nhận chứng từ hoàn tiền');
  assert.equal(actionSuccess('resolutionRefunded').title, 'Đã xác minh và ghi nhận hoàn tiền thành công');
  assert.equal(actionSuccess('resolutionRejected').title, 'Đã từ chối yêu cầu hoàn tiền');
});

// ---------------------------------------------------------------------------
// 4. LiveAdminDataProvider P17 method integration
// ---------------------------------------------------------------------------
test('LiveAdminDataProvider: getOrderResolutions forwards correct query params', async () => {
  const originalFetch = globalThis.fetch;
  let requestedUrl = '';
  globalThis.fetch = async (input) => {
    requestedUrl = String(input);
    return new Response(
      JSON.stringify({
        data: { items: [], page: 2, limit: 10, total: 0 },
        requestId: 'req-test',
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  };

  try {
    const provider = new LiveAdminDataProvider('test-csrf');
    const res = await provider.getOrderResolutions({
      status: 'REFUND_REQUESTED',
      page: 2,
      limit: 10,
      overdue: true,
    });

    assert.equal(res.page, 2);
    assert.equal(res.limit, 10);
    assert.equal(res.total, 0);

    const parsed = new URL(requestedUrl, 'http://localhost');
    assert.equal(parsed.pathname, '/api/admin/order-resolutions');
    assert.equal(parsed.searchParams.get('status'), 'REFUND_REQUESTED');
    assert.equal(parsed.searchParams.get('page'), '2');
    assert.equal(parsed.searchParams.get('limit'), '10');
    assert.equal(parsed.searchParams.get('overdue'), 'true');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('LiveAdminDataProvider: updateOrderResolution sends POST with action, revision, evidence and CSRF header', async () => {
  const originalFetch = globalThis.fetch;
  let requestedUrl = '';
  let requestedMethod = '';
  let requestedCsrfHeader: string | null = null;
  let requestedBody: any = null;

  globalThis.fetch = async (input, init) => {
    requestedUrl = String(input);
    requestedMethod = init?.method || '';
    const headers = new Headers(init?.headers);
    requestedCsrfHeader = headers.get('x-csrf-token');
    requestedBody = init?.body ? JSON.parse(String(init.body)) : null;

    return new Response(
      JSON.stringify({
        data: {
          orderId: '00000000-0000-4000-8000-000000000001',
          resolutionState: 'REFUND_PENDING_CONFIRMATION',
          revision: 2,
        },
        requestId: 'req-mutation',
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  };

  try {
    const provider = new LiveAdminDataProvider('my-secret-csrf');
    const res = await provider.updateOrderResolution(
      '00000000-0000-4000-8000-000000000001',
      'PENDING_CONFIRMATION',
      {
        revision: 1,
        reference: 'FT987654321',
        hash: 'a'.repeat(64),
      },
    );

    assert.equal(res.resolutionState, 'REFUND_PENDING_CONFIRMATION');
    assert.equal(requestedMethod, 'POST');
    assert.equal(requestedCsrfHeader, 'my-secret-csrf');

    const parsed = new URL(requestedUrl, 'http://localhost');
    assert.equal(
      parsed.pathname,
      '/api/admin/order-resolutions/00000000-0000-4000-8000-000000000001/PENDING_CONFIRMATION',
    );
    assert.equal(requestedBody.revision, 1);
    assert.equal(requestedBody.reference, 'FT987654321');
    assert.equal(requestedBody.hash, 'a'.repeat(64));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

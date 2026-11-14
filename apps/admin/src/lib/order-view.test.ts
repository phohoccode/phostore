import assert from 'node:assert/strict';
import { test } from 'node:test';
import type {
  AdminOrderDetail,
  AdminPaymentDetail,
  FulfillmentDetail,
  PaymentMetrics,
} from '@sumistore/contracts';
import {
  fulfillmentView,
  getPaidUndeliveredReason,
  mapPaymentsSummary,
  orderView,
  paymentView,
} from './order-view';
import { getFulfillmentActionAvailability } from './fulfillment-actions';
import {
  formatOrderPaymentStateLabel,
  formatRecoveryNoticeEventLabel,
  formatRecoveryNoticeStateLabel,
  getOrderFulfillmentStageMeta,
  getOrderPaymentStageMeta,
  getOrderPurchaseStageMeta,
} from './formatters';

test('mapPaymentsSummary preserves exact integer counts and amounts without dropping reviewCount', () => {
  const metrics: PaymentMetrics = {
    currency: 'VND',
    totalCount: 18,
    pendingCount: 3,
    pendingAmountVnd: 450000,
    paidCount: 10,
    paidAmountVnd: 1500000,
    expiredCount: 2,
    canceledCount: 1,
    failedCount: 2,
    reviewCount: 4,
    mode: 'TEST',
  };

  assert.deepEqual(mapPaymentsSummary(metrics), {
    totalCount: 18,
    pendingCount: 3,
    paidCount: 10,
    expiredCount: 2,
    canceledCount: 1,
    failedCount: 2,
    reviewCount: 4,
    totalCollectedVnd: 1500000,
    pendingAmountVnd: 450000,
  });

  const zeroMetrics: PaymentMetrics = {
    currency: 'VND',
    totalCount: 0,
    pendingCount: 0,
    pendingAmountVnd: 0,
    paidCount: 0,
    paidAmountVnd: 0,
    expiredCount: 0,
    canceledCount: 0,
    failedCount: 0,
    reviewCount: 0,
    mode: 'LIVE',
  };

  assert.equal(mapPaymentsSummary(zeroMetrics).reviewCount, 0);
  assert.equal(mapPaymentsSummary(zeroMetrics).pendingCount, 0);
});

test('paymentView maps real payOS fields, null redactions, and sorts events chronologically', () => {
  const detail: AdminPaymentDetail = {
    id: 'pay-1',
    orderId: '11111111-1111-4111-8111-111111111111',
    publicCode: 'SS-PAY-1',
    amountVnd: 120000,
    unitPriceVnd: 120000,
    quantity: 1,
    title: 'Goi ChatGPT Plus',
    status: 'PAYMENT_REVIEW',
    mode: 'LIVE',
    policy: 'NONE',
    salesChannel: 'TELEGRAM_QR',
    createdAt: '2026-11-10T01:00:00.000Z',
    updatedAt: '2026-11-10T02:00:00.000Z',
    expiresAt: '2026-11-10T01:15:00.000Z',
    paidAt: null,
    payosOrderCode: 900123,
    payosPaymentLinkId: 'plink_real_abc',
    safeTransactionRef: 'tx_1a2b3c4d5e6f',
    customerRef: 'cust-1',
    customerDisplay: null,
    customerIdMasked: null,
    signatureVerified: true,
    idempotentProcessed: true,
    reconciliationReason: 'AMOUNT_MISMATCH',
    refundState: 'NONE',
    needsReview: true,
    purchaseBlocked: true,
    events: [
      {
        id: 'ev-2',
        kind: 'AMOUNT_MISMATCH',
        previousStatus: 'PENDING',
        nextStatus: 'PAYMENT_REVIEW',
        referenceHash: 'hash_2',
        createdAt: '2026-11-10T01:05:00.000Z',
      },
      {
        id: 'ev-1',
        kind: 'PAYMENT_LINK_CREATED',
        previousStatus: null,
        nextStatus: 'PENDING',
        referenceHash: null,
        createdAt: '2026-11-10T01:00:05.000Z',
      },
    ],
  };

  const view = paymentView(detail);
  assert.equal(view.orderId, '11111111-1111-4111-8111-111111111111');
  assert.equal(view.payosOrderCode, 900123);
  assert.equal(view.payosPaymentLinkId, 'plink_real_abc');
  assert.equal(view.safeTransactionRef, 'tx_1a2b3c4d5e6f');
  assert.equal(view.signatureVerified, true);
  assert.equal(view.idempotentProcessed, true);
  assert.equal(view.customerTg, null);
  assert.equal(view.customerIdMasked, null);
  assert.equal(view.reconciliationReason, 'AMOUNT_MISMATCH');
  assert.equal(view.timeline.length, 2);
  // Oldest event first
  assert.equal(view.timeline[0]?.id, 'ev-1');
  assert.equal(view.timeline[1]?.id, 'ev-2');
  assert.equal(view.timeline[1]?.status, 'failed');
  assert.ok(view.timeline[1]?.note);
});

test('fulfillmentView preserves DELIVERY_UNCERTAIN, guidance, real amount, and timeline order', () => {
  const detail: FulfillmentDetail = {
    orderId: '22222222-2222-4222-8222-222222222222',
    publicCode: 'SS-FUL-1',
    productTitle: 'Adobe Pro',
    quantity: 2,
    amountVnd: 250000,
    customerRef: 'cust-2',
    customerDisplay: 'Anh Tuan (@tuan)',
    customerIdMasked: '12****89',
    paymentStatus: 'PAID',
    purchaseStatus: 'DELIVERY_UNCERTAIN',
    mode: 'LIVE',
    needsAttention: true,
    safeReasonCode: 'TRANSPORT_UNKNOWN',
    safeReasonMessage: 'Không xác nhận được phản hồi Telegram sau khi gửi.',
    decisionGuidance: 'DELIVERY_UNCERTAIN_VERIFY_FIRST',
    supplierOrderRefRedacted: 'sup_***99',
    purchaseAttemptCount: 1,
    deliveryAttemptCount: 1,
    createdAt: '2026-11-10T01:00:00.000Z',
    updatedAt: '2026-11-10T01:10:00.000Z',
    deliveredAt: null,
    refundState: 'NONE',
    reconciliationCaseStatus: 'OPEN',
    allowedActions: {
      canRetryDelivery: false,
      canManualReview: true,
    },
    secretsRedacted: true,
    events: [
      {
        id: 'fe-2',
        kind: 'DELIVERY_UNCERTAIN',
        previousState: 'DELIVERING',
        nextState: 'DELIVERY_UNCERTAIN',
        reasonCode: 'TRANSPORT_UNKNOWN',
        referenceHash: null,
        createdAt: '2026-11-10T01:10:00.000Z',
      },
      {
        id: 'fe-1',
        kind: 'PURCHASE_SUCCEEDED',
        previousState: 'PURCHASING',
        nextState: 'PURCHASED',
        reasonCode: null,
        referenceHash: 'sup_***99',
        createdAt: '2026-11-10T01:02:00.000Z',
      },
    ],
  };

  const view = fulfillmentView(detail);
  assert.equal(view.amountVnd, 250000);
  assert.equal(view.deliveryState, 'DELIVERY_UNCERTAIN');
  assert.equal(view.attempts, 2);
  assert.equal(view.allowedActions?.canRetryDelivery, false);
  assert.equal(view.allowedActions?.canManualReview, true);
  assert.equal(view.decisionGuidance, 'DELIVERY_UNCERTAIN_VERIFY_FIRST');
  assert.equal(view.timeline[0]?.id, 'fe-1');
  assert.equal(view.timeline[1]?.id, 'fe-2');
  assert.equal(view.timeline[1]?.status, 'current');
});

test('orderView maps catalog storeProductId, deliveredAt, safePaymentRef, and allowedActions', () => {
  const detail: AdminOrderDetail = {
    id: '33333333-3333-4333-8333-333333333333',
    publicCode: 'SS-ORD-3',
    storeProductId: '44444444-4444-4444-8444-444444444444',
    productTitle: 'Cursor Pro',
    quantity: 1,
    amountVnd: 199000,
    channel: 'TELEGRAM_QR',
    mode: 'LIVE',
    paymentStatus: 'PAID',
    purchaseStatus: 'PURCHASED',
    fulfillmentState: 'DELIVERED',
    deliveryState: 'DELIVERED',
    orderState: 'DELIVERED',
    refundState: 'NONE',
    needsAttention: false,
    customerRef: 'cust-3',
    customerDisplay: 'Khách hàng #33333333',
    customerIdMasked: null,
    createdAt: '2026-11-10T01:00:00.000Z',
    paidAt: '2026-11-10T01:02:00.000Z',
    updatedAt: '2026-11-10T01:05:00.000Z',
    deliveredAt: '2026-11-10T01:04:30.000Z',
    paymentId: 'pay-3',
    paymentIntentId: 'intent-3',
    payosOrderCode: 778899,
    safePaymentRef: 'tx_998877665544',
    safeReasonCode: null,
    allowedActions: {
      canRetryDelivery: false,
      canManualReview: false,
    },
    timeline: [],
  };

  const view = orderView(detail);
  assert.equal(view.storeProductId, '44444444-4444-4444-8444-444444444444');
  assert.equal(view.payosOrderCode, 778899);
  assert.equal(view.safePaymentRef, 'tx_998877665544');
  assert.equal(view.deliveredAt, '2026-11-10T01:04:30.000Z');
  assert.equal(view.customerTgId, null);
  assert.equal(view.customerLabel, 'Khách hàng #33333333');
  assert.equal(view.paidAt, '2026-11-10T01:02:00.000Z');
  assert.equal(view.channel, 'TELEGRAM_QR');
  assert.deepEqual(view.allowedActions, {
    canRetryDelivery: false,
    canManualReview: false,
  });
});

test('orderView maps WEBSITE channel and handles null paidAt without defaulting to createdAt', () => {
  const webOrder: AdminOrderDetail = {
    id: '55555555-5555-4555-8555-555555555555',
    publicCode: 'WEB-ORD-1',
    storeProductId: '66666666-6666-4666-8666-666666666666',
    productTitle: 'CapCut Pro 1 Year',
    quantity: 1,
    amountVnd: 250000,
    channel: 'WEBSITE',
    mode: 'LIVE',
    paymentStatus: 'PENDING',
    purchaseStatus: 'NOT_STARTED',
    fulfillmentState: 'NOT_STARTED',
    deliveryState: 'NOT_STARTED',
    orderState: 'PENDING_PAYMENT',
    refundState: 'NONE',
    needsAttention: false,
    customerRef: 'web-user-1',
    customerDisplay: 'khachhang@gmail.com',
    customerIdMasked: null,
    createdAt: '2026-11-14T08:00:00.000Z',
    paidAt: null,
    updatedAt: '2026-11-14T08:00:00.000Z',
    deliveredAt: null,
    paymentId: null,
    paymentIntentId: null,
    payosOrderCode: null,
    safePaymentRef: null,
    safeReasonCode: null,
    allowedActions: {
      canRetryDelivery: false,
      canManualReview: false,
    },
    timeline: [],
  };

  const view = orderView(webOrder);
  assert.equal(view.channel, 'WEBSITE');
  assert.equal(view.paymentChannel, 'payOS VietQR (Web)');
  assert.equal(view.paidAt, null);
  assert.notEqual(view.paidAt, view.createdAt);
  assert.equal(view.customerLabel, 'khachhang@gmail.com');
});

test('getFulfillmentActionAvailability enforces OWNER role and canonical allowedActions', () => {
  assert.deepEqual(
    getFulfillmentActionAvailability(
      { allowedActions: { canRetryDelivery: true, canManualReview: true } },
      'ADMIN',
    ),
    { canRetryDelivery: false, canManualReview: false },
  );

  assert.deepEqual(
    getFulfillmentActionAvailability(
      { allowedActions: { canRetryDelivery: false, canManualReview: true } },
      'OWNER',
    ),
    { canRetryDelivery: false, canManualReview: true },
  );

  assert.deepEqual(
    getFulfillmentActionAvailability(
      { allowedActions: { canRetryDelivery: true, canManualReview: false } },
      'OWNER',
    ),
    { canRetryDelivery: true, canManualReview: false },
  );
});

test('getPaidUndeliveredReason flags paid-not-delivered edge states and ignores delivered orders', () => {
  assert.equal(
    getPaidUndeliveredReason({ paymentStatus: 'PAID', status: 'DELIVERED', deliveryState: 'DELIVERED' }),
    null,
  );

  const uncertain = getPaidUndeliveredReason({
    paymentStatus: 'PAID',
    status: 'DELIVERY_UNCERTAIN',
    deliveryState: 'DELIVERY_UNCERTAIN',
  });
  assert.ok(uncertain?.isPaidUndelivered);
  assert.match(uncertain.label, /Giao bất định/);

  const oos = getPaidUndeliveredReason({
    paymentStatus: 'PAID',
    status: 'PURCHASE_FAILED',
    purchaseState: 'PURCHASE_FAILED',
    safeReasonCode: 'SUPPLIER_CONFIRMED_OUT_OF_STOCK',
  });
  assert.ok(oos?.isPaidUndelivered);
  assert.match(oos.label, /tạm hết/);
});

test('order stage & recovery mappers never expose raw backend enum codes', () => {
  const rawPaymentStates = [
    'PAID',
    'PENDING_PAYMENT',
    'PAYMENT_CANCELING',
    'PAYMENT_CANCELED',
    'PAYMENT_EXPIRED',
    'PAYMENT_MISMATCH',
    'PAYMENT_RECONCILING',
    'UNKNOWN_CODE_XYZ',
  ];
  for (const state of rawPaymentStates) {
    const meta = getOrderPaymentStageMeta(state);
    assert.notEqual(meta.label, state);
    assert.ok(meta.label.length > 0);
    assert.equal(formatOrderPaymentStateLabel(state), meta.label);
  }
  assert.equal(getOrderPaymentStageMeta('PAYMENT_RECONCILING').label, 'Đang đối soát thanh toán');
  assert.match(getOrderPaymentStageMeta('PAYMENT_RECONCILING').dotClass, /amber/);
  assert.equal(getOrderPaymentStageMeta('UNKNOWN_CODE_XYZ').label, 'Chưa xác định');

  const rawPurchaseStates = [
    'NOT_QUEUED',
    'NOT_STARTED',
    'QUEUED',
    'PURCHASING',
    'RECONCILING',
    'PURCHASE_FAILED',
    'PURCHASED',
    'CONFIRMED',
    'UNKNOWN_CODE_XYZ',
  ];
  for (const state of rawPurchaseStates) {
    const meta = getOrderPurchaseStageMeta(state);
    assert.notEqual(meta.label, state);
    assert.ok(meta.label.length > 0);
  }
  assert.equal(getOrderPurchaseStageMeta('NOT_QUEUED').label, 'Chưa mua nguồn');
  assert.equal(getOrderPurchaseStageMeta('PURCHASING').label, 'Đang mua nguồn');
  assert.equal(getOrderPurchaseStageMeta('RECONCILING').label, 'Cần đối soát nguồn');

  const rawFulfillmentStates = [
    'NOT_READY',
    'NOT_STARTED',
    'READY',
    'READY_TO_DELIVER',
    'DELIVERING',
    'DELIVERED',
    'DELIVERY_FAILED',
    'DELIVERY_UNCERTAIN',
    'UNKNOWN_CODE_XYZ',
  ];
  for (const state of rawFulfillmentStates) {
    const meta = getOrderFulfillmentStageMeta(state);
    assert.notEqual(meta.label, state);
    assert.ok(meta.label.length > 0);
  }
  assert.equal(getOrderFulfillmentStageMeta('NOT_READY').label, 'Chưa giao');
  assert.equal(getOrderFulfillmentStageMeta('READY_TO_DELIVER').label, 'Sẵn sàng giao');
  assert.equal(getOrderFulfillmentStageMeta('DELIVERY_UNCERTAIN').label, 'Gửi bất định');

  for (const ev of ['PAID_RECOVERY', 'P17_REFUND_REQUESTED', 'P17_REFUND_REVIEW', 'UNKNOWN_EVENT']) {
    const label = formatRecoveryNoticeEventLabel(ev);
    assert.notEqual(label, ev);
  }
  for (const st of ['PENDING', 'SENDING', 'SENT', 'FAILED', 'UNKNOWN', 'CUSTOM_RAW']) {
    const label = formatRecoveryNoticeStateLabel(st);
    assert.notEqual(label, st);
  }
});

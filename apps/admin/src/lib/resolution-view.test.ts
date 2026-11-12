import assert from 'node:assert/strict';
import test from 'node:test';
import type { AdminOrderResolutionDto, RefundAdminAction, RefundActionCapability } from '@sumistore/contracts';
import {
  computeSha256HexFromBytes,
  computeSha256HexFromText,
  deriveResolutionActionPlan,
  formatResolutionMutationError,
  getRefundRequestStatusPresentation,
  isValidSha256Hex,
  validateManualRefundInput,
  validateReconcileInput,
  validateRejectReason,
} from './resolution-view';

function makeActions(
  overrides: Partial<Record<RefundAdminAction, Partial<RefundActionCapability>>> = {},
): Record<RefundAdminAction, RefundActionCapability> {
  const base: Record<RefundAdminAction, RefundActionCapability> = {
    REVIEW: { enabled: false, reason: 'REFUND_REVIEW_NOT_AVAILABLE', requiresConfirmation: false, requiredFields: ['revision'] },
    RECONCILE: { enabled: false, reason: 'REFUND_NOT_ELIGIBLE', requiresConfirmation: false, requiredFields: ['revision', 'reason', 'reference', 'hash'] },
    PENDING_CONFIRMATION: { enabled: false, reason: 'REFUND_NOT_ELIGIBLE', requiresConfirmation: false, requiredFields: ['revision', 'reference', 'hash'] },
    RECORD_MANUAL_REFUND: { enabled: false, reason: 'REFUND_NOT_ELIGIBLE', requiresConfirmation: true, requiredFields: ['revision', 'amountVnd', 'method', 'transferredAt', 'reference', 'hash', 'reason', 'confirmedTransferred'] },
    REFUNDED: { enabled: false, reason: 'REFUND_PROVIDER_UNVERIFIED', requiresConfirmation: true, requiredFields: ['revision'] },
    REJECTED: { enabled: false, reason: 'REFUND_REJECT_NOT_AVAILABLE', requiresConfirmation: true, requiredFields: ['revision', 'reason'] },
  };
  for (const key of Object.keys(overrides) as RefundAdminAction[]) {
    base[key] = { ...base[key], ...overrides[key] };
  }
  return base;
}

function makeResolution(overrides: Partial<AdminOrderResolutionDto> = {}): AdminOrderResolutionDto {
  return {
    orderId: '11111111-1111-4111-8111-111111111111',
    publicCode: 'ORD-2000',
    productTitle: 'Test Product',
    quantity: 1,
    amountVnd: 2000,
    currency: 'VND',
    capturedAmountVnd: 2000,
    capturedCurrency: 'VND',
    paymentState: 'PAID',
    purchaseState: 'RECONCILING',
    fulfillmentState: 'NOT_STARTED',
    refundState: 'NONE',
    resolutionState: 'REFUND_REVIEW',
    refundRequest: {
      id: 'req-1',
      status: 'REVIEW',
      amountVnd: 2000,
      rejectionReason: null,
      createdAt: '2026-11-12T00:00:00.000Z',
      updatedAt: '2026-11-12T00:01:00.000Z',
    },
    canRequestRefund: false,
    canReview: false,
    canRecordRefund: false,
    canVerifyRefund: false,
    refundActions: makeActions(),
    nextStep: 'RECONCILE_SUPPLIER',
    refundEvidence: {
      manualTransferRecorded: false,
      providerVerificationAvailable: false,
      supplierLookupSupported: false,
    },
    needsAttention: true,
    timeline: [],
    revision: 2,
    lastUpdatedAt: '2026-11-12T00:01:00.000Z',
    recoveryNotice: null,
    supplierEvidenceRedacted: { purchaseState: 'RECONCILING', attemptCount: 1 },
    stockFreshness: null,
    canRetryDelivery: false,
    allowedActions: { canRetryDelivery: false, canManualReview: false },
    slaDueAt: null,
    slaOverdue: false,
    ...overrides,
  };
}

test('Scenario 1: REQUESTED case prioritizes REVIEW as primary CTA for OWNER', () => {
  const dto = makeResolution({
    purchaseState: 'PURCHASE_FAILED',
    resolutionState: 'REFUND_REQUESTED',
    refundRequest: { id: 'r1', status: 'REQUESTED', amountVnd: 2000, rejectionReason: null, createdAt: '2026-11-12T00:00:00.000Z', updatedAt: '2026-11-12T00:00:00.000Z' },
    canReview: true,
    nextStep: 'REVIEW',
    refundActions: makeActions({
      REVIEW: { enabled: true, reason: null },
      REJECTED: { enabled: true, reason: null },
    }),
  });
  const plan = deriveResolutionActionPlan(dto, 'OWNER');
  assert.equal(plan.primaryAction, 'REVIEW');
  assert.deepEqual(plan.secondaryActions, ['REJECTED']);
  assert.equal(getRefundRequestStatusPresentation(dto)?.label, 'Chờ tiếp nhận');
});

test('Scenario 2: Screenshot case (PAID + RECONCILING + REVIEW) surfaces RECONCILE as primary CTA and explains manual refund block', () => {
  const dto = makeResolution({
    refundActions: makeActions({
      RECONCILE: { enabled: true, reason: null },
      RECORD_MANUAL_REFUND: { enabled: false, reason: 'REFUND_SUPPLIER_UNCERTAIN' },
      REJECTED: { enabled: true, reason: null },
    }),
  });
  const plan = deriveResolutionActionPlan(dto, 'OWNER');
  assert.equal(plan.contractAvailable, true);
  assert.equal(plan.supplierAmbiguous, true);
  assert.equal(plan.primaryAction, 'RECONCILE');
  assert.deepEqual(plan.secondaryActions, ['REJECTED']);
  assert.ok(!plan.secondaryActions.includes('RECORD_MANUAL_REFUND'));
  assert.match(plan.blockedExplanation ?? '', /đối soát nguồn trước/);
  assert.equal(getRefundRequestStatusPresentation(dto)?.label, 'Chờ đối soát nguồn');
});

test('Scenario 3: Eligible REVIEW case surfaces RECORD_MANUAL_REFUND primary + RECONCILE & REJECTED secondary', () => {
  const dto = makeResolution({
    purchaseState: 'PURCHASE_FAILED',
    canRecordRefund: true,
    nextStep: 'RECORD_MANUAL_REFUND',
    refundActions: makeActions({
      RECONCILE: { enabled: true, reason: null },
      RECORD_MANUAL_REFUND: { enabled: true, reason: null },
      REJECTED: { enabled: true, reason: null },
    }),
  });
  const plan = deriveResolutionActionPlan(dto, 'OWNER');
  assert.equal(plan.primaryAction, 'RECORD_MANUAL_REFUND');
  assert.deepEqual(plan.secondaryActions, ['RECONCILE', 'REJECTED']);
  assert.equal(getRefundRequestStatusPresentation(dto)?.label, 'Đang xem xét');
});

test('Scenario 4 & 5: PENDING_CONFIRMATION shows frozen note if unrecorded, or blocked verifier notice when recorded', () => {
  const legacyPending = makeResolution({
    purchaseState: 'PURCHASE_FAILED',
    refundState: 'REFUND_PENDING',
    resolutionState: 'REFUND_PENDING_CONFIRMATION',
    refundRequest: { id: 'r1', status: 'PENDING_CONFIRMATION', amountVnd: 2000, rejectionReason: null, createdAt: '2026-11-12T00:00:00.000Z', updatedAt: '2026-11-12T00:00:00.000Z' },
    nextStep: 'WAIT_PROVIDER_VERIFICATION',
    refundActions: makeActions({
      RECORD_MANUAL_REFUND: { enabled: true, reason: null },
      REFUNDED: { enabled: false, reason: 'REFUND_PROVIDER_UNVERIFIED' },
    }),
  });
  const legacyPlan = deriveResolutionActionPlan(legacyPending, 'OWNER');
  assert.equal(legacyPlan.primaryAction, 'RECORD_MANUAL_REFUND');
  assert.match(legacyPlan.manualTransferFrozenNote ?? '', /SHA-256 đã khóa/);

  const recordedPending = makeResolution({
    ...legacyPending,
    refundEvidence: { manualTransferRecorded: true, providerVerificationAvailable: false, supplierLookupSupported: false },
    refundActions: makeActions({
      REFUNDED: { enabled: false, reason: 'REFUND_PROVIDER_UNVERIFIED' },
    }),
  });
  const recordedPlan = deriveResolutionActionPlan(recordedPending, 'OWNER');
  assert.equal(recordedPlan.primaryAction, null);
  assert.match(recordedPlan.blockedExplanation ?? '', /Chưa cấu hình kênh xác minh/);
});

test('Scenario 6, 7, 8 & 9: Terminal states, Retry Delivery, Non-Owner RBAC, and missing refundActions fallback', () => {
  const refunded = makeResolution({
    resolutionState: 'REFUNDED',
    refundState: 'REFUNDED',
    needsAttention: false,
    refundRequest: { id: 'r1', status: 'REFUNDED', amountVnd: 2000, rejectionReason: null, createdAt: '2026-11-12T00:00:00.000Z', updatedAt: '2026-11-12T00:00:00.000Z' },
  });
  assert.equal(deriveResolutionActionPlan(refunded, 'OWNER').primaryAction, null);
  assert.equal(getRefundRequestStatusPresentation(refunded)?.label, 'Đã hoàn');

  const rejected = makeResolution({
    resolutionState: 'NEEDS_REVIEW',
    refundRequest: { id: 'r1', status: 'REJECTED', amountVnd: 2000, rejectionReason: 'Đã giao qua link', createdAt: '2026-11-12T00:00:00.000Z', updatedAt: '2026-11-12T00:00:00.000Z' },
  });
  assert.equal(deriveResolutionActionPlan(rejected, 'OWNER').primaryAction, null);
  assert.equal(getRefundRequestStatusPresentation(rejected)?.label, 'Đã từ chối');

  const retryCase = makeResolution({
    purchaseState: 'CONFIRMED',
    fulfillmentState: 'DELIVERY_FAILED',
    allowedActions: { canRetryDelivery: true, canManualReview: false },
    refundActions: makeActions({ RECONCILE: { enabled: true, reason: null } }),
  });
  const retryPlan = deriveResolutionActionPlan(retryCase, 'OWNER');
  assert.ok(retryPlan.secondaryActions.includes('RETRY_DELIVERY'));

  const viewerPlan = deriveResolutionActionPlan(
    makeResolution({ refundActions: makeActions({ RECONCILE: { enabled: true, reason: null } }) }),
    'ADMIN',
  );
  assert.equal(viewerPlan.isOwner, false);
  assert.equal(viewerPlan.primaryAction, null);
  assert.match(viewerPlan.blockedExplanation ?? '', /Owner/);

  const legacyBackend = makeResolution({ refundActions: undefined });
  assert.equal(deriveResolutionActionPlan(legacyBackend, 'OWNER').contractAvailable, false);
});

test('Mutation error formatting handles 409 REVISION_CONFLICT, 403 OWNER_REQUIRED, and timeout uncertainty', () => {
  const conflict = formatResolutionMutationError({ error: { code: 'REVISION_CONFLICT' }, statusCode: 409 }, 'RECONCILE');
  assert.equal(conflict.message, 'Trạng thái đơn đã thay đổi. Tải lại để tiếp tục.');
  assert.equal(conflict.shouldRefresh, true);

  const forbidden = formatResolutionMutationError({ error: { code: 'OWNER_REQUIRED' }, statusCode: 403 }, 'REJECTED');
  assert.match(forbidden.message, /Owner/);
  assert.equal(forbidden.shouldRefresh, false);

  const timeout = formatResolutionMutationError(new DOMException('Timeout', 'TimeoutError'), 'RECORD_MANUAL_REFUND');
  assert.equal(timeout.message, 'Chưa xác nhận được kết quả. Kiểm tra trạng thái trước khi thao tác lại.');
  assert.equal(timeout.uncertainOutcome, true);
  assert.equal(timeout.shouldRefresh, true);
});

test('Client pre-submit validators enforce SHA-256, safe operator text, exact VND, and past timestamps', () => {
  assert.ok(validateReconcileInput({ reason: 'ok', reference: 'REF-1', hash: 'a'.repeat(64) }) !== null); // < 3 chars
  assert.ok(validateReconcileInput({ reason: 'Đã đối soát', reference: 'REF-1', hash: 'xyz' }) !== null);
  assert.equal(validateReconcileInput({ reason: 'Đã đối soát xong', reference: 'REF-1', hash: 'a'.repeat(64) }), null);

  assert.ok(validateRejectReason('<b>xss</b>') !== null);
  assert.equal(validateRejectReason('Đơn hàng đã được giao thành công trước đó.'), null);

  const future = new Date(Date.now() + 3600_000).toISOString();
  const past = new Date(Date.now() - 60_000).toISOString();
  assert.ok(
    validateManualRefundInput({
      amountVndRaw: '1000',
      expectedAmountVnd: 2000,
      reference: 'FT123',
      hash: 'b'.repeat(64),
      transferredAt: past,
      reason: 'Đã chuyển lại đúng số tiền',
      confirmedTransferred: true,
    }) !== null,
  );
  assert.ok(
    validateManualRefundInput({
      amountVndRaw: '2000',
      expectedAmountVnd: 2000,
      reference: 'FT123',
      hash: 'b'.repeat(64),
      transferredAt: future,
      reason: 'Đã chuyển lại đúng số tiền',
      confirmedTransferred: true,
    }) !== null,
  );
  assert.equal(
    validateManualRefundInput({
      amountVndRaw: '2000',
      expectedAmountVnd: 2000,
      reference: 'FT123',
      hash: 'b'.repeat(64),
      transferredAt: past,
      reason: 'Đã chuyển lại đúng số tiền qua Vietcombank',
      confirmedTransferred: true,
    }),
    null,
  );
});

test('Local Web Crypto SHA-256 helpers compute standard 64-char hex digests for bytes and text', async () => {
  const abcDigest = await computeSha256HexFromText('abc');
  assert.equal(abcDigest, 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(isValidSha256Hex(abcDigest), true);

  const bytesDigest = await computeSha256HexFromBytes(new Uint8Array([0x61, 0x62, 0x63]));
  assert.equal(bytesDigest, abcDigest);
});

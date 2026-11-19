import type { QueryResultRow } from 'pg';
import type {
  AdminOrderResolutionDto,
  RefundAdminAction,
  RefundAdminActionInput,
  RefundActionCapability,
} from '@sumistore/contracts';

export function resolutionDto(
  row: QueryResultRow,
  verifierAvailable = false,
): AdminOrderResolutionDto {
  const amount = Number(row.total_snapshot_vnd);
  const canReview =
    row.refund_status === 'REQUESTED' &&
    row.payment_state === 'PAID' &&
    row.fulfillment_state !== 'DELIVERED' &&
    row.refund_state === 'NONE';
  const supplierUncertain =
    ['PURCHASING', 'RECONCILING', 'PURCHASED'].includes(String(row.purchase_state)) ||
    Boolean(row.supplier_refund_conflict);
  const canRecordRefund =
    row.refund_status === 'REVIEW' &&
    row.payment_state === 'PAID' &&
    row.refund_state === 'NONE' &&
    row.captured_amount_vnd != null &&
    String(row.captured_amount_vnd) === String(row.refund_amount_vnd) &&
    !supplierUncertain &&
    !['DELIVERING', 'DELIVERY_UNCERTAIN', 'DELIVERED'].includes(row.fulfillment_state) &&
    !row.refund_dispatch_conflict;
  const canVerifyRefund = Boolean(
    verifierAvailable &&
    row.refund_status === 'PENDING_CONFIRMATION' &&
    row.refund_state === 'REFUND_PENDING',
  );
  const canRecordManual =
    canRecordRefund ||
    (row.refund_status === 'PENDING_CONFIRMATION' &&
      row.refund_state === 'REFUND_PENDING' &&
      !row.manual_refund_amount_vnd &&
      row.payment_state === 'PAID' &&
      !supplierUncertain &&
      !row.refund_dispatch_conflict &&
      !['DELIVERING', 'DELIVERY_UNCERTAIN', 'DELIVERED'].includes(row.fulfillment_state) &&
      row.captured_amount_vnd != null &&
      String(row.captured_amount_vnd) === String(row.refund_amount_vnd));
  const capability = (
    enabled: boolean,
    reason: string,
    requiredFields: Array<keyof RefundAdminActionInput> = [],
    requiresConfirmation = false,
  ): RefundActionCapability => ({
    enabled,
    reason: enabled ? null : reason,
    requiredFields: ['revision', ...requiredFields],
    requiresConfirmation,
  });
  const refundActions: Record<RefundAdminAction, RefundActionCapability> = {
    REVIEW: capability(canReview, 'REFUND_REVIEW_NOT_AVAILABLE'),
    RECONCILE: capability(
      row.refund_status === 'REVIEW' &&
        row.payment_state === 'PAID' &&
        row.refund_state === 'NONE' &&
        row.fulfillment_state !== 'DELIVERED',
      'REFUND_NOT_ELIGIBLE',
      ['reason', 'reference', 'hash'],
    ),
    PENDING_CONFIRMATION: capability(
      canRecordRefund,
      supplierUncertain ? 'REFUND_SUPPLIER_UNCERTAIN' : 'REFUND_NOT_ELIGIBLE',
      ['reference', 'hash'],
    ),
    RECORD_MANUAL_REFUND: capability(
      canRecordManual,
      supplierUncertain ? 'REFUND_SUPPLIER_UNCERTAIN' : 'REFUND_NOT_ELIGIBLE',
      [
        'amountVnd',
        'method',
        'transferredAt',
        'reference',
        'hash',
        'reason',
        'confirmedTransferred',
      ],
      true,
    ),
    REFUNDED: capability(
      canVerifyRefund,
      verifierAvailable ? 'REFUND_NOT_ELIGIBLE' : 'REFUND_PROVIDER_UNVERIFIED',
      [],
      true,
    ),
    REJECTED: capability(
      ['REQUESTED', 'REVIEW'].includes(row.refund_status) &&
        row.refund_state === 'NONE' &&
        row.payment_state === 'PAID' &&
        row.fulfillment_state !== 'DELIVERED',
      'REFUND_REJECT_NOT_AVAILABLE',
      ['reason'],
      true,
    ),
  };
  return {
    orderId: String(row.order_id),
    publicCode: String(row.public_code),
    productTitle: row.product_title_snapshot == null ? null : String(row.product_title_snapshot),
    quantity: Number(row.quantity),
    amountVnd: amount,
    currency: 'VND',
    capturedAmountVnd: row.captured_amount_vnd == null ? null : Number(row.captured_amount_vnd),
    capturedCurrency: row.captured_currency === 'VND' ? 'VND' : null,
    paymentState: String(row.payment_state),
    purchaseState: String(row.purchase_state),
    fulfillmentState: String(row.fulfillment_state),
    refundState: row.refund_state,
    resolutionState: row.order_resolution_state,
    refundRequest: row.refund_request_id
      ? {
          id: String(row.refund_request_id),
          status: row.refund_status,
          amountVnd: Number(row.refund_amount_vnd),
          rejectionReason:
            row.refund_rejection_reason == null ? null : String(row.refund_rejection_reason),
          createdAt: new Date(row.refund_created_at).toISOString(),
          updatedAt: new Date(row.refund_updated_at).toISOString(),
        }
      : null,
    canRequestRefund:
      row.payment_state === 'PAID' &&
      row.fulfillment_state !== 'DELIVERED' &&
      row.refund_state === 'NONE' &&
      !row.refund_request_id &&
      row.captured_amount_vnd != null,
    canReview,
    canRecordRefund,
    canVerifyRefund,
    refundActions,
    nextStep:
      row.refund_status === 'REQUESTED'
        ? 'REVIEW'
        : row.refund_status === 'REVIEW'
          ? supplierUncertain
            ? 'RECONCILE_SUPPLIER'
            : 'RECORD_MANUAL_REFUND'
          : row.refund_status === 'PENDING_CONFIRMATION'
            ? verifierAvailable
              ? 'VERIFY_REFUND'
              : 'WAIT_PROVIDER_VERIFICATION'
            : null,
    refundEvidence: {
      manualTransferRecorded: Boolean(row.manual_refund_amount_vnd),
      providerVerificationAvailable: verifierAvailable,
      supplierLookupSupported: false,
    },
    needsAttention: Boolean(row.needs_attention),
    timeline: row.timeline ?? [],
    revision: row.revision == null ? null : Number(row.revision),
    lastUpdatedAt: new Date(row.last_updated_at).toISOString(),
    recoveryNotice: row.notice_event
      ? {
          event: String(row.notice_event),
          state: String(row.notice_state),
          updatedAt: new Date(row.notice_updated_at).toISOString(),
        }
      : null,
    supplierEvidenceRedacted: row.supplier_state
      ? {
          purchaseState: String(row.supplier_state),
          attemptCount: Number(row.purchase_attempt_count ?? 0),
        }
      : null,
    stockFreshness:
      row.stock_checked_at || row.stock_status || row.stock_source
        ? {
            status: row.stock_status == null ? null : String(row.stock_status),
            checkedAt: row.stock_checked_at ? new Date(row.stock_checked_at).toISOString() : null,
            source: row.stock_source == null ? null : String(row.stock_source),
          }
        : null,
    canRetryDelivery: Boolean(row.can_retry_delivery),
    allowedActions: {
      canRetryDelivery: Boolean(row.can_retry_delivery),
      canManualReview: Boolean(row.can_manual_review),
    },
    slaDueAt: row.sla_due_at ? new Date(row.sla_due_at).toISOString() : null,
    slaOverdue: Boolean(row.sla_overdue),
  };
}

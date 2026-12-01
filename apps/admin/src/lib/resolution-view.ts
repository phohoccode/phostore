import type { AdminOrderResolutionDto } from '@sumistore/contracts';
import { getFulfillmentActionAvailability } from './fulfillment-actions';
import { getResolutionBlockedReasonMessage } from './resolution-view-status';

export {
  type RefundRequestStatusPresentation,
  type FormattedResolutionError,
  getRefundRequestStatusPresentation,
  getResolutionBlockedReasonMessage,
  formatResolutionMutationError,
} from './resolution-view-status';
export {
  isValidSha256Hex,
  bytesToHex,
  computeSha256HexFromBytes,
  computeSha256HexFromText,
  hasSafeOperatorText,
  validateReconcileInput,
  validateRejectReason,
  validateManualRefundInput,
} from './resolution-view-validation';

export type ResolutionFooterActionId =
  | 'REVIEW'
  | 'RECONCILE'
  | 'RECORD_MANUAL_REFUND'
  | 'REFUNDED'
  | 'REJECTED'
  | 'RETRY_DELIVERY';

export type ActiveActionPanel =
  | null
  | 'reconcile'
  | 'manual-refund'
  | 'reject'
  | 'verify-refund'
  | 'retry-delivery';

export interface ResolutionActionPlan {
  isOwner: boolean;
  contractAvailable: boolean;
  primaryAction: ResolutionFooterActionId | null;
  secondaryActions: ResolutionFooterActionId[];
  supplierAmbiguous: boolean;
  blockedExplanation: string | null;
  manualTransferFrozenNote: string | null;
}

/**
 * Strictly derives available drawer footer CTAs & blocked guidance from server capabilities
 * (`refundActions`, `allowedActions`, `nextStep`, `refundEvidence`) + user role.
 */
export function deriveResolutionActionPlan(
  resolution: AdminOrderResolutionDto | null,
  userRole: string | null | undefined,
): ResolutionActionPlan {
  if (!resolution) {
    return {
      isOwner: userRole === 'OWNER',
      contractAvailable: true,
      primaryAction: null,
      secondaryActions: [],
      supplierAmbiguous: false,
      blockedExplanation: null,
      manualTransferFrozenNote: null,
    };
  }

  const isOwner = userRole === 'OWNER';
  const actions = resolution.refundActions;
  const contractAvailable = Boolean(actions);
  const fulfillmentAvail = getFulfillmentActionAvailability(resolution, userRole);

  const supplierAmbiguous =
    resolution.nextStep === 'RECONCILE_SUPPLIER' ||
    ['RECONCILING', 'PURCHASING', 'SUPPLIER_UNKNOWN'].includes(resolution.purchaseState);

  const canReview = isOwner && Boolean(actions ? actions.REVIEW?.enabled : resolution.canReview);
  const canReconcile = isOwner && Boolean(actions?.RECONCILE?.enabled);
  const canRecordManual =
    isOwner &&
    Boolean(
      actions
        ? actions.RECORD_MANUAL_REFUND?.enabled
        : resolution.canRecordRefund && Boolean(actions),
    );
  const canVerifyRefund =
    isOwner && Boolean(actions ? actions.REFUNDED?.enabled : resolution.canVerifyRefund);
  const canReject = isOwner && Boolean(actions?.REJECTED?.enabled);
  const canRetryDelivery = fulfillmentAvail.canRetryDelivery;

  const enabled: ResolutionFooterActionId[] = [];
  if (canReview) enabled.push('REVIEW');
  if (canReconcile) enabled.push('RECONCILE');
  if (canRecordManual) enabled.push('RECORD_MANUAL_REFUND');
  if (canVerifyRefund) enabled.push('REFUNDED');
  if (canRetryDelivery) enabled.push('RETRY_DELIVERY');
  if (canReject) enabled.push('REJECTED');

  let primaryAction: ResolutionFooterActionId | null = null;
  if (canReview && resolution.refundRequest?.status === 'REQUESTED') {
    primaryAction = 'REVIEW';
  } else if (canReconcile && supplierAmbiguous) {
    primaryAction = 'RECONCILE';
  } else if (canRecordManual) {
    primaryAction = 'RECORD_MANUAL_REFUND';
  } else if (canVerifyRefund) {
    primaryAction = 'REFUNDED';
  } else if (canReconcile) {
    primaryAction = 'RECONCILE';
  } else if (canRetryDelivery) {
    primaryAction = 'RETRY_DELIVERY';
  }

  const secondaryActions = enabled.filter((id) => id !== primaryAction);

  let blockedExplanation: string | null = null;
  if (!isOwner && resolution.needsAttention) {
    blockedExplanation = getResolutionBlockedReasonMessage('OWNER_REQUIRED');
  } else if (
    isOwner &&
    resolution.refundRequest &&
    ['REVIEW', 'PENDING_CONFIRMATION'].includes(resolution.refundRequest.status)
  ) {
    if (resolution.refundRequest.status === 'REVIEW' && !canRecordManual) {
      blockedExplanation = getResolutionBlockedReasonMessage(
        actions?.RECORD_MANUAL_REFUND?.reason ??
          (supplierAmbiguous ? 'REFUND_SUPPLIER_UNCERTAIN' : null),
      );
    } else if (resolution.refundRequest.status === 'PENDING_CONFIRMATION' && !canVerifyRefund) {
      blockedExplanation = getResolutionBlockedReasonMessage(
        actions?.REFUNDED?.reason ?? 'REFUND_PROVIDER_UNVERIFIED',
      );
    }
  }

  const manualTransferFrozenNote =
    resolution.refundRequest?.status === 'PENDING_CONFIRMATION' &&
    !resolution.refundEvidence?.manualTransferRecorded &&
    canRecordManual
      ? 'Hồ sơ đã khóa sẵn mã tham chiếu & SHA-256 trước đó; khi ghi nhận chi tiết chuyển khoản thủ công cần nhập lại đúng cặp mã tham chiếu và SHA-256 đã khóa.'
      : null;

  return {
    isOwner,
    contractAvailable,
    primaryAction,
    secondaryActions,
    supplierAmbiguous,
    blockedExplanation,
    manualTransferFrozenNote,
  };
}

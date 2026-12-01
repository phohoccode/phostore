import type {
  AdminOrderResolutionDto,
  RefundAdminAction,
  RefundRequestStatus,
} from '@sumistore/contracts';
import type { BadgeTone } from '@/components/Badge';
import { friendlyError, normalizeApiError } from './admin-feedback';

export interface RefundRequestStatusPresentation {
  label: string;
  tone: BadgeTone;
  isAction: boolean;
  description: string;
}

const BLOCKED_REASON_MESSAGES: Record<string, string> = {
  OWNER_REQUIRED:
    'Chỉ Chủ cửa hàng (Owner) mới có quyền thực hiện thao tác xử lý hoàn tiền.',
  ADMIN_OWNER_REQUIRED:
    'Chỉ Chủ cửa hàng (Owner) mới có quyền thực hiện thao tác xử lý hoàn tiền.',
  REFUND_SUPPLIER_UNCERTAIN:
    'Tạm khóa ghi nhận hoàn tiền do kết quả mua nguồn chưa được xác minh. Hãy kiểm tra Vận hành đơn và ghi nhận đối soát nguồn trước.',
  REFUND_DELIVERY_CONFLICT:
    'Tạm khóa ghi nhận hoàn tiền do đơn hàng đang xử lý hoặc có dấu hiệu đã gửi qua Telegram.',
  PAYMENT_CAPTURE_NOT_VERIFIED:
    'Tạm khóa do số tiền thu thực tế trên payOS chưa khớp với yêu cầu hoàn tiền.',
  REFUND_PROVIDER_UNVERIFIED:
    'Chưa cấu hình kênh xác minh ngân hàng/payOS độc lập; chưa thể chốt trạng thái Đã hoàn tự động.',
  REFUND_NOT_VERIFIED:
    'Chưa cấu hình kênh xác minh ngân hàng/payOS độc lập; chưa thể chốt trạng thái Đã hoàn tự động.',
  REFUND_NOT_ELIGIBLE:
    'Đơn hàng chưa đủ điều kiện thực hiện thao tác hoàn tiền ở trạng thái hiện tại.',
};

const REFUND_ACTION_TO_FEEDBACK_KEY: Record<
  RefundAdminAction,
  | 'resolutionReview'
  | 'resolutionReconcile'
  | 'resolutionRejected'
  | 'resolutionRefunded'
  | 'resolutionPendingConfirmation'
> = {
  REVIEW: 'resolutionReview',
  RECONCILE: 'resolutionReconcile',
  REJECTED: 'resolutionRejected',
  REFUNDED: 'resolutionRefunded',
  PENDING_CONFIRMATION: 'resolutionPendingConfirmation',
  RECORD_MANUAL_REFUND: 'resolutionPendingConfirmation',
};

/**
 * Map real backend refund request status + nextStep/evidence into clear Vietnamese labels
 * without inventing runtime statuses outside the API contract.
 */
export function getRefundRequestStatusPresentation(
  resolution: Pick<
    AdminOrderResolutionDto,
    'refundRequest' | 'purchaseState' | 'nextStep' | 'refundEvidence'
  >,
): RefundRequestStatusPresentation | null {
  const req = resolution.refundRequest;
  if (!req) return null;

  const status: RefundRequestStatus = req.status;
  if (status === 'REQUESTED') {
    return {
      label: 'Chờ tiếp nhận',
      tone: 'warning',
      isAction: true,
      description: 'Khách hàng đã gửi yêu cầu hoàn tiền, chờ Chủ cửa hàng tiếp nhận xem xét.',
    };
  }

  if (status === 'REVIEW') {
    const waitingSupplierReconcile =
      resolution.nextStep === 'RECONCILE_SUPPLIER' ||
      ['RECONCILING', 'PURCHASING', 'SUPPLIER_UNKNOWN'].includes(resolution.purchaseState);
    if (waitingSupplierReconcile) {
      return {
        label: 'Chờ đối soát nguồn',
        tone: 'warning',
        isAction: true,
        description:
          'Đơn đã thanh toán, chưa xác minh kết quả mua nguồn. Cần đối soát trước khi quyết định hoàn tiền.',
      };
    }
    return {
      label: 'Đang xem xét',
      tone: 'purple',
      isAction: false,
      description: 'Chủ cửa hàng đang xem xét điều kiện hoàn tiền.',
    };
  }

  if (status === 'PENDING_CONFIRMATION') {
    if (resolution.refundEvidence?.manualTransferRecorded) {
      return {
        label: 'Đang chờ xác nhận',
        tone: 'info',
        isAction: false,
        description:
          'Đã ghi nhận chứng từ chuyển khoản thủ công. Đang chờ kênh xác minh độc lập.',
      };
    }
    return {
      label: 'Đang chờ xác nhận',
      tone: 'info',
      isAction: false,
      description:
        'Đã ghi nhận mã hồ sơ chờ hoàn; cần bổ sung chứng từ chuyển khoản hoặc chờ xác minh.',
    };
  }

  if (status === 'REFUNDED') {
    return {
      label: 'Đã hoàn',
      tone: 'success',
      isAction: false,
      description: 'Đã xác minh và hoàn tất hoàn tiền cho đơn hàng.',
    };
  }

  return {
    label: 'Đã từ chối',
    tone: 'neutral',
    isAction: false,
    description: 'Yêu cầu hoàn tiền đã bị từ chối.',
  };
}

export function getResolutionBlockedReasonMessage(
  code: string | null | undefined,
): string | null {
  if (!code) return null;
  return BLOCKED_REASON_MESSAGES[code] ?? 'Thao tác hiện tạm khóa theo điều kiện an toàn từ hệ thống.';
}

export interface FormattedResolutionError {
  message: string;
  shouldRefresh: boolean;
  uncertainOutcome: boolean;
}

export function formatResolutionMutationError(
  error: unknown,
  action: RefundAdminAction,
): FormattedResolutionError {
  const normalized = normalizeApiError(error);
  const actionKey = REFUND_ACTION_TO_FEEDBACK_KEY[action] ?? 'resolutionPendingConfirmation';

  if (normalized.code === 'REVISION_CONFLICT' || normalized.statusCode === 409) {
    if (normalized.code === 'REFUND_REFERENCE_ALREADY_USED') {
      return {
        message: 'Mã tham chiếu giao dịch này đã được dùng cho một đơn khác. Vui lòng kiểm tra lại.',
        shouldRefresh: false,
        uncertainOutcome: false,
      };
    }
    if (normalized.code === 'REFUND_EVIDENCE_IMMUTABLE') {
      return {
        message: friendlyError(error, actionKey),
        shouldRefresh: true,
        uncertainOutcome: false,
      };
    }
    return {
      message: 'Trạng thái đơn đã thay đổi. Tải lại để tiếp tục.',
      shouldRefresh: true,
      uncertainOutcome: false,
    };
  }

  if (
    normalized.code === 'OWNER_REQUIRED' ||
    normalized.code === 'ADMIN_OWNER_REQUIRED' ||
    normalized.statusCode === 403
  ) {
    return {
      message: 'Chỉ Chủ cửa hàng (Owner) mới có quyền thực hiện thao tác này.',
      shouldRefresh: false,
      uncertainOutcome: false,
    };
  }

  if (
    normalized.uncertain ||
    normalized.code === 'TIMEOUT' ||
    normalized.code === 'NETWORK_ERROR' ||
    normalized.statusCode === 0 ||
    normalized.statusCode >= 500
  ) {
    return {
      message: 'Chưa xác nhận được kết quả. Kiểm tra trạng thái trước khi thao tác lại.',
      shouldRefresh: true,
      uncertainOutcome: true,
    };
  }

  return {
    message: friendlyError(error, actionKey),
    shouldRefresh: false,
    uncertainOutcome: false,
  };
}

import type {
  AdminOrderResolutionDto,
  RefundAdminAction,
  RefundRequestStatus,
} from '@sumistore/contracts';
import type { BadgeTone } from '@/components/Badge';
import { getFulfillmentActionAvailability } from './fulfillment-actions';
import { friendlyError, normalizeApiError } from './admin-feedback';

export interface RefundRequestStatusPresentation {
  label: string;
  tone: BadgeTone;
  isAction: boolean;
  description: string;
}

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
  switch (code) {
    case 'OWNER_REQUIRED':
    case 'ADMIN_OWNER_REQUIRED':
      return 'Chỉ Chủ cửa hàng (Owner) mới có quyền thực hiện thao tác xử lý hoàn tiền.';
    case 'REFUND_SUPPLIER_UNCERTAIN':
      return 'Tạm khóa ghi nhận hoàn tiền do kết quả mua nguồn chưa được xác minh. Hãy kiểm tra Vận hành đơn và ghi nhận đối soát nguồn trước.';
    case 'REFUND_DELIVERY_CONFLICT':
      return 'Tạm khóa ghi nhận hoàn tiền do đơn hàng đang xử lý hoặc có dấu hiệu đã gửi qua Telegram.';
    case 'PAYMENT_CAPTURE_NOT_VERIFIED':
      return 'Tạm khóa do số tiền thu thực tế trên payOS chưa khớp với yêu cầu hoàn tiền.';
    case 'REFUND_PROVIDER_UNVERIFIED':
    case 'REFUND_NOT_VERIFIED':
      return 'Chưa cấu hình kênh xác minh ngân hàng/payOS độc lập; chưa thể chốt trạng thái Đã hoàn tự động.';
    case 'REFUND_NOT_ELIGIBLE':
      return 'Đơn hàng chưa đủ điều kiện thực hiện thao tác hoàn tiền ở trạng thái hiện tại.';
    default:
      return 'Thao tác hiện tạm khóa theo điều kiện an toàn từ hệ thống.';
  }
}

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

export function isValidSha256Hex(value: string): boolean {
  return /^[a-f0-9]{64}$/i.test(value.trim());
}

/** Chuyển Buffer nhị phân sang chuỗi hex 64 ký tự chữ thường. */
export function bytesToHex(bytes: Uint8Array): string {
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

/** Tính SHA-256 cục bộ trên trình duyệt (file/dữ liệu chỉ đọc tại chỗ, không gửi lên máy chủ). */
export async function computeSha256HexFromBytes(data: BufferSource): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('Trình duyệt hiện tại không hỗ trợ Web Crypto SHA-256.');
  }
  const digest = await subtle.digest('SHA-256', data);
  return bytesToHex(new Uint8Array(digest));
}

/** Tính SHA-256 cục bộ từ chuỗi văn bản UTF-8. */
export async function computeSha256HexFromText(text: string): Promise<string> {
  return computeSha256HexFromBytes(new TextEncoder().encode(text));
}

export function hasSafeOperatorText(value: string): boolean {
  if (/[<>]/.test(value)) return false;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 32 || code === 127) return false;
  }
  return true;
}

export function validateReconcileInput(input: {
  reason: string;
  reference: string;
  hash: string;
}): string | null {
  const reason = input.reason.trim();
  const reference = input.reference.trim();
  const hash = input.hash.trim();

  if (reason.length < 3 || reason.length > 500) {
    return 'Ghi chú kết quả/bước tiếp theo phải từ 3 đến 500 ký tự.';
  }
  if (!hasSafeOperatorText(reason) || !hasSafeOperatorText(reference)) {
    return 'Không nhập ký tự điều khiển hoặc thẻ < > vào trường đối soát.';
  }
  if (!reference || reference.length > 160) {
    return 'Vui lòng nhập mã hồ sơ/chứng từ đã che thông tin nhạy cảm (tối đa 160 ký tự).';
  }
  if (!isValidSha256Hex(hash)) {
    return 'Mã băm chứng từ phải là chuỗi SHA-256 gồm đúng 64 ký tự hex (0-9, a-f).';
  }
  return null;
}

export function validateRejectReason(reasonRaw: string): string | null {
  const reason = reasonRaw.trim();
  if (reason.length < 3 || reason.length > 500) {
    return 'Lý do từ chối gửi khách hàng phải từ 3 đến 500 ký tự.';
  }
  if (!hasSafeOperatorText(reason)) {
    return 'Lý do từ chối không được chứa ký tự < > hoặc ký tự điều khiển.';
  }
  return null;
}

export function validateManualRefundInput(input: {
  amountVndRaw: string;
  expectedAmountVnd: number | null;
  reference: string;
  hash: string;
  transferredAt: string;
  reason: string;
  confirmedTransferred: boolean;
}): string | null {
  const amount = Number(input.amountVndRaw);
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    return 'Số tiền đã chuyển phải là số nguyên dương (VND).';
  }
  if (input.expectedAmountVnd != null && amount !== input.expectedAmountVnd) {
    return `Số tiền đã chuyển phải khớp chính xác số tiền thanh toán đã xác minh (${input.expectedAmountVnd.toLocaleString('vi-VN')} ₫). Không hỗ trợ hoàn một phần.`;
  }
  if (!input.transferredAt) {
    return 'Vui lòng chọn thời điểm đã chuyển khoản.';
  }
  const transferredMs = Date.parse(input.transferredAt);
  if (!Number.isFinite(transferredMs)) {
    return 'Thời điểm chuyển khoản không hợp lệ.';
  }
  if (transferredMs > Date.now()) {
    return 'Thời điểm chuyển khoản không được nằm trong tương lai.';
  }
  const reference = input.reference.trim();
  if (!reference || reference.length > 160 || !hasSafeOperatorText(reference)) {
    return 'Mã tham chiếu ngân hàng không hợp lệ hoặc vượt quá 160 ký tự.';
  }
  if (!isValidSha256Hex(input.hash)) {
    return 'Mã băm chứng từ phải là chuỗi SHA-256 gồm đúng 64 ký tự hex (0-9, a-f).';
  }
  const reason = input.reason.trim();
  if (reason.length < 3 || reason.length > 500 || !hasSafeOperatorText(reason)) {
    return 'Ghi chú chứng từ đối soát phải từ 3 đến 500 ký tự và không chứa ký tự < >.';
  }
  if (!input.confirmedTransferred) {
    return 'Cần tích chọn xác nhận tiền đã chuyển thực tế qua ngân hàng.';
  }
  return null;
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
  const actionKey =
    action === 'REVIEW'
      ? 'resolutionReview'
      : action === 'RECONCILE'
        ? 'resolutionReconcile'
        : action === 'REJECTED'
          ? 'resolutionRejected'
          : action === 'REFUNDED'
            ? 'resolutionRefunded'
            : 'resolutionPendingConfirmation';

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

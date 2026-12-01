import type {
  DeliveryUiState,
  FulfillmentDecisionGuidance,
  PurchaseUiState,
} from '@/types/dashboard-view';
import type { StatusMeta } from './formatters-date-money';

export const PURCHASE_STATE_META: Record<PurchaseUiState, StatusMeta> = {
  UNKNOWN: {
    label: 'Chưa xác định',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    description: 'Chưa xác định kết quả mua',
  },
  NOT_STARTED: {
    label: 'Chưa mua',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    description: 'Chưa khởi tạo tác vụ mua hàng từ nhà cung cấp',
  },
  QUEUED: {
    label: 'Chờ mua',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
    description: 'Đã nhận thanh toán hợp lệ, đang chờ xử lý',
  },
  PURCHASING: {
    label: 'Đang mua',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    description: 'Hệ thống đang xử lý mua hàng từ nhà cung cấp',
  },
  CONFIRMED: {
    label: 'Đã mua',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    description: 'Nhà cung cấp đã xác nhận trừ tiền và cấp sản phẩm thành công',
  },
  RECONCILING: {
    label: 'Cần đối soát',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    description:
      'Quá thời gian kết nối hoặc phản hồi chưa rõ từ nhà cung cấp (hoặc đơn hàng đang chờ xử lý thủ công). Không tự ý mua lại!',
    isAttention: true,
  },
  PURCHASE_FAILED: {
    label: 'Mua thất bại',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    description: 'Nhà cung cấp báo lỗi (Hết hàng hoặc lỗi mã sản phẩm). Chuẩn bị hoàn tiền',
    isAttention: true,
  },
};

export const DELIVERY_STATE_META: Record<DeliveryUiState, StatusMeta> = {
  UNKNOWN: {
    label: 'Chưa xác định',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    description: 'Chưa xác định kết quả giao',
  },
  NOT_STARTED: {
    label: 'Chưa giao',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    description: 'Chưa bắt đầu quy trình giao sản phẩm cho khách',
  },
  READY: {
    label: 'Sẵn sàng giao',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
    description: 'Sản phẩm đã chuẩn bị xong, đang chờ giao cho khách',
  },
  DELIVERING: {
    label: 'Đang giao',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
    description: 'Hệ thống đang giao sản phẩm cho khách hàng',
  },
  DELIVERED: {
    label: 'Đã giao',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    description: 'Khách hàng đã nhận được sản phẩm thành công',
  },
  DELIVERY_FAILED: {
    label: 'Gửi thất bại',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    description: 'Giao sản phẩm không thành công. Chỉ thử giao lại hàng!',
    isAttention: true,
  },
  DELIVERY_UNCERTAIN: {
    label: 'Chưa rõ kết quả gửi',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    description:
      'Mất kết nối hoặc quá thời gian chờ. Chưa rõ khách đã nhận sản phẩm chưa, cần kiểm tra để tránh gửi trùng!',
    isAttention: true,
  },
};

export const FULFILLMENT_DECISION_META: Record<
  FulfillmentDecisionGuidance,
  {
    title: string;
    instruction: string;
    warningLevel: 'info' | 'warning' | 'danger' | 'success';
  }
> = {
  WAIT_RECONCILING_NO_RETRY: {
    title: 'Chờ xác minh giao dịch',
    instruction:
      'Kết nối nhà cung cấp quá thời gian chờ. Giao dịch có thể đã được xử lý hoặc đang chờ xử lý thủ công. Kiểm tra lịch sử mua hàng tại nhà cung cấp trước khi thử lại để tránh trừ tiền hai lần.',
    warningLevel: 'warning',
  },
  DELIVERY_RETRY_ONLY_NO_PURCHASE: {
    title: 'Cần gửi lại sản phẩm',
    instruction:
      'Sản phẩm đã được mua thành công nhưng chưa giao thành công. Chỉ thực hiện gửi lại sản phẩm, không tạo giao dịch mua mới.',
    warningLevel: 'danger',
  },
  PURCHASE_FAILED_PREPARE_REFUND: {
    title: 'Mua hàng thất bại',
    instruction:
      'Nhà cung cấp xác nhận giao dịch thất bại. Kiểm tra trạng thái thanh toán và thực hiện hoàn tiền cho khách theo quy trình.',
    warningLevel: 'danger',
  },
  DELIVERY_UNCERTAIN_VERIFY_FIRST: {
    title: 'Cần xác minh giao hàng',
    instruction:
      'Chưa xác định được khách hàng đã nhận sản phẩm hay chưa. Kiểm tra lịch sử giao hàng trước khi thực hiện gửi lại.',
    warningLevel: 'warning',
  },
  POLICY_BLOCKED_TEST_MODE: {
    title: 'Tạm dừng xử lý tự động',
    instruction:
      'Đơn hàng chưa thể tiếp tục do giới hạn của chế độ vận hành hiện tại. Kiểm tra cấu hình hệ thống để xác định nguyên nhân.',
    warningLevel: 'warning',
  },
  NORMAL_AUTOMATIC_FLOW: {
    title: 'Đang xử lý tự động',
    instruction: 'Hệ thống đang tự động thực hiện mua hàng và giao sản phẩm cho khách.',
    warningLevel: 'info',
  },
};

export const ORDER_PURCHASE_STAGE_META: Record<string, StatusMeta> = {
  NOT_QUEUED: {
    ...PURCHASE_STATE_META.NOT_STARTED,
    label: 'Chưa mua nguồn',
    description: 'Chưa đưa vào hàng đợi mua hàng từ kho nhà cung cấp.',
  },
  NOT_STARTED: {
    ...PURCHASE_STATE_META.NOT_STARTED,
    label: 'Chưa mua nguồn',
    description: 'Chưa khởi tạo tác vụ mua hàng từ nhà cung cấp.',
  },
  QUEUED: {
    ...PURCHASE_STATE_META.QUEUED,
    label: 'Chờ mua nguồn',
    description: 'Đã thanh toán, đang chờ hệ thống gọi kho nhà cung cấp.',
  },
  PURCHASING: {
    ...PURCHASE_STATE_META.PURCHASING,
    label: 'Đang mua nguồn',
    description: 'Hệ thống đang kết nối nhà cung cấp để lấy sản phẩm.',
  },
  RECONCILING: {
    ...PURCHASE_STATE_META.RECONCILING,
    label: 'Cần đối soát nguồn',
    description:
      'Mất kết nối hoặc phản hồi chưa rõ từ nhà cung cấp (hoặc chờ xử lý thủ công). Tuyệt đối không mua lại.',
  },
  PURCHASE_FAILED: {
    ...PURCHASE_STATE_META.PURCHASE_FAILED,
    label: 'Mua thất bại',
    description: 'Kho nguồn từ chối hoặc tạm hết hàng, tiền nguồn chưa bị trừ.',
  },
  FAILED: {
    ...PURCHASE_STATE_META.PURCHASE_FAILED,
    label: 'Mua thất bại',
    description: 'Kho nguồn từ chối hoặc tạm hết hàng, tiền nguồn chưa bị trừ.',
  },
  PURCHASED: {
    ...PURCHASE_STATE_META.CONFIRMED,
    label: 'Đã mua nguồn',
    description: 'Nhà cung cấp đã xác nhận xuất mã sản phẩm thành công.',
  },
  CONFIRMED: {
    ...PURCHASE_STATE_META.CONFIRMED,
    label: 'Đã mua nguồn',
    description: 'Nhà cung cấp đã xác nhận xuất mã sản phẩm thành công.',
  },
};

export function getOrderPurchaseStageMeta(state: string | null | undefined): StatusMeta {
  if (state && ORDER_PURCHASE_STAGE_META[state]) {
    return ORDER_PURCHASE_STAGE_META[state];
  }
  return PURCHASE_STATE_META.UNKNOWN;
}

export const ORDER_FULFILLMENT_STAGE_META: Record<string, StatusMeta> = {
  NOT_READY: {
    ...DELIVERY_STATE_META.NOT_STARTED,
    label: 'Chưa giao',
    description: 'Chưa bước vào khâu bàn giao mã sản phẩm cho khách.',
  },
  NOT_STARTED: DELIVERY_STATE_META.NOT_STARTED,
  READY: DELIVERY_STATE_META.READY,
  READY_TO_DELIVER: DELIVERY_STATE_META.READY,
  DELIVERING: DELIVERY_STATE_META.DELIVERING,
  DELIVERED: DELIVERY_STATE_META.DELIVERED,
  DELIVERY_FAILED: DELIVERY_STATE_META.DELIVERY_FAILED,
  DELIVERY_UNCERTAIN: DELIVERY_STATE_META.DELIVERY_UNCERTAIN,
};

export function getOrderFulfillmentStageMeta(state: string | null | undefined): StatusMeta {
  if (state && ORDER_FULFILLMENT_STAGE_META[state]) {
    return ORDER_FULFILLMENT_STAGE_META[state];
  }
  return DELIVERY_STATE_META.UNKNOWN;
}

const RECOVERY_NOTICE_EVENT_LABELS: Record<string, string> = {
  PAID_RECOVERY: 'Thông báo xử lý bù cho đơn đã thanh toán',
  P17_REFUND_REQUESTED: 'Thông báo tiếp nhận yêu cầu hoàn tiền',
  P17_REFUND_REVIEW: 'Thông báo đang xem xét hoàn tiền',
  P17_REFUND_RECONCILE: 'Thông báo đang đối soát nguồn hàng',
  P17_REFUND_PENDING_CONFIRMATION: 'Thông báo đang xác nhận hoàn tiền',
  P17_REFUND_REJECTED: 'Thông báo kết quả xem xét hoàn tiền',
  P17_REFUND_REFUNDED: 'Thông báo đã hoàn tất hoàn tiền',
};

export function formatRecoveryNoticeEventLabel(event: string | null | undefined): string {
  if (!event) return 'Thông báo cập nhật đơn hàng';
  return RECOVERY_NOTICE_EVENT_LABELS[event] || 'Thông báo cập nhật đơn hàng';
}

const RECOVERY_NOTICE_STATE_LABELS: Record<string, string> = {
  PENDING: 'Đang chờ gửi',
  SENDING: 'Đang gửi',
  SENT: 'Đã gửi thành công',
  FAILED: 'Gửi thất bại',
  UNKNOWN: 'Chưa xác nhận kết quả gửi',
};

export function formatRecoveryNoticeStateLabel(state: string | null | undefined): string {
  if (!state) return 'Chưa xác định';
  return RECOVERY_NOTICE_STATE_LABELS[state] || 'Chưa xác định';
}

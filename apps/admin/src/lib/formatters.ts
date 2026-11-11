import {
  OrderStatus,
  ProductStatus,
  BotHealth,
  SyncState,
  BalanceFreshness,
  PaymentState,
  ReconciliationReason,
  PurchaseUiState,
  DeliveryUiState,
  FulfillmentDecisionGuidance,
} from '@/types/dashboard-view';

/**
 * Format currency VND strictly according to project conventions.
 */
export function formatCurrencyVnd(amount: number | null | undefined, fallback = '0 ₫'): string {
  if (amount === null || amount === undefined || isNaN(amount)) {
    return fallback;
  }
  return new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
    maximumFractionDigits: 0,
  }).format(amount);
}

/**
 * Format sale price strictly adhering to null-aware semantic:
 * null => 'Chưa đặt giá' (never 0 ₫)
 */
export function formatSalePriceVnd(amount: number | null | undefined): string {
  if (amount === null || amount === undefined) {
    return 'Chưa đặt giá';
  }
  return formatCurrencyVnd(amount);
}

/**
 * Format supplier balance adhering to null-aware semantic:
 * null => 'Chưa xác minh' (never 0 ₫)
 */
export function formatSupplierBalanceVnd(amount: number | null | undefined): string {
  if (amount === null || amount === undefined) {
    return 'Chưa xác minh';
  }
  return formatCurrencyVnd(amount);
}

/**
 * Format thousand separated integer string (e.g. 290000 -> 290.000)
 */
export function formatThousandSeparated(val: number | null | undefined): string {
  if (val === null || val === undefined || isNaN(val)) return '0';
  return new Intl.NumberFormat('vi-VN').format(val);
}

/**
 * Parse thousand separated or plain string back to integer number
 */
export function parseNumberString(str: string): number {
  const cleaned = str.replace(/\D/g, '');
  if (!cleaned) return 0;
  return parseInt(cleaned, 10);
}

/**
 * Format date & time with vi-VN locale in Asia/Ho_Chi_Minh timezone.
 */
export function formatDateTimeVi(isoString: string | null | undefined): string {
  if (!isoString) return 'Chưa có thông tin';
  try {
    const date = new Date(isoString);
    if (isNaN(date.getTime())) return isoString;
    return new Intl.DateTimeFormat('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(date);
  } catch {
    return isoString;
  }
}

/**
 * Format short time (e.g. 14:35 02/11)
 */
export function formatShortDateTimeVi(isoString: string | null | undefined): string {
  if (!isoString) return '—';
  try {
    const date = new Date(isoString);
    if (isNaN(date.getTime())) return isoString;
    return new Intl.DateTimeFormat('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date);
  } catch {
    return isoString;
  }
}

/**
 * Format relative time in Vietnamese (e.g. "Vừa xong", "15 phút trước", "2 giờ trước")
 */
export function formatRelativeTimeVi(isoString: string | null | undefined): string {
  if (!isoString) return 'Chưa đồng bộ';
  try {
    const date = new Date(isoString);
    if (isNaN(date.getTime())) return '—';
    const now = new Date();
    const diffSec = Math.floor((now.getTime() - date.getTime()) / 1000);

    if (diffSec < 60) return 'Vừa xong';
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin} phút trước`;
    const diffHours = Math.floor(diffMin / 60);
    if (diffHours < 24) return `${diffHours} giờ trước`;
    const diffDays = Math.floor(diffHours / 24);
    if (diffDays < 7) return `${diffDays} ngày trước`;

    return formatShortDateTimeVi(isoString);
  } catch {
    return '—';
  }
}

export interface StatusMeta {
  label: string;
  badgeClass: string;
  dotClass: string;
  description: string;
  isAttention?: boolean;
}

export const ORDER_STATUS_META: Record<OrderStatus, StatusMeta> = {
  CANCEL_PENDING: { label: 'Đang kiểm tra hủy', badgeClass: 'bg-amber-50 text-amber-800 border-amber-200', dotClass: 'bg-amber-500', description: 'Đang xác minh hủy liên kết thanh toán', isAttention: true },
  UNKNOWN: { label: 'Chưa xác định', badgeClass: 'bg-slate-100 text-slate-700 border-slate-200', dotClass: 'bg-slate-400', description: 'Chưa xác định trạng thái đơn' },
  CREATE_PENDING: { label: 'Đang khởi tạo QR', badgeClass: 'bg-slate-100 text-slate-700 border-slate-200', dotClass: 'bg-slate-400 animate-pulse', description: 'Đang kết nối payOS để sinh mã VietQR' },
  CREATE_UNKNOWN: { label: 'Khởi tạo bất định', badgeClass: 'bg-amber-100 text-amber-900 border-amber-300', dotClass: 'bg-amber-500', description: 'Chưa rõ trạng thái tạo link thanh toán trên payOS', isAttention: true },
  EXPIRED: { label: 'Hết hạn', badgeClass: 'bg-slate-100 text-slate-500 border-slate-200', dotClass: 'bg-slate-300', description: 'Thanh toán đã hết hạn' },
  CANCELED: { label: 'Đã hủy', badgeClass: 'bg-slate-100 text-slate-500 border-slate-200', dotClass: 'bg-slate-300', description: 'Giao dịch thanh toán đã bị hủy' },
  PAYMENT_REVIEW: { label: 'Cần đối soát', badgeClass: 'bg-amber-100 text-amber-800 border-amber-300', dotClass: 'bg-amber-600 animate-pulse', description: 'Cần kiểm tra lại trạng thái thanh toán', isAttention: true },
  FAILED: { label: 'Thất bại', badgeClass: 'bg-rose-50 text-rose-700 border-rose-200', dotClass: 'bg-rose-500', description: 'Khởi tạo hoặc xử lý thanh toán thất bại', isAttention: true },
  PURCHASED: { label: 'Đã mua hàng', badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200', dotClass: 'bg-emerald-500', description: 'Đã mua, chờ giao hàng' },
  DELIVERY_UNCERTAIN: { label: 'Chưa xác nhận giao', badgeClass: 'bg-amber-50 text-amber-700 border-amber-200', dotClass: 'bg-amber-500', description: 'Kiểm tra kết quả gửi trước khi thử lại', isAttention: true },
  PENDING_PAYMENT: {
    label: 'Chờ thanh toán',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    dotClass: 'bg-slate-400',
    description: 'Khách hàng đang trong quá trình quét mã / thanh toán',
  },
  PAID: {
    label: 'Đã thanh toán',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
    dotClass: 'bg-blue-500',
    description: 'Thanh toán đã xác thực, sẵn sàng đẩy vào hàng đợi',
  },
  QUEUED: {
    label: 'Đang xếp hàng',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    dotClass: 'bg-indigo-500',
    description: 'Đơn hàng đang chờ worker nhận xử lý mua hàng',
  },
  PURCHASING: {
    label: 'Đang mua hàng',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
    dotClass: 'bg-amber-500',
    description: 'Đang gọi API nhà cung cấp SumiStore để lấy mã',
  },
  RECONCILING: {
    label: 'Cần đối soát',
    badgeClass: 'bg-amber-100 text-amber-800 border-amber-300 font-semibold ring-1 ring-amber-400/40',
    dotClass: 'bg-amber-600 animate-pulse',
    description: 'Mất kết nối hoặc phản hồi bất định từ nhà cung cấp, cần kiểm tra thủ công',
    isAttention: true,
  },
  PURCHASE_FAILED: {
    label: 'Mua hàng lỗi',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    dotClass: 'bg-rose-500',
    description: 'Nhà cung cấp từ chối hoặc hết hàng, chờ duyệt hoàn tiền',
    isAttention: true,
  },
  DELIVERING: {
    label: 'Đang giao hàng',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
    dotClass: 'bg-sky-500',
    description: 'Đang gửi mã bản quyền / tài khoản vào chat Telegram của khách',
  },
  DELIVERED: {
    label: 'Đã giao thành công',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    dotClass: 'bg-emerald-500',
    description: 'Đơn hàng hoàn tất và khách hàng đã nhận được sản phẩm',
  },
  DELIVERY_FAILED: {
    label: 'Giao hàng lỗi',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    dotClass: 'bg-rose-500',
    description: 'Không gửi được tin nhắn cho khách (bị chặn hoặc chat lỗi)',
    isAttention: true,
  },
  REFUND_PENDING: {
    label: 'Chờ duyệt hoàn',
    badgeClass: 'bg-purple-50 text-purple-700 border-purple-200',
    dotClass: 'bg-purple-500',
    description: 'Đã ghi nhận yêu cầu hoàn tiền, chờ quản trị viên xác nhận',
    isAttention: true,
  },
  REFUNDED: {
    label: 'Đã hoàn tiền',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-300 line-through',
    dotClass: 'bg-slate-400',
    description: 'Tiền đã được hoàn lại tài khoản của khách hàng',
  },
};

export const PRODUCT_STATUS_META: Record<ProductStatus, StatusMeta> = {
  ACTIVE: {
    label: 'Đang bán',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    dotClass: 'bg-emerald-500',
    description: 'Hiển thị trên bot Telegram và web',
  },
  DISABLED: {
    label: 'Tạm ẩn',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
    dotClass: 'bg-slate-400',
    description: 'Tạm thời ngừng bán trên bot',
  },
  OUT_OF_STOCK: {
    label: 'Hết hàng',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    dotClass: 'bg-rose-500',
    description: 'Nhà cung cấp báo tồn kho = 0',
  },
  UNKNOWN: {
    label: 'Chưa xác định',
    badgeClass: 'bg-slate-100 text-slate-500 border-slate-200',
    dotClass: 'bg-slate-300',
    description: 'Chưa đồng bộ trạng thái từ SumiStore',
  },
};

export const BOT_HEALTH_META: Record<BotHealth, StatusMeta> = {
  ONLINE: {
    label: 'Hoạt động ổn định',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    dotClass: 'bg-emerald-500 animate-pulse',
    description: 'Bot Telegram đang phản hồi bình thường',
  },
  OFFLINE: {
    label: 'Mất kết nối',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    dotClass: 'bg-rose-500',
    description: 'Bot không phản hồi lệnh hoặc polling/webhook lỗi',
  },
  DEGRADED: {
    label: 'Phản hồi chậm',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
    dotClass: 'bg-amber-500',
    description: 'Thời gian phản hồi > 3s hoặc có lỗi hàng đợi',
  },
  UNKNOWN: {
    label: 'Chưa có dữ liệu',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
    dotClass: 'bg-slate-400',
    description: 'Chưa nhận được tín hiệu đo lường trạng thái từ worker',
  },
};

export const SYNC_STATE_META: Record<SyncState, StatusMeta> = {
  idle: {
    label: 'Sẵn sàng đồng bộ',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    dotClass: 'bg-slate-400',
    description: 'Hệ thống sẵn sàng gọi Partner API v1',
  },
  running: {
    label: 'Đang đồng bộ...',
    badgeClass: 'bg-brand-50 text-brand-700 border-brand-200 font-semibold',
    dotClass: 'bg-brand-500 animate-spin',
    description: 'Đang tải dữ liệu danh mục từ đối tác',
  },
  success: {
    label: 'Đồng bộ thành công',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    dotClass: 'bg-emerald-500',
    description: 'Đã cập nhật toàn bộ sản phẩm và giá vốn mới nhất',
  },
  partial_failure: {
    label: 'Đồng bộ một phần',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-300',
    dotClass: 'bg-amber-500',
    description: 'Một số sản phẩm không cập nhật được do lỗi định dạng',
    isAttention: true,
  },
  failed: {
    label: 'Đồng bộ thất bại',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200 font-semibold',
    dotClass: 'bg-rose-500',
    description: 'Lỗi kết nối hoặc API đối tác trả về mã lỗi',
    isAttention: true,
  },
  stale: {
    label: 'Dữ liệu cũ',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
    dotClass: 'bg-amber-400',
    description: 'Lần đồng bộ thành công gần nhất đã quá 60 phút',
    isAttention: true,
  },
};

export const BALANCE_FRESHNESS_META: Record<BalanceFreshness, StatusMeta> = {
  fresh: {
    label: 'Số dư mới nhất',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    dotClass: 'bg-emerald-500',
    description: 'Dữ liệu số dư vừa được xác thực qua API đối tác',
  },
  stale: {
    label: 'Dữ liệu cũ',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    dotClass: 'bg-amber-500',
    description: 'Chưa cập nhật được số dư mới, hiển thị giá trị lần kiểm tra cuối',
    isAttention: true,
  },
  error: {
    label: 'Lỗi kiểm tra ví',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    dotClass: 'bg-rose-500',
    description: 'Không thể kết nối đến máy chủ ví SumiStore',
    isAttention: true,
  },
  unknown: {
    label: 'Chưa xác minh',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    dotClass: 'bg-slate-400',
    description: 'Chưa có bản ghi đồng bộ số dư với đối tác',
  },
};

// ==========================================
// P04 PAYOS PAYMENT & RECONCILIATION FORMATTERS
// ==========================================

export const PAYMENT_STATE_META: Record<PaymentState, StatusMeta> = {
  CANCEL_PENDING: { label: 'Đang kiểm tra hủy', badgeClass: 'bg-amber-50 text-amber-800 border-amber-200', dotClass: 'bg-amber-500', description: 'Đang xác minh hủy liên kết thanh toán', isAttention: true },
  UNKNOWN: { label: 'Chưa xác định', badgeClass: 'bg-slate-100 text-slate-700 border-slate-200', dotClass: 'bg-slate-400', description: 'Chưa xác định thanh toán' },
  PENDING: {
    label: 'Chờ chuyển khoản',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    dotClass: 'bg-amber-500 animate-pulse',
    description: 'Khách hàng đang quét mã VietQR hoặc chuyển khoản qua payOS',
  },
  CREATE_PENDING: {
    label: 'Đang khởi tạo QR',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    dotClass: 'bg-slate-400 animate-pulse',
    description: 'Đang kết nối cổng payOS để sinh mã VietQR',
  },
  CREATE_UNKNOWN: {
    label: 'Khởi tạo bất định',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-300',
    dotClass: 'bg-amber-500',
    description: 'Chưa rõ trạng thái tạo link thanh toán trên payOS',
    isAttention: true,
  },
  PAID: {
    label: 'Đã thanh toán',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 font-semibold',
    dotClass: 'bg-emerald-500',
    description: 'Webhook payOS đã xác thực chữ ký thành công',
  },
  EXPIRED: {
    label: 'Hết hạn',
    badgeClass: 'bg-slate-100 text-slate-500 border-slate-200',
    dotClass: 'bg-slate-300',
    description: 'Đã quá thời hạn quét mã VietQR',
  },
  CANCELED: {
    label: 'Đã hủy',
    badgeClass: 'bg-slate-100 text-slate-500 border-slate-200',
    dotClass: 'bg-slate-300',
    description: 'Giao dịch thanh toán đã bị hủy',
  },
  PAYMENT_REVIEW: {
    label: 'Cần đối soát',
    badgeClass: 'bg-amber-100 text-amber-800 border-amber-300 font-bold ring-1 ring-amber-400/50',
    dotClass: 'bg-amber-600 animate-pulse',
    description: 'Sai lệch số tiền, liên kết hoặc trạng thái bất định, cần kiểm tra thủ công',
    isAttention: true,
  },
  FAILED: {
    label: 'Thất bại',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200 font-semibold',
    dotClass: 'bg-rose-500',
    description: 'Khởi tạo hoặc xử lý thanh toán thất bại, cần kiểm tra đối soát',
    isAttention: true,
  },
};

export const ORDER_PAYMENT_STAGE_META: Record<string, StatusMeta> = {
  PAID: {
    label: 'Đã thanh toán',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    dotClass: 'bg-emerald-500',
    description: 'Đã xác thực thu tiền thành công qua cổng thanh toán.',
  },
  PENDING_PAYMENT: {
    label: 'Chờ thanh toán',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    dotClass: 'bg-slate-400',
    description: 'Khách hàng chưa hoàn tất chuyển khoản VietQR.',
  },
  PENDING: {
    label: 'Chờ thanh toán',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    dotClass: 'bg-slate-400',
    description: 'Đang chờ khách hàng chuyển khoản qua payOS.',
  },
  CREATE_PENDING: {
    label: 'Đang khởi tạo QR',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    dotClass: 'bg-slate-400',
    description: 'Đang kết nối cổng payOS để sinh liên kết thanh toán.',
  },
  CREATE_UNKNOWN: {
    label: 'Khởi tạo bất định',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    dotClass: 'bg-amber-500',
    description: 'Chưa rõ kết quả khởi tạo liên kết thanh toán trên payOS.',
    isAttention: true,
  },
  PAYMENT_CANCELING: {
    label: 'Đang kiểm tra hủy',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    dotClass: 'bg-amber-500',
    description: 'Đang xác minh yêu cầu hủy liên kết thanh toán.',
    isAttention: true,
  },
  CANCEL_PENDING: {
    label: 'Đang kiểm tra hủy',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    dotClass: 'bg-amber-500',
    description: 'Đang xác minh yêu cầu hủy liên kết thanh toán.',
    isAttention: true,
  },
  PAYMENT_CANCELED: {
    label: 'Đã hủy',
    badgeClass: 'bg-slate-100 text-slate-500 border-slate-200',
    dotClass: 'bg-slate-300',
    description: 'Giao dịch thanh toán đã bị hủy, chưa thu tiền.',
  },
  CANCELED: {
    label: 'Đã hủy',
    badgeClass: 'bg-slate-100 text-slate-500 border-slate-200',
    dotClass: 'bg-slate-300',
    description: 'Giao dịch thanh toán đã bị hủy, chưa thu tiền.',
  },
  PAYMENT_EXPIRED: {
    label: 'Hết hạn thanh toán',
    badgeClass: 'bg-slate-100 text-slate-500 border-slate-200',
    dotClass: 'bg-slate-300',
    description: 'Đã quá thời hạn quét mã thanh toán VietQR.',
  },
  EXPIRED: {
    label: 'Hết hạn thanh toán',
    badgeClass: 'bg-slate-100 text-slate-500 border-slate-200',
    dotClass: 'bg-slate-300',
    description: 'Đã quá thời hạn quét mã thanh toán VietQR.',
  },
  PAYMENT_MISMATCH: {
    label: 'Lệch thông tin thanh toán',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    dotClass: 'bg-rose-500',
    description: 'Số tiền hoặc thông tin giao dịch chưa khớp đơn hàng.',
    isAttention: true,
  },
  PAYMENT_RECONCILING: {
    label: 'Đang đối soát thanh toán',
    badgeClass: 'bg-amber-100 text-amber-800 border-amber-300',
    dotClass: 'bg-amber-500',
    description: 'Đang chờ đối soát giao dịch với cổng payOS.',
    isAttention: true,
  },
  PAYMENT_REVIEW: {
    label: 'Cần đối soát thanh toán',
    badgeClass: 'bg-amber-100 text-amber-800 border-amber-300',
    dotClass: 'bg-amber-500',
    description: 'Cần kiểm tra đối soát lại trạng thái thanh toán.',
    isAttention: true,
  },
  FAILED: {
    label: 'Thanh toán thất bại',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    dotClass: 'bg-rose-500',
    description: 'Khởi tạo hoặc xử lý thanh toán thất bại.',
    isAttention: true,
  },
};

export function getOrderPaymentStageMeta(state: string | null | undefined): StatusMeta {
  if (state && ORDER_PAYMENT_STAGE_META[state]) {
    return ORDER_PAYMENT_STAGE_META[state];
  }
  return {
    label: 'Chưa xác định',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    dotClass: 'bg-slate-400',
    description: 'Chưa xác định trạng thái thanh toán.',
  };
}

export function formatOrderPaymentStateLabel(state: string | null | undefined): string {
  if (!state) return '—';
  return getOrderPaymentStageMeta(state).label;
}

export interface ReconciliationMeta {
  label: string;
  description: string;
  actionGuidance: string;
  priorityClass: string;
}

export const RECONCILIATION_REASON_META: Record<string, ReconciliationMeta> = {
  WEBHOOK_SIGNATURE_MISMATCH: {
    label: 'Chưa xác minh chữ ký thanh toán',
    description: 'Chữ ký số SHA-256 trong header webhook không khớp với CHECKSUM_KEY cấu hình server.',
    actionGuidance: 'Tuyệt đối không xử lý đơn. Kiểm tra CHECKSUM_KEY và đối soát mã giao dịch trên cổng payOS.',
    priorityClass: 'bg-rose-100 text-rose-800 border-rose-200',
  },
  ASSOCIATION_MISMATCH: {
    label: 'Lệch thông tin liên kết đơn',
    description: 'Kênh, chế độ, loại tiền tệ, chữ ký hoặc payOS Payment Link ID không khớp với giao dịch đã lưu.',
    actionGuidance: 'Không cấp hàng tự động. Đối chiếu mã đơn và Payment Link ID trực tiếp trên cổng payOS.',
    priorityClass: 'bg-rose-100 text-rose-800 border-rose-200',
  },
  AMOUNT_MISMATCH: {
    label: 'Lệch số tiền thanh toán',
    description: 'Số tiền payOS báo nhận khác với tổng tiền đơn hàng lúc tạo mã QR.',
    actionGuidance: 'Không tự động đẩy mua hàng; đối chiếu số tiền thực tế khách đã chuyển khoản.',
    priorityClass: 'bg-rose-100 text-rose-800 border-rose-200',
  },
  PROVIDER_REVIEW: {
    label: 'Cổng thanh toán yêu cầu đối soát',
    description: 'Trạng thái từ payOS không thể tự động xác nhận hoàn tất và đang ở diện cần xem xét.',
    actionGuidance: 'Kiểm tra lịch sử giao dịch trên cổng payOS và sao kê ngân hàng trước khi quyết định.',
    priorityClass: 'bg-amber-100 text-amber-800 border-amber-200',
  },
  LATE_OR_CLOSED_PAYMENT: {
    label: 'Thanh toán đến sau khi đóng / hết hạn',
    description: 'Khách hàng chuyển khoản sau thời hạn mã QR hoặc sau khi giao dịch đã đóng/hủy.',
    actionGuidance: 'Kiểm tra tồn kho và liên hệ hỗ trợ hoàn tiền hoặc xử lý theo quy trình đơn hàng.',
    priorityClass: 'bg-amber-100 text-amber-800 border-amber-200',
  },
  LATE_PAYMENT: {
    label: 'Thanh toán sau khi hết hạn',
    description: 'Khách hàng chuyển khoản sau thời hạn của mã QR thanh toán.',
    actionGuidance: 'Kiểm tra tồn kho trước khi duyệt giao hoặc hỗ trợ hoàn tiền cho khách qua ngân hàng.',
    priorityClass: 'bg-amber-100 text-amber-800 border-amber-200',
  },
  REFERENCE_REUSED: {
    label: 'Trùng mã tham chiếu giao dịch',
    description: 'Mã tham chiếu ngân hàng trong webhook đã được ghi nhận cho một giao dịch thanh toán khác.',
    actionGuidance: 'Kiểm tra ngay để tránh ghi nhận trùng cùng một khoản chuyển khoản cho nhiều đơn.',
    priorityClass: 'bg-rose-100 text-rose-800 border-rose-200',
  },
  ADDITIONAL_PAYMENT: {
    label: 'Phát hiện thanh toán bổ sung',
    description: 'Đơn hàng đã thanh toán trước đó nhưng nhận thêm thông báo thanh toán với mã tham chiếu mới.',
    actionGuidance: 'Đối chiếu giao dịch thừa trên sao kê payOS và hỗ trợ hoàn tiền phần chuyển dư.',
    priorityClass: 'bg-amber-100 text-amber-800 border-amber-200',
  },
  UNKNOWN_ORDER: {
    label: 'Không khớp đơn hàng nội bộ',
    description: 'Hệ thống nhận được sự kiện thanh toán nhưng không tìm thấy đơn tương ứng.',
    actionGuidance: 'Đối chiếu mã orderCode trên cổng payOS để tìm giao dịch liên quan.',
    priorityClass: 'bg-amber-100 text-amber-800 border-amber-200',
  },
  PAYMENT_CREATE_FAILED: {
    label: 'Khởi tạo thanh toán thất bại',
    description: 'Giao dịch gặp lỗi khi tạo liên kết thanh toán và chưa được đóng hoặc hoàn tất.',
    actionGuidance: 'Kiểm tra xem khách có phát sinh chuyển khoản thủ công không; nếu không cần tạo lại qua bot.',
    priorityClass: 'bg-rose-100 text-rose-800 border-rose-200',
  },
  DOUBLE_NOTIFICATION: {
    label: 'Thông báo trùng lặp (Duplicate Webhook)',
    description: 'Hệ thống nhận nhiều hơn 1 webhook cho cùng một mã giao dịch thanh toán payOS.',
    actionGuidance: 'Hệ thống đã kích hoạt khóa Idempotency, không thực hiện mua lại để tránh trừ tiền kép.',
    priorityClass: 'bg-blue-100 text-blue-800 border-blue-200',
  },
  UNRESOLVED_STATUS: {
    label: 'Trạng thái bất định (Timeout/Network)',
    description: 'Mất kết nối hoặc phản hồi timeout khi kiểm tra trạng thái với máy chủ payOS.',
    actionGuidance: 'Tuyệt đối không gửi lại lệnh mua sang SumiStore khi chưa xác định trạng thái thanh toán.',
    priorityClass: 'bg-amber-100 text-amber-800 border-amber-200',
  },
  MANUAL_REVIEW_REQUIRED: {
    label: 'Yêu cầu kiểm tra thủ công',
    description: 'Giao dịch được quản trị viên hoặc hệ thống an toàn gắn cờ xem xét đặc biệt.',
    actionGuidance: 'Kiểm tra đối chiếu với sao kê tài khoản ngân hàng thụ hưởng payOS.',
    priorityClass: 'bg-amber-100 text-amber-800 border-amber-200',
  },
};

export function getPaymentReconciliationMeta(
  reasonCode: string | null | undefined,
  status: PaymentState,
): ReconciliationMeta | null {
  if (reasonCode && RECONCILIATION_REASON_META[reasonCode]) {
    return RECONCILIATION_REASON_META[reasonCode];
  }
  if (status === 'PAYMENT_REVIEW') {
    return RECONCILIATION_REASON_META.MANUAL_REVIEW_REQUIRED;
  }
  if (status === 'FAILED') {
    return RECONCILIATION_REASON_META.PAYMENT_CREATE_FAILED;
  }
  return null;
}

export const COMPLIANCE_STATUS_META = {
  PLATFORM_COMPLIANCE_BLOCKED: {
    badge: 'Chưa tuân thủ Telegram Stars',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-300 ring-1 ring-amber-300/60 font-semibold',
    title: 'Cảnh báo tuân thủ nền tảng',
    description:
      'Sản phẩm nội dung số bán trong Bot hoặc Mini App cần dùng Telegram Stars. Thanh toán QR payOS trong chat bot đang chỉ được phép thử nghiệm và chưa thể mở bán chính thức.',
    shortNotice: 'Chưa thể mở bán trong chat bot bằng kênh này',
  },
};

// ==========================================
// P05 PURCHASE & DELIVERY FORMATTERS
// ==========================================

export const PURCHASE_STATE_META: Record<PurchaseUiState, StatusMeta> = {
  UNKNOWN: { label: 'Chưa xác định', badgeClass: 'bg-slate-100 text-slate-700 border-slate-200', dotClass: 'bg-slate-400', description: 'Chưa xác định kết quả mua' },
  NOT_STARTED: {
    label: 'Chưa mua',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
    dotClass: 'bg-slate-400',
    description: 'Chưa khởi tạo tác vụ mua hàng từ nhà cung cấp SumiStore',
  },
  QUEUED: {
    label: 'Chờ mua',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200 font-medium',
    dotClass: 'bg-blue-500 animate-pulse',
    description: 'Đã nhận thanh toán kiểm thử hợp lệ, đang xếp hàng chờ xử lý',
  },
  PURCHASING: {
    label: 'Đang mua',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200 font-medium',
    dotClass: 'bg-amber-500 animate-spin',
    description: 'Worker đang giữ lease job và đang gọi API SumiStore',
  },
  CONFIRMED: {
    label: 'Đã mua',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 font-semibold',
    dotClass: 'bg-emerald-500',
    description: 'SumiStore đã xác nhận trừ tiền và xuất key bản quyền thành công',
  },
  RECONCILING: {
    label: 'Cần đối soát',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-300 font-bold ring-1 ring-amber-400/60',
    dotClass: 'bg-amber-600 animate-pulse',
    description: 'Timeout mạng hoặc phản hồi không rõ ràng từ SumiStore. Không tự ý mua lại!',
    isAttention: true,
  },
  PURCHASE_FAILED: {
    label: 'Mua thất bại',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200 font-semibold',
    dotClass: 'bg-rose-500',
    description: 'Nhà cung cấp báo lỗi dứt khoát (Hết hàng / Lỗi mã SKU). Chuẩn bị hoàn tiền',
    isAttention: true,
  },
};

export const DELIVERY_STATE_META: Record<DeliveryUiState, StatusMeta> = {
  UNKNOWN: { label: 'Chưa xác định', badgeClass: 'bg-slate-100 text-slate-700 border-slate-200', dotClass: 'bg-slate-400', description: 'Chưa xác định kết quả giao' },
  NOT_STARTED: {
    label: 'Chưa giao',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
    dotClass: 'bg-slate-400',
    description: 'Chưa kích hoạt luồng gửi key cho khách',
  },
  READY: {
    label: 'Sẵn sàng giao',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200 font-medium',
    dotClass: 'bg-sky-500 animate-pulse',
    description: 'Key đã mã hóa xong, đang xếp hàng gửi qua Telegram bot',
  },
  DELIVERING: {
    label: 'Đang gửi bot',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200 font-medium',
    dotClass: 'bg-indigo-500 animate-pulse',
    description: 'Bot Telegram đang thực hiện lệnh gửi tin nhắn cho khách hàng',
  },
  DELIVERED: {
    label: 'Đã giao',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 font-semibold',
    dotClass: 'bg-emerald-500',
    description: 'Khách hàng đã nhận được tin nhắn chứa nội dung sản phẩm trong bot',
  },
  DELIVERY_FAILED: {
    label: 'Gửi thất bại',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200 font-semibold',
    dotClass: 'bg-rose-500',
    description: 'Bot không gửi được (Khách đã chặn bot hoặc chat bị xóa). Chỉ retry giao!',
    isAttention: true,
  },
  DELIVERY_UNCERTAIN: {
    label: 'Gửi bất định',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-300 font-bold ring-1 ring-amber-400/60',
    dotClass: 'bg-amber-600 animate-pulse',
    description: 'Mất kết nối với Telegram API. Chưa rõ khách đã nhận key chưa, nguy cơ gửi trùng!',
    isAttention: true,
  },
};

export const FULFILLMENT_DECISION_META: Record<
  FulfillmentDecisionGuidance,
  { title: string; instruction: string; warningLevel: 'info' | 'warning' | 'danger' | 'success' }
> = {
  WAIT_RECONCILING_NO_RETRY: {
    title: 'Chờ đối soát — Tuyệt đối không gửi lại lệnh mua',
    instruction:
      'Gặp timeout khi gọi SumiStore: Lệnh POST có thể đã được thực thi bên phía đối tác. Tuyệt đối không bấm mua lại mù quáng để tránh trừ tiền kép (double debit). Cần kiểm tra lịch sử đơn trên cổng đối tác trước.',
    warningLevel: 'warning',
  },
  DELIVERY_RETRY_ONLY_NO_PURCHASE: {
    title: 'Chỉ thử gửi lại Telegram — Không bao giờ mua lại từ đối tác',
    instruction:
      'SumiStore đã xuất key thành công và tiền đã bị trừ. Lỗi chỉ xảy ra khi gửi tin nhắn Telegram. Chỉ được phép thử gửi lại (Retry Delivery), không bao giờ thực hiện mua lại sản phẩm mới.',
    warningLevel: 'danger',
  },
  PURCHASE_FAILED_PREPARE_REFUND: {
    title: 'Mua thất bại dứt khoát — Chuyển sang hoàn tiền',
    instruction:
      'Nhà cung cấp trả về lỗi rõ ràng (ví dụ: hết hàng trong kho). Tiền chưa bị trừ bên SumiStore. Khóa đơn và chuyển sang quy trình hoàn trả tiền cho khách.',
    warningLevel: 'danger',
  },
  DELIVERY_UNCERTAIN_VERIFY_FIRST: {
    title: 'Trạng thái gửi bất định — Kiểm tra chat khách trước khi gửi lại',
    instruction:
      'Telegram API timeout khi gửi tin: Khách hàng có thể đã nhận được key trong ứng dụng. Quản trị viên cần kiểm tra tin nhắn khách trước khi bấm gửi lại để tránh gửi trùng lặp.',
    warningLevel: 'warning',
  },
  POLICY_BLOCKED_TEST_MODE: {
    title: 'Tạm dừng do chính sách nền tảng',
    instruction:
      'Giao dịch được thanh toán bằng QR payOS trong chat bot vi phạm chính sách Telegram Stars đối với sản phẩm số. Hệ thống khóa tác vụ mua tự động ra ngoài để bảo vệ tài khoản bot.',
    warningLevel: 'warning',
  },
  NORMAL_AUTOMATIC_FLOW: {
    title: 'Quy trình xử lý bình thường',
    instruction: 'Đơn hàng được worker tự động xử lý mua và giao hàng tuần tự.',
    warningLevel: 'info',
  },
};

export const ORDER_PURCHASE_STAGE_META: Record<string, StatusMeta> = {
  NOT_QUEUED: {
    ...PURCHASE_STATE_META.NOT_STARTED,
    label: 'Chưa mua nguồn',
    description: 'Chưa đưa vào hàng đợi mua hàng từ kho SumiStore.',
  },
  NOT_STARTED: {
    ...PURCHASE_STATE_META.NOT_STARTED,
    label: 'Chưa mua nguồn',
    description: 'Chưa khởi tạo tác vụ mua hàng từ nhà cung cấp SumiStore.',
  },
  QUEUED: {
    ...PURCHASE_STATE_META.QUEUED,
    label: 'Chờ mua nguồn',
    description: 'Đã thanh toán, đang xếp hàng chờ worker gọi kho SumiStore.',
  },
  PURCHASING: {
    ...PURCHASE_STATE_META.PURCHASING,
    label: 'Đang mua nguồn',
    description: 'Worker đang gọi đối tác SumiStore để xuất mã sản phẩm.',
  },
  RECONCILING: {
    ...PURCHASE_STATE_META.RECONCILING,
    label: 'Cần đối soát nguồn',
    description: 'Mất kết nối hoặc phản hồi chưa rõ từ SumiStore. Tuyệt đối không mua lại.',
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
    description: 'SumiStore đã xác nhận xuất mã sản phẩm thành công.',
  },
  CONFIRMED: {
    ...PURCHASE_STATE_META.CONFIRMED,
    label: 'Đã mua nguồn',
    description: 'SumiStore đã xác nhận xuất mã sản phẩm thành công.',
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
    description: 'Chưa bước vào khâu gửi mã sản phẩm qua Telegram.',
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

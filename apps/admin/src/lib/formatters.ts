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
  UNKNOWN: { label: 'Chưa xác định', badgeClass: 'bg-slate-100 text-slate-700 border-slate-200', dotClass: 'bg-slate-400', description: 'Chưa xác định trạng thái đơn' },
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
    label: 'Dữ liệu cũ (Stale)',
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
    label: 'Dữ liệu cũ (Stale)',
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
  UNKNOWN: { label: 'Chưa xác định', badgeClass: 'bg-slate-100 text-slate-700 border-slate-200', dotClass: 'bg-slate-400', description: 'Chưa xác định thanh toán' },
  PENDING_PAYMENT: {
    label: 'Chờ chuyển khoản',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    dotClass: 'bg-amber-500 animate-pulse',
    description: 'Khách hàng đang quét mã VietQR trong bot Telegram',
  },
  PENDING: {
    label: 'Chờ chuyển khoản',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    dotClass: 'bg-amber-500 animate-pulse',
    description: 'Khách hàng đang quét mã VietQR trong bot Telegram',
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
    description: 'Webhook payOS đã xác thực chữ ký SHA-256 thành công',
  },
  EXPIRED: {
    label: 'Hết hạn',
    badgeClass: 'bg-slate-100 text-slate-500 border-slate-200',
    dotClass: 'bg-slate-300',
    description: 'Đã quá thời hạn 15 phút quét mã VietQR',
  },
  CANCELED: {
    label: 'Đã hủy',
    badgeClass: 'bg-slate-100 text-slate-500 border-slate-200',
    dotClass: 'bg-slate-300',
    description: 'Đơn giao dịch đã bị hủy',
  },
  PAYMENT_REVIEW: {
    label: 'Cần đối soát',
    badgeClass: 'bg-amber-100 text-amber-800 border-amber-300 font-bold ring-1 ring-amber-400/50',
    dotClass: 'bg-amber-600 animate-pulse',
    description: 'Sai lệch số tiền, chữ ký hoặc trạng thái bất định, cần kiểm tra thủ công',
    isAttention: true,
  },
  FAILED: {
    label: 'Thất bại',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200 font-semibold',
    dotClass: 'bg-rose-500',
    description: 'Lỗi giao dịch hoặc cổng thanh toán payOS báo thất bại',
    isAttention: true,
  },
};

export interface ReconciliationMeta {
  label: string;
  description: string;
  actionGuidance: string;
  priorityClass: string;
}

export const RECONCILIATION_REASON_META: Record<ReconciliationReason, ReconciliationMeta> = {
  WEBHOOK_SIGNATURE_MISMATCH: {
    label: 'Sai lệch chữ ký Webhook (HMAC)',
    description: 'Chữ ký số SHA-256 trong header webhook không khớp với CHECKSUM_KEY cấu hình server.',
    actionGuidance: 'Tuyệt đối không xử lý đơn. Kiểm tra CHECKSUM_KEY và đối soát mã giao dịch trên cổng payOS.',
    priorityClass: 'bg-rose-100 text-rose-800 border-rose-200',
  },
  AMOUNT_MISMATCH: {
    label: 'Lệch số tiền thanh toán',
    description: 'Số tiền webhook payOS báo nhận khác với giá niêm yết đơn hàng lúc tạo mã QR.',
    actionGuidance: 'Không tự động đẩy mua hàng; đối chiếu số tiền thực tế khách đã chuyển khoản.',
    priorityClass: 'bg-rose-100 text-rose-800 border-rose-200',
  },
  LATE_PAYMENT: {
    label: 'Thanh toán sau khi hết hạn',
    description: 'Khách hàng chuyển khoản sau thời hạn 15 phút của mã QR thanh toán.',
    actionGuidance: 'Kiểm tra tồn kho trước khi duyệt giao hoặc hỗ trợ hoàn tiền cho khách qua ngân hàng.',
    priorityClass: 'bg-amber-100 text-amber-800 border-amber-200',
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

export const COMPLIANCE_STATUS_META = {
  PLATFORM_COMPLIANCE_BLOCKED: {
    badge: 'Chưa tuân thủ Telegram Stars',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-300 ring-1 ring-amber-300/60 font-semibold',
    title: 'Cảnh báo Tuân thủ Nền tảng (Platform Compliance Notice)',
    description:
      'Chính sách của Telegram bắt buộc các sản phẩm nội dung số bán bên trong Bot/Mini App phải sử dụng Telegram Stars (XTR). Việc gửi mã QR payOS (VND) trực tiếp trong chat bot đang ở chế độ THỬ NGHIỆM KỸ THUẬT (Test-Only / Sandbox) và bị gắn cờ PLATFORM_COMPLIANCE_BLOCKED đối với go-live thương mại.',
    shortNotice: 'Test-only: Chưa đạt chuẩn Stars để mở thương mại chính thức',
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
    label: 'Chờ mua (Queued)',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200 font-medium',
    dotClass: 'bg-blue-500 animate-pulse',
    description: 'Đã nhận thanh toán hợp lệ (TEST), đang xếp hàng chờ worker mua',
  },
  PURCHASING: {
    label: 'Đang mua (Purchasing)',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200 font-medium',
    dotClass: 'bg-amber-500 animate-spin',
    description: 'Worker đang giữ lease job và đang gọi API SumiStore',
  },
  CONFIRMED: {
    label: 'Đã mua (Confirmed)',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 font-semibold',
    dotClass: 'bg-emerald-500',
    description: 'SumiStore đã xác nhận trừ tiền và xuất key bản quyền thành công',
  },
  RECONCILING: {
    label: 'Cần đối soát (Reconciling)',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-300 font-bold ring-1 ring-amber-400/60',
    dotClass: 'bg-amber-600 animate-pulse',
    description: 'Timeout mạng hoặc phản hồi không rõ ràng từ SumiStore. Không tự ý mua lại!',
    isAttention: true,
  },
  PURCHASE_FAILED: {
    label: 'Mua thất bại (Failed)',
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
    label: 'Sẵn sàng giao (Ready)',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200 font-medium',
    dotClass: 'bg-sky-500 animate-pulse',
    description: 'Key đã mã hóa xong, đang xếp hàng gửi qua Telegram bot',
  },
  DELIVERING: {
    label: 'Đang gửi bot (Delivering)',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200 font-medium',
    dotClass: 'bg-indigo-500 animate-pulse',
    description: 'Bot Telegram đang thực hiện lệnh gửi tin nhắn cho khách hàng',
  },
  DELIVERED: {
    label: 'Đã giao (Delivered)',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 font-semibold',
    dotClass: 'bg-emerald-500',
    description: 'Khách hàng đã nhận được tin nhắn chứa nội dung sản phẩm trong bot',
  },
  DELIVERY_FAILED: {
    label: 'Gửi thất bại (Failed)',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200 font-semibold',
    dotClass: 'bg-rose-500',
    description: 'Bot không gửi được (Khách đã chặn bot hoặc chat bị xóa). Chỉ retry giao!',
    isAttention: true,
  },
  DELIVERY_UNCERTAIN: {
    label: 'Gửi bất định (Uncertain)',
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
    title: 'Bị khóa do tuân thủ chính sách nền tảng (PLATFORM_COMPLIANCE_BLOCKED)',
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

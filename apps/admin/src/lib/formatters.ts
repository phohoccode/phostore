import { OrderStatus, ProductStatus, BotHealth } from '@/types/dashboard-view';

/**
 * Format currency VND strictly according to project conventions.
 */
export function formatCurrencyVnd(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || isNaN(amount)) {
    return '0 ₫';
  }
  return new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
    maximumFractionDigits: 0,
  }).format(amount);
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

export interface StatusMeta {
  label: string;
  badgeClass: string;
  dotClass: string;
  description: string;
  isAttention?: boolean;
}

export const ORDER_STATUS_META: Record<OrderStatus, StatusMeta> = {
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
    label: 'Chưa xác định (Demo)',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
    dotClass: 'bg-slate-400',
    description: 'Chưa kết nối dịch vụ giám sát bot thật',
  },
};


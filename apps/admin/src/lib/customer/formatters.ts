/**
 * Customer UI Formatters and Localization (Vietnamese / Asia/Ho_Chi_Minh)
 * Standardized for customer-facing order views.
 */

import { CustomerOrderWebView } from '@sumistore/contracts';

/**
 * Format currency in Vietnamese Dong (VNĐ)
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
 * Format ISO datetime string in Asia/Ho_Chi_Minh (dd/MM/yyyy HH:mm)
 */
export function formatIctDateTime(isoString: string | null | undefined): string {
  if (!isoString) return '—';
  try {
    const date = new Date(isoString);
    if (isNaN(date.getTime())) return '—';

    const parts = new Intl.DateTimeFormat('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(date);

    const day = parts.find((p) => p.type === 'day')?.value ?? '';
    const month = parts.find((p) => p.type === 'month')?.value ?? '';
    const year = parts.find((p) => p.type === 'year')?.value ?? '';
    const hour = parts.find((p) => p.type === 'hour')?.value ?? '';
    const minute = parts.find((p) => p.type === 'minute')?.value ?? '';

    return `${day}/${month}/${year} ${hour}:${minute}`;
  } catch {
    return '—';
  }
}

export type CustomerOrderStatus = CustomerOrderWebView['status'];

export interface StatusMeta {
  label: string;
  badgeClass: string;
  dotClass: string;
  step: 1 | 2 | 3;
  stepDescription: string;
}

export const CUSTOMER_STATUS_META: Record<CustomerOrderStatus, StatusMeta> = {
  CANCELING: {
    label: 'Đang kiểm tra hủy',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    dotClass: 'bg-amber-500 animate-pulse',
    step: 1,
    stepDescription: 'Hệ thống đang xác minh trạng thái thanh toán để hủy đơn an toàn.',
  },
  CANCELED: {
    label: 'Đã hủy',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
    dotClass: 'bg-slate-400',
    step: 1,
    stepDescription: 'Đơn đã hủy và QR cũ không còn hiệu lực.',
  },
  PENDING_PAYMENT: {
    label: 'Chờ thanh toán',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    dotClass: 'bg-amber-500',
    step: 1,
    stepDescription: 'Đơn hàng đang chờ người mua hoàn tất thanh toán.',
  },
  PAID: {
    label: 'Đã thanh toán',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
    dotClass: 'bg-blue-500',
    step: 2,
    stepDescription: 'Thanh toán thành công. Đang tiếp nhận đơn hàng.',
  },
  PROCESSING: {
    label: 'Đang xử lý',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    dotClass: 'bg-indigo-500 animate-pulse',
    step: 2,
    stepDescription: 'Hệ thống đang chuẩn bị sản phẩm số cho bạn.',
  },
  DELIVERED: {
    label: 'Đã giao',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    dotClass: 'bg-emerald-500',
    step: 3,
    stepDescription: 'Sản phẩm đã sẵn sàng! Bạn có thể tải tệp ZIP ngay bên dưới.',
  },
  EXPIRED: {
    label: 'Hết hạn thanh toán',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
    dotClass: 'bg-slate-400',
    step: 1,
    stepDescription: 'Đơn hàng đã quá hạn thanh toán.',
  },
  ATTENTION: {
    label: 'Cần hỗ trợ',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    dotClass: 'bg-rose-500',
    step: 2,
    stepDescription: 'Đơn hàng gặp gián đoạn kỹ thuật. Vui lòng liên hệ hỗ trợ.',
  },
};

export interface CustomerErrorInfo {
  title: string;
  description: string;
  actionText: string;
  actionLink?: string;
}

export const CUSTOMER_ERROR_MESSAGES: Record<string, CustomerErrorInfo> = {
  UNAUTHORIZED: {
    title: 'Phiên truy cập đã hết hạn',
    description:
      'Phiên xem đơn hàng của bạn đã kết thúc. Vui lòng quay lại Telegram Bot để mở lại đơn.',
    actionText: 'Quay lại Telegram',
  },
  FORBIDDEN: {
    title: 'Yêu cầu không hợp lệ',
    description:
      'Liên kết không hợp lệ hoặc có sự sai lệch về nguồn gốc. Vui lòng mở lại từ Telegram Bot.',
    actionText: 'Quay lại Telegram',
  },
  NOT_FOUND: {
    title: 'Không thể mở đơn hàng này',
    description: 'Đơn hàng không tồn tại hoặc bạn không có quyền truy cập vào đơn hàng này.',
    actionText: 'Quay lại Telegram',
  },
  LINK_EXPIRED: {
    title: 'Liên kết đã hết hạn',
    description:
      'Liên kết đã quá 10 phút, đã được dùng hoặc đã bị thay thế khi bạn lấy danh sách đơn mới. Vào Telegram, gửi /donhang và mở liên kết trong tin nhắn mới nhất. Bấm lại liên kết cũ sẽ không có tác dụng.',
    actionText: 'Mở lại từ Telegram',
  },
  NOT_DELIVERED: {
    title: 'Sản phẩm chưa sẵn sàng',
    description:
      'Đơn hàng đang trong quá trình chuẩn bị. Bạn chỉ có thể tải xuống sau khi trạng thái hoàn tất.',
    actionText: 'Tải lại trang',
  },
  DELIVERY_UNCERTAIN: {
    title: 'Đang kiểm tra giao dịch',
    description:
      'Hệ thống đang đối soát trạng thái giao hàng. Vui lòng liên hệ quản trị viên để được hỗ trợ.',
    actionText: 'Liên hệ hỗ trợ',
  },
  ZIP_UNAVAILABLE: {
    title: 'Tệp chưa khả dụng',
    description:
      'Tệp dữ liệu sản phẩm chưa sẵn sàng để tải xuống. Vui lòng nhắn tin cho bot hỗ trợ để được hỗ trợ ngay.',
    actionText: 'Liên hệ hỗ trợ',
  },
  RATE_LIMITED: {
    title: 'Thao tác quá nhanh',
    description:
      'Bạn đã thực hiện quá nhiều yêu cầu trong thời gian ngắn. Vui lòng đợi ít phút rồi thử lại.',
    actionText: 'Thử lại sau',
  },
  SERVICE_UNAVAILABLE: {
    title: 'Hệ thống tạm thời bận',
    description: 'Máy chủ đang xử lý dữ liệu, vui lòng đợi trong giây lát rồi thử lại.',
    actionText: 'Thử lại',
  },
  NETWORK_ERROR: {
    title: 'Không thể kết nối',
    description: 'Kiểm tra kết nối mạng rồi thử lại.',
    actionText: 'Thử lại',
  },
  INTERNAL_ERROR: {
    title: 'Không thể mở đơn hàng',
    description: 'Đã xảy ra lỗi khi tải đơn hàng. Vui lòng thử lại sau.',
    actionText: 'Thử lại',
  },
  CONFLICT: {
    title: 'Đơn hàng vừa được cập nhật',
    description: 'Trạng thái đơn hàng đã thay đổi. Vui lòng tải lại để xem thông tin mới nhất.',
    actionText: 'Tải lại',
  },
};

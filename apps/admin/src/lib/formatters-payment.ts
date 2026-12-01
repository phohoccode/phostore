import type { PaymentState } from '@/types/dashboard-view';
import type { StatusMeta } from './formatters-date-money';

export const PAYMENT_STATE_META: Record<PaymentState, StatusMeta> = {
  CANCEL_PENDING: {
    label: 'Đang kiểm tra hủy',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    description: 'Đang xác minh hủy liên kết thanh toán',
    isAttention: true,
  },
  UNKNOWN: {
    label: 'Chưa xác định',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    description: 'Chưa xác định thanh toán',
  },
  PENDING: {
    label: 'Chờ chuyển khoản',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    description: 'Khách hàng đang quét mã VietQR hoặc chuyển khoản qua payOS',
  },
  CREATE_PENDING: {
    label: 'Đang khởi tạo QR',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    description: 'Đang kết nối cổng payOS để sinh mã VietQR',
  },
  CREATE_UNKNOWN: {
    label: 'Chưa rõ kết quả tạo QR',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    description: 'Chưa rõ trạng thái tạo liên kết thanh toán trên payOS',
    isAttention: true,
  },
  PAID: {
    label: 'Đã thanh toán',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    description: 'Đã xác nhận thanh toán thành công qua payOS',
  },
  EXPIRED: {
    label: 'Hết hạn',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
    description: 'Đã quá thời hạn quét mã VietQR',
  },
  CANCELED: {
    label: 'Đã hủy',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
    description: 'Giao dịch thanh toán đã bị hủy',
  },
  PAYMENT_REVIEW: {
    label: 'Cần đối soát',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    description: 'Sai lệch số tiền, liên kết hoặc trạng thái bất định, cần kiểm tra thủ công',
    isAttention: true,
  },
  FAILED: {
    label: 'Thất bại',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    description: 'Khởi tạo hoặc xử lý thanh toán thất bại, cần kiểm tra đối soát',
    isAttention: true,
  },
};

export const ORDER_PAYMENT_STAGE_META: Record<string, StatusMeta> = {
  PAID: {
    label: 'Đã thanh toán',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    description: 'Đã xác thực thu tiền thành công qua cổng thanh toán.',
  },
  PENDING_PAYMENT: {
    label: 'Chờ thanh toán',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    description: 'Khách hàng chưa hoàn tất chuyển khoản VietQR.',
  },
  PENDING: {
    label: 'Chờ thanh toán',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    description: 'Đang chờ khách hàng chuyển khoản qua payOS.',
  },
  CREATE_PENDING: {
    label: 'Đang khởi tạo QR',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    description: 'Đang kết nối cổng payOS để sinh liên kết thanh toán.',
  },
  CREATE_UNKNOWN: {
    label: 'Khởi tạo bất định',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    description: 'Chưa rõ kết quả khởi tạo liên kết thanh toán trên payOS.',
    isAttention: true,
  },
  PAYMENT_CANCELING: {
    label: 'Đang kiểm tra hủy',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    description: 'Đang xác minh yêu cầu hủy liên kết thanh toán.',
    isAttention: true,
  },
  CANCEL_PENDING: {
    label: 'Đang kiểm tra hủy',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    description: 'Đang xác minh yêu cầu hủy liên kết thanh toán.',
    isAttention: true,
  },
  PAYMENT_CANCELED: {
    label: 'Đã hủy',
    badgeClass: 'bg-slate-100 text-slate-500 border-slate-200',
    description: 'Giao dịch thanh toán đã bị hủy, chưa thu tiền.',
  },
  CANCELED: {
    label: 'Đã hủy',
    badgeClass: 'bg-slate-100 text-slate-500 border-slate-200',
    description: 'Giao dịch thanh toán đã bị hủy, chưa thu tiền.',
  },
  PAYMENT_EXPIRED: {
    label: 'Hết hạn thanh toán',
    badgeClass: 'bg-slate-100 text-slate-500 border-slate-200',
    description: 'Đã quá thời hạn quét mã thanh toán VietQR.',
  },
  EXPIRED: {
    label: 'Hết hạn thanh toán',
    badgeClass: 'bg-slate-100 text-slate-500 border-slate-200',
    description: 'Đã quá thời hạn quét mã thanh toán VietQR.',
  },
  PAYMENT_MISMATCH: {
    label: 'Lệch thông tin thanh toán',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    description: 'Số tiền hoặc thông tin giao dịch chưa khớp đơn hàng.',
    isAttention: true,
  },
  PAYMENT_RECONCILING: {
    label: 'Đang đối soát thanh toán',
    badgeClass: 'bg-amber-100 text-amber-800 border-amber-300',
    description: 'Đang chờ đối soát giao dịch với cổng payOS.',
    isAttention: true,
  },
  PAYMENT_REVIEW: {
    label: 'Cần đối soát thanh toán',
    badgeClass: 'bg-amber-100 text-amber-800 border-amber-300',
    description: 'Cần kiểm tra đối soát lại trạng thái thanh toán.',
    isAttention: true,
  },
  FAILED: {
    label: 'Thanh toán thất bại',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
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
    description:
      'Chữ ký xác thực từ cổng thanh toán không khớp với mã bảo mật đã cấu hình.',
    actionGuidance:
      'Tuyệt đối không xử lý đơn. Kiểm tra lại khóa bảo mật payOS và đối soát mã giao dịch trên cổng payOS.',
    priorityClass: 'bg-rose-100 text-rose-800 border-rose-200',
  },
  ASSOCIATION_MISMATCH: {
    label: 'Lệch thông tin liên kết đơn',
    description:
      'Kênh, chế độ, loại tiền tệ, chữ ký hoặc mã liên kết thanh toán payOS không khớp với giao dịch đã lưu.',
    actionGuidance:
      'Không cấp hàng tự động. Đối chiếu mã đơn và mã liên kết thanh toán trực tiếp trên cổng payOS.',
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
    description:
      'Trạng thái từ payOS không thể tự động xác nhận hoàn tất và đang ở diện cần xem xét.',
    actionGuidance:
      'Kiểm tra lịch sử giao dịch trên cổng payOS và sao kê ngân hàng trước khi quyết định.',
    priorityClass: 'bg-amber-100 text-amber-800 border-amber-200',
  },
  LATE_OR_CLOSED_PAYMENT: {
    label: 'Thanh toán đến sau khi đóng / hết hạn',
    description: 'Khách hàng chuyển khoản sau thời hạn mã QR hoặc sau khi giao dịch đã đóng/hủy.',
    actionGuidance:
      'Kiểm tra tồn kho và liên hệ hỗ trợ hoàn tiền hoặc xử lý theo quy trình đơn hàng.',
    priorityClass: 'bg-amber-100 text-amber-800 border-amber-200',
  },
  LATE_PAYMENT: {
    label: 'Thanh toán sau khi hết hạn',
    description: 'Khách hàng chuyển khoản sau thời hạn của mã QR thanh toán.',
    actionGuidance:
      'Kiểm tra tồn kho trước khi duyệt giao hoặc hỗ trợ hoàn tiền cho khách qua ngân hàng.',
    priorityClass: 'bg-amber-100 text-amber-800 border-amber-200',
  },
  REFERENCE_REUSED: {
    label: 'Trùng mã tham chiếu giao dịch',
    description:
      'Mã tham chiếu ngân hàng trong thông báo thanh toán đã được ghi nhận cho một giao dịch khác.',
    actionGuidance:
      'Kiểm tra ngay để tránh ghi nhận trùng cùng một khoản chuyển khoản cho nhiều đơn.',
    priorityClass: 'bg-rose-100 text-rose-800 border-rose-200',
  },
  ADDITIONAL_PAYMENT: {
    label: 'Phát hiện thanh toán bổ sung',
    description:
      'Đơn hàng đã thanh toán trước đó nhưng nhận thêm thông báo thanh toán với mã tham chiếu mới.',
    actionGuidance:
      'Đối chiếu giao dịch thừa trên sao kê payOS và hỗ trợ hoàn tiền phần chuyển dư.',
    priorityClass: 'bg-amber-100 text-amber-800 border-amber-200',
  },
  UNKNOWN_ORDER: {
    label: 'Không khớp đơn hàng nội bộ',
    description: 'Hệ thống nhận được thông báo thanh toán nhưng không tìm thấy đơn tương ứng.',
    actionGuidance: 'Đối chiếu mã giao dịch trên cổng payOS để tìm đơn liên quan.',
    priorityClass: 'bg-amber-100 text-amber-800 border-amber-200',
  },
  PAYMENT_CREATE_FAILED: {
    label: 'Khởi tạo thanh toán thất bại',
    description: 'Giao dịch gặp lỗi khi tạo liên kết thanh toán và chưa được đóng hoặc hoàn tất.',
    actionGuidance:
      'Kiểm tra xem khách có phát sinh chuyển khoản thủ công không; nếu không cần tạo lại đơn thanh toán mới.',
    priorityClass: 'bg-rose-100 text-rose-800 border-rose-200',
  },
  DOUBLE_NOTIFICATION: {
    label: 'Thông báo thanh toán trùng lặp',
    description: 'Hệ thống nhận nhiều hơn 1 thông báo cho cùng một mã giao dịch thanh toán payOS.',
    actionGuidance:
      'Hệ thống đã tự động chặn xử lý trùng lặp, không mua lại đơn để tránh trừ tiền hai lần.',
    priorityClass: 'bg-blue-100 text-blue-800 border-blue-200',
  },
  UNRESOLVED_STATUS: {
    label: 'Chưa rõ trạng thái (lỗi kết nối)',
    description: 'Mất kết nối hoặc quá thời gian chờ khi kiểm tra trạng thái với cổng thanh toán payOS.',
    actionGuidance:
      'Tuyệt đối không gửi lại lệnh mua sang nhà cung cấp khi chưa xác định trạng thái thanh toán.',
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

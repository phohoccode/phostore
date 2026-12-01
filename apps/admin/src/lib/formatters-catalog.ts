import type {
  BalanceFreshness,
  BotHealth,
  OrderStatus,
  ProductStatus,
  SyncState,
} from '@/types/dashboard-view';
import type { StatusMeta } from './formatters-date-money';

export const ORDER_STATUS_META: Record<OrderStatus, StatusMeta> = {
  CANCEL_PENDING: {
    label: 'Đang kiểm tra hủy',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    description: 'Đang xác minh hủy liên kết thanh toán',
    isAttention: true,
  },
  UNKNOWN: {
    label: 'Chưa xác định',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    description: 'Chưa xác định trạng thái đơn',
  },
  CREATE_PENDING: {
    label: 'Đang khởi tạo QR',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    description: 'Đang kết nối payOS để sinh mã VietQR',
  },
  CREATE_UNKNOWN: {
    label: 'Khởi tạo bất định',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    description: 'Chưa rõ trạng thái tạo link thanh toán trên payOS',
    isAttention: true,
  },
  EXPIRED: {
    label: 'Hết hạn',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
    description: 'Thanh toán đã hết hạn',
  },
  CANCELED: {
    label: 'Đã hủy',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
    description: 'Giao dịch thanh toán đã bị hủy',
  },
  PAYMENT_REVIEW: {
    label: 'Cần đối soát',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    description: 'Cần kiểm tra lại trạng thái thanh toán',
    isAttention: true,
  },
  FAILED: {
    label: 'Thất bại',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    description: 'Khởi tạo hoặc xử lý thanh toán thất bại',
    isAttention: true,
  },
  PURCHASED: {
    label: 'Đã mua hàng',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    description: 'Đã mua, chờ giao hàng',
  },
  DELIVERY_UNCERTAIN: {
    label: 'Chưa xác nhận giao',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    description: 'Kiểm tra kết quả gửi trước khi thử lại',
    isAttention: true,
  },
  PENDING_PAYMENT: {
    label: 'Chờ thanh toán',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    description: 'Khách hàng đang trong quá trình quét mã / thanh toán',
  },
  PAID: {
    label: 'Đã thanh toán',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
    description: 'Thanh toán đã xác nhận, sẵn sàng chờ xử lý',
  },
  QUEUED: {
    label: 'Đang chờ xử lý',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
    description: 'Đơn hàng đang chờ hệ thống tự động xử lý mua hàng',
  },
  PURCHASING: {
    label: 'Đang mua hàng',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    description: 'Đang kết nối nhà cung cấp để lấy sản phẩm',
  },
  RECONCILING: {
    label: 'Cần đối soát',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    description: 'Mất kết nối hoặc chưa rõ phản hồi từ nhà cung cấp, cần kiểm tra thủ công',
    isAttention: true,
  },
  PURCHASE_FAILED: {
    label: 'Mua hàng lỗi',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    description: 'Nhà cung cấp từ chối hoặc hết hàng, chờ duyệt hoàn tiền',
    isAttention: true,
  },
  DELIVERING: {
    label: 'Đang giao hàng',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
    description: 'Đang tiến hành bàn giao mã bản quyền / tài khoản cho khách',
  },
  DELIVERED: {
    label: 'Đã giao thành công',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    description: 'Đơn hàng hoàn tất và khách hàng đã nhận được sản phẩm',
  },
  DELIVERY_FAILED: {
    label: 'Giao hàng lỗi',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    description: 'Không giao được sản phẩm cho khách. Cần kiểm tra lại',
    isAttention: true,
  },
  REFUND_PENDING: {
    label: 'Chờ duyệt hoàn',
    badgeClass: 'bg-purple-50 text-purple-800 border-purple-200',
    description: 'Đã ghi nhận yêu cầu hoàn tiền, chờ quản trị viên xác nhận',
    isAttention: true,
  },
  REFUNDED: {
    label: 'Đã hoàn tiền',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    description: 'Tiền đã được hoàn lại tài khoản của khách hàng',
  },
};

export const PRODUCT_STATUS_META: Record<ProductStatus, StatusMeta> = {
  ACTIVE: {
    label: 'Đang bán',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    description: 'Hiển thị trên bot Telegram và web',
  },
  DISABLED: {
    label: 'Tạm ẩn',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    description: 'Tạm thời ngừng bán trên cửa hàng',
  },
  OUT_OF_STOCK: {
    label: 'Hết hàng',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    description: 'Nhà cung cấp tạm hết hàng',
  },
  UNKNOWN: {
    label: 'Chưa xác định',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    description: 'Chưa đồng bộ trạng thái từ nhà cung cấp',
  },
};

export const BOT_HEALTH_META: Record<BotHealth, StatusMeta> = {
  ONLINE: {
    label: 'Hoạt động ổn định',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    description: 'Bot Telegram đang phản hồi bình thường',
  },
  OFFLINE: {
    label: 'Mất kết nối',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    description: 'Bot không phản hồi lệnh hoặc mất kết nối nhận tin',
  },
  DEGRADED: {
    label: 'Phản hồi chậm',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    description: 'Thời gian phản hồi chậm (trên 3 giây) hoặc xử lý bị ùn ứ',
  },
  UNKNOWN: {
    label: 'Chưa có dữ liệu',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    description: 'Chưa nhận được tín hiệu kiểm tra trạng thái từ hệ thống',
  },
};

export const SYNC_STATE_META: Record<SyncState, StatusMeta> = {
  idle: {
    label: 'Sẵn sàng đồng bộ',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    description: 'Hệ thống sẵn sàng đồng bộ dữ liệu từ đối tác',
  },
  running: {
    label: 'Đang đồng bộ...',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
    description: 'Đang tải dữ liệu danh mục từ đối tác',
  },
  success: {
    label: 'Đồng bộ thành công',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    description: 'Đã cập nhật toàn bộ sản phẩm và giá vốn mới nhất',
  },
  partial_failure: {
    label: 'Đồng bộ một phần',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    description: 'Một số sản phẩm không cập nhật được do lỗi định dạng',
    isAttention: true,
  },
  failed: {
    label: 'Đồng bộ thất bại',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    description: 'Lỗi kết nối hoặc đối tác từ chối phản hồi',
    isAttention: true,
  },
  stale: {
    label: 'Dữ liệu cũ',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    description: 'Lần đồng bộ thành công gần nhất đã quá 60 phút',
    isAttention: true,
  },
};

export const BALANCE_FRESHNESS_META: Record<BalanceFreshness, StatusMeta> = {
  fresh: {
    label: 'Số dư mới nhất',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    description: 'Dữ liệu số dư vừa được cập nhật từ đối tác',
  },
  stale: {
    label: 'Dữ liệu cũ',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    description: 'Chưa cập nhật được số dư mới, hiển thị giá trị lần kiểm tra cuối',
    isAttention: true,
  },
  error: {
    label: 'Lỗi kiểm tra ví',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    description: 'Không thể kết nối đến máy chủ ví nhà cung cấp',
    isAttention: true,
  },
  unknown: {
    label: 'Chưa xác minh',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    description: 'Chưa có bản ghi đồng bộ số dư với đối tác',
  },
};

export const COMPLIANCE_STATUS_META = {
  PLATFORM_COMPLIANCE_BLOCKED: {
    badge: 'Chưa tuân thủ Telegram Stars',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    title: 'Cảnh báo tuân thủ nền tảng',
    description:
      'Sản phẩm nội dung số bán trong Bot hoặc Mini App cần dùng Telegram Stars. Thanh toán QR payOS trong chat bot đang chỉ được phép thử nghiệm và chưa thể mở bán chính thức.',
    shortNotice: 'Chưa thể mở bán trong chat bot bằng kênh này',
  },
};

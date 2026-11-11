/** Backend event/reason codes are diagnostics, never ordinary display labels. */
export function timelineEventLabel(kind: string): string {
  const exact: Record<string, string> = {
    CREATE_RESERVED: 'Khởi tạo yêu cầu thanh toán',
    LINK_CREATED: 'Đã tạo liên kết thanh toán payOS',
    CREATE_UNKNOWN: 'Khởi tạo link thanh toán bất định',
    WEBHOOK_PAID: 'Webhook xác nhận đã thanh toán',
    RECONCILE_PAID: 'Đối soát xác nhận đã thanh toán',
    WEBHOOK_CANCELED: 'Webhook ghi nhận hủy thanh toán',
    RECONCILE_CANCELED: 'Đối soát ghi nhận hủy thanh toán',
    WEBHOOK_EXPIRED: 'Webhook ghi nhận hết hạn',
    RECONCILE_EXPIRED: 'Đối soát ghi nhận hết hạn',
    EXPIRED: 'Quá hạn thanh toán',
    CUSTOMER_CANCEL_REQUESTED: 'Khách hàng yêu cầu hủy đơn',
    CANCEL_REQUIRES_REVIEW: 'Cần xác minh yêu cầu hủy',
    ASSOCIATION_MISMATCH: 'Lệch thông tin liên kết thanh toán',
    AMOUNT_MISMATCH: 'Lệch số tiền thanh toán',
    PROVIDER_REVIEW: 'Cổng thanh toán yêu cầu đối soát',
    LATE_OR_CLOSED_PAYMENT: 'Thanh toán đến muộn sau khi đóng',
    REFERENCE_REUSED: 'Trùng mã tham chiếu giao dịch',
    ADDITIONAL_PAYMENT: 'Phát hiện thanh toán bổ sung',
    UNKNOWN_ORDER: 'Thông báo thanh toán chưa khớp đơn',
    PURCHASE_STARTED: 'Bắt đầu mua từ nhà cung cấp',
    PURCHASE_RESULT: 'Kết quả mua từ nhà cung cấp',
    DELIVERY_STARTED: 'Bắt đầu gửi hàng qua Telegram',
    DELIVERY_SENT: 'Đã gửi hàng qua Telegram',
    DELIVERY_FAILED: 'Gửi hàng qua Telegram thất bại',
    DELIVERY_UNCERTAIN: 'Gửi hàng chưa xác nhận kết quả',
    RECOVERY_NOTIFICATION_STATE: 'Cập nhật thông báo cho khách',
  };
  if (exact[kind]) return exact[kind];
  if (kind.startsWith('CREATE_FAILURE')) return 'Lỗi khởi tạo liên kết thanh toán';
  if (kind.startsWith('WEBHOOK') || kind.startsWith('PAYMENT')) return 'Cập nhật thanh toán';
  if (kind.startsWith('CREATE')) return 'Cập nhật yêu cầu thanh toán';
  if (kind.startsWith('DELIVERY')) return 'Cập nhật giao hàng';
  if (kind.startsWith('PURCHASE')) return 'Cập nhật mua hàng';
  if (kind.startsWith('RECONCIL')) return 'Cập nhật đối soát';
  return 'Cập nhật xử lý';
}
export function domainReasonLabel(code: string): string {
  const labels: Record<string, string> = {
    AMOUNT_MISMATCH: 'Số tiền thanh toán chưa khớp. Cần đối soát.',
    ASSOCIATION_MISMATCH: 'Thông tin liên kết hoặc chữ ký thanh toán chưa khớp đơn hàng.',
    PROVIDER_REVIEW: 'Cổng payOS đánh dấu giao dịch cần đối soát thủ công.',
    LATE_OR_CLOSED_PAYMENT: 'Thanh toán được ghi nhận sau khi giao dịch đã hết hạn hoặc đóng.',
    LATE_PAYMENT: 'Thanh toán được ghi nhận sau thời hạn.',
    REFERENCE_REUSED: 'Mã tham chiếu ngân hàng đã được dùng cho giao dịch khác.',
    ADDITIONAL_PAYMENT: 'Phát hiện giao dịch thanh toán bổ sung cho đơn đã thanh toán.',
    UNKNOWN_ORDER: 'Nhận được sự kiện thanh toán nhưng không tìm thấy đơn tương ứng.',
    PAYMENT_CREATE_FAILED: 'Khởi tạo liên kết thanh toán payOS thất bại.',
    WEBHOOK_SIGNATURE_MISMATCH: 'Chưa xác minh được thông báo thanh toán.',
    BOT_BLOCKED: 'Không thể gửi tin do khách hàng đã chặn bot.',
    USER_UNAVAILABLE: 'Hiện không thể gửi tin đến khách hàng.',
    RATE_LIMITED: 'Đã chạm giới hạn gửi yêu cầu. Hãy chờ trước khi kiểm tra lại.',
    TRANSPORT_UNKNOWN: 'Chưa xác định kết quả kết nối. Cần đối soát kết quả trước khi thao tác.',
    OUT_OF_STOCK: 'Nguồn tạm hết hàng.',
    SUPPLIER_CONFIRMED_OUT_OF_STOCK: 'Nhà cung cấp xác nhận tạm hết hàng.',
    INSUFFICIENT_QTY: 'Nguồn không đủ số lượng yêu cầu.',
    PRODUCT_UNAVAILABLE: 'Sản phẩm tạm thời không khả dụng từ nguồn.',
    SUPPLIER_UNREACHABLE: 'Không thể kiểm tra nguồn hàng. Thử lại.',
    SUPPLIER_PRICE_CHANGED: 'Giá vốn nguồn đã thay đổi. Cần kiểm tra lại.',
    ADMIN_MANUAL_REVIEW: 'Đã chuyển sang hàng đợi xử lý đối soát.',
    DELIVERY_RETRY_UNSAFE: 'Chưa đủ điều kiện an toàn để thử giao lại.',
    MANUAL_REVIEW_UNAVAILABLE: 'Đơn hàng không ở trạng thái cần đánh dấu xử lý.',
    DELIVERY_INELIGIBLE: 'Đơn hàng không đủ điều kiện giao hàng tự động.',
    OWNER_REQUIRED: 'Chỉ Chủ cửa hàng (Owner) mới có quyền thực hiện thao tác này.',
    POLICY_BLOCKED_STARS_REQUIRED: 'Thao tác bị giới hạn bởi chính sách kênh thanh toán.',
    DETAIL_UNAVAILABLE: 'Chưa tải được chi tiết. Đóng và mở lại để thử lại.',
  };
  return labels[code] || 'Có thông tin cần kiểm tra. Hãy đối chiếu trạng thái hiện tại.';
}

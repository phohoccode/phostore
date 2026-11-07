/** Backend event/reason codes are diagnostics, never ordinary display labels. */
export function timelineEventLabel(kind: string): string {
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
    LATE_PAYMENT: 'Thanh toán được ghi nhận sau thời hạn.',
    WEBHOOK_SIGNATURE_MISMATCH: 'Chưa xác minh được thông báo thanh toán.',
    BOT_BLOCKED: 'Không thể gửi tin do khách hàng đã chặn bot.',
    USER_UNAVAILABLE: 'Hiện không thể gửi tin đến khách hàng.',
    RATE_LIMITED: 'Đã chạm giới hạn gửi yêu cầu. Hãy chờ trước khi kiểm tra lại.',
    TRANSPORT_UNKNOWN: 'Chưa xác định kết quả kết nối. Cần đối soát kết quả mua.',
    OUT_OF_STOCK: 'Nguồn tạm hết hàng.',
    INSUFFICIENT_QTY: 'Nguồn không đủ số lượng yêu cầu.',
    PRODUCT_UNAVAILABLE: 'Sản phẩm tạm thời không khả dụng từ nguồn.',
    SUPPLIER_UNREACHABLE: 'Không thể kiểm tra nguồn hàng. Thử lại.',
    SUPPLIER_PRICE_CHANGED: 'Giá vốn nguồn đã thay đổi. Cần kiểm tra lại.',
    ADMIN_MANUAL_REVIEW: 'Đã chuyển sang hàng đợi xử lý đối soát.',
    DELIVERY_RETRY_UNSAFE: 'Chưa đủ điều kiện an toàn để thử giao lại.',
    MANUAL_REVIEW_UNAVAILABLE: 'Đơn hàng không ở trạng thái cần đánh dấu xử lý.',
    OWNER_REQUIRED: 'Chỉ Chủ cửa hàng (Owner) mới có quyền thực hiện thao tác này.',
    POLICY_BLOCKED_STARS_REQUIRED: 'Thao tác bị giới hạn bởi chính sách kênh thanh toán.',
    DETAIL_UNAVAILABLE: 'Chưa tải được chi tiết. Đóng và mở lại để thử lại.',
  };
  return labels[code] || 'Có thông tin cần kiểm tra. Hãy đối chiếu trạng thái hiện tại.';
}

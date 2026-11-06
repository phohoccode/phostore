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
    TRANSPORT_UNKNOWN: 'Chưa xác định kết quả kết nối. Cần kiểm tra trạng thái hiện tại.',
    POLICY_BLOCKED_STARS_REQUIRED: 'Thao tác bị giới hạn bởi chính sách kênh thanh toán.',
    DETAIL_UNAVAILABLE: 'Chưa tải được chi tiết. Đóng và mở lại để thử lại.',
  };
  return labels[code] || 'Có thông tin cần kiểm tra. Hãy đối chiếu trạng thái hiện tại.';
}

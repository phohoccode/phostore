const CATALOG_PUBLISH_REASON_CODES = [
  'PRICE_REQUIRED',
  'COST_UNKNOWN',
  'MARGIN_BELOW_MINIMUM',
  'COST_INCREASE_REVIEW_REQUIRED',
  'SUPPLIER_DATA_STALE',
  'SUPPLIER_UNAVAILABLE',
  'STOCK_UNKNOWN',
  'OUT_OF_STOCK',
  'TITLE_APPROVAL_REQUIRED',
] as const;
type CatalogPublishReasonCode = (typeof CATALOG_PUBLISH_REASON_CODES)[number];

export function catalogPublishReasonCodes(value: unknown): CatalogPublishReasonCode[] {
  if (!Array.isArray(value)) return [];
  return CATALOG_PUBLISH_REASON_CODES.filter((code) => value.includes(code));
}

const labels: Record<CatalogPublishReasonCode, string> = {
  TITLE_APPROVAL_REQUIRED: 'duyệt tên hiển thị',
  PRICE_REQUIRED: 'giá bán hợp lệ',
  COST_UNKNOWN: 'giá vốn từ nhà cung cấp',
  MARGIN_BELOW_MINIMUM: 'biên lợi nhuận tối thiểu',
  COST_INCREASE_REVIEW_REQUIRED: 'xác nhận giá vốn tăng',
  SUPPLIER_DATA_STALE: 'đồng bộ dữ liệu nhà cung cấp mới',
  SUPPLIER_UNAVAILABLE: 'nhà cung cấp đang hoạt động',
  STOCK_UNKNOWN: 'tồn kho xác định',
  OUT_OF_STOCK: 'tồn kho còn hàng',
};

export function catalogPublishMessage(reasonCodes: unknown): string {
  const reasons = catalogPublishReasonCodes(reasonCodes).map((code) => labels[code]);
  return reasons.length
    ? `Chưa thể bật bán: cần kiểm tra ${reasons.join(', ')} rồi thử lại.`
    : 'Chưa thể bật bán: kiểm tra giá, tồn kho và đồng bộ lại nhà cung cấp rồi thử lại.';
}

export type CurrencyVnd = number;

export type OrderStatus =
  | 'PENDING_PAYMENT'
  | 'PAID'
  | 'QUEUED'
  | 'PURCHASING'
  | 'RECONCILING'
  | 'PURCHASE_FAILED'
  | 'DELIVERING'
  | 'DELIVERED'
  | 'DELIVERY_FAILED'
  | 'REFUND_PENDING'
  | 'REFUNDED';

export type ProductStatus = 'ACTIVE' | 'DISABLED' | 'OUT_OF_STOCK' | 'UNKNOWN';

export type BotHealth = 'ONLINE' | 'OFFLINE' | 'DEGRADED' | 'UNKNOWN';

export interface AdminOverview {
  ordersToday: number;
  paidOrdersToday: number;
  deliveredOrdersToday: number;
  attentionOrders: number;
  revenueVnd: CurrencyVnd;
  supplierCostVnd: CurrencyVnd;
  grossProfitVnd: CurrencyVnd;
  supplierBalanceVnd: CurrencyVnd | null;
  supplierBalanceCheckedAt: string | null;
  botHealth: BotHealth;
  dataUpdatedAt: string;
  // P02 extensions
  catalogSyncStatus?: SyncState;
  catalogLastSyncedAt?: string;
  catalogAttentionCount?: number;
  // P04 extensions
  paymentsSummary?: PaymentsSummary;
  paymentConnector?: PaymentConnectorStatus;
  // P05 extensions
  fulfillmentSummary?: FulfillmentSummary;
  fulfillmentHealth?: FulfillmentOperationalHealth;
}

export interface AdminProduct {
  id: string;
  title: string;
  categoryName: string;
  salePriceVnd: CurrencyVnd | null;
  supplierCostVnd: CurrencyVnd | null;
  availableStock: number | null;
  status: ProductStatus;
  lastSyncedAt: string | null;
  // P02 UI extensions
  customTitle?: string;
  description?: string;
  isPriceConfigured?: boolean; // false = Chưa thiết lập giá bán (onboarding state)
  supplierPriceChangeNote?: string | null; // e.g., "Giá vốn tăng 15.000 ₫"
  marginWarning?: string | null; // e.g., "Tỷ suất thấp < 15%"
  version?: number;
}

export interface AdminOrder {
  id: string;
  publicCode: string;
  customerLabel: string;
  productTitle: string;
  quantity: number;
  amountVnd: CurrencyVnd | null;
  status: OrderStatus;
  createdAt: string;
  // Extended timeline info for drawer detail
  customerTgId?: string;
  paymentChannel?: string;
  paymentId?: string;
  paymentStatus?: PaymentState;
  safePaymentRef?: string;
  // P05 purchase & delivery status
  purchaseState?: PurchaseUiState;
  deliveryState?: DeliveryUiState;
  supplierOrderId?: string | null;
  errorReason?: string | null;
  deliveredContent?: string | null;
  timeline?: Array<{
    step: string;
    time: string;
    status: 'completed' | 'current' | 'failed' | 'pending';
    note?: string;
  }>;
}

export interface AdminCustomer {
  id: string;
  telegramId: string;
  customerLabel: string;
  username?: string;
  totalOrders: number;
  totalSpentVnd: CurrencyVnd;
  lastOrderAt: string;
  status: 'ACTIVE' | 'BLOCKED' | 'NEW';
}

export type BalanceFreshness = 'fresh' | 'stale' | 'error' | 'unknown';

export interface AdminWalletInfo {
  supplierBalanceVnd: CurrencyVnd | null;
  supplierBalanceCheckedAt: string | null;
  lowBalanceThresholdVnd: CurrencyVnd;
  isLowBalance: boolean;
  // P02 UI extensions
  balanceFreshness?: BalanceFreshness;
  lastKnownGoodBalanceVnd?: CurrencyVnd | null;
  errorNote?: string | null;
  recentTransactions: Array<{
    id: string;
    orderCode: string;
    productTitle: string;
    amountVnd: CurrencyVnd;
    type: 'DEBIT_PURCHASE' | 'REFUND_CREDIT' | 'TOPUP';
    createdAt: string;
  }>;
}

export type SyncState = 'idle' | 'running' | 'success' | 'partial_failure' | 'failed' | 'stale';

export interface CatalogSyncInfo {
  status: SyncState;
  lastSyncedAt: string;
  totalItems: number;
  activeItems: number;
  outOfStockItems: number;
  attentionItems: number;
  message?: string;
}

export interface AdminSettings {
  botHealth: BotHealth;
  isBotSalesPaused: boolean;
  lowBalanceAlertThresholdVnd: CurrencyVnd;
  supplierEndpoint: string;
  payosChannelStatus: 'DISCONNECTED' | 'CONNECTED' | 'ERROR';
  autoReconcileIntervalMinutes: number;
  lastConfigSyncAt: string;
  // P02 extensions
  catalogSyncIntervalMinutes?: number;
  catalogSyncAutoEnabled?: boolean;
  // P04 extensions
  paymentConnector?: PaymentConnectorStatus;
  // P05 extensions
  fulfillmentHealth?: FulfillmentOperationalHealth;
}

export interface ChartDataPoint {
  time: string;
  revenue: number;
  profit: number;
  orders: number;
}

// ==========================================
// P04 PAYOS PAYMENTS & RECONCILIATION TYPES
// ==========================================

export type PaymentState =
  | 'PENDING_PAYMENT'
  | 'PENDING'
  | 'CREATE_PENDING'
  | 'CREATE_UNKNOWN'
  | 'PAID'
  | 'EXPIRED'
  | 'CANCELED'
  | 'PAYMENT_REVIEW'
  | 'FAILED';

export type PaymentChannel = 'PAYOS_VIETQR';

export type ReconciliationReason =
  | 'WEBHOOK_SIGNATURE_MISMATCH'
  | 'AMOUNT_MISMATCH'
  | 'LATE_PAYMENT'
  | 'DOUBLE_NOTIFICATION'
  | 'UNRESOLVED_STATUS'
  | 'MANUAL_REVIEW_REQUIRED';

export type ReconciliationPriority = 'URGENT' | 'HIGH' | 'MEDIUM' | 'LOW';

export interface PaymentTimelineStep {
  step: string;
  time: string;
  status: 'completed' | 'current' | 'failed' | 'pending';
  note?: string;
}

export interface AdminPayment {
  id: string;
  orderCode: string; // Mã đơn công khai, vd: SMS-261102-0941
  customerTg: string; // Telegram khách (rút gọn, vd: @nam_tech hoặc tg_849...)
  productTitle: string; // Tên gói dịch vụ
  amountVnd: CurrencyVnd; // Số tiền giao dịch (VND)
  status: PaymentState; // Trạng thái thanh toán
  createdAt: string; // Thời gian khởi tạo đơn & QR
  expiresAt: string; // Thời hạn thanh toán QR (e.g. +10-15 phút)
  paidAt?: string | null; // Thời điểm nhận webhook thành công
  payosOrderCode: number | string; // Mã đơn số định danh phía payOS (e.g. 1730559840)
  payosPaymentLinkId: string; // Link ID rút gọn payOS (e.g. pl_9f82a17b...)
  safeTransactionRef: string; // Mã tham chiếu an toàn (e.g. PAYOS-TX-849201)
  webhookReceivedAt?: string | null; // Thời điểm nhận webhook HMAC
  isChecksumVerified: boolean; // Đã xác thực chữ ký số HMAC SHA-256
  isIdempotentProcessed: boolean; // Khóa Idempotency đã bảo vệ chống xử lý trùng lặp
  reconciliationReason?: ReconciliationReason | null; // Lý do đưa vào hàng chờ đối soát
  reconciliationPriority?: ReconciliationPriority; // Mức độ ưu tiên xử lý
  reconciliationAction?: string | null; // Hướng dẫn xử lý cho quản trị viên
  complianceStatus: 'PLATFORM_COMPLIANCE_BLOCKED'; // Cảnh báo bắt buộc: Bán hàng số trong Telegram Bot bằng QR vi phạm chính sách Stars
  isTestMode: boolean; // Cờ khẳng định chế độ kiểm thử nội bộ (Test-Only)
  fulfillmentStatus?: string; // P05 onward fulfillment status for verified paid orders
  timeline: PaymentTimelineStep[]; // Quy trình 5 bước: Order -> QR created -> payOS webhook -> Verified -> Ready for P05
}

export interface PaymentsSummary {
  pendingCount: number; // Đang chờ chuyển khoản
  paidCount: number; // Đã thanh toán thành công
  expiredCount: number; // Hết hạn / Đã hủy
  reviewCount: number; // Cần đối soát (PAYMENT_REVIEW + FAILED)
  totalCollectedVnd: CurrencyVnd; // Tổng tiền đã thanh toán (VND)
  pendingAmountVnd: CurrencyVnd; // Tiền đang chờ xử lý (VND)
  totalPayments?: number;
  paidAmountVnd?: CurrencyVnd;
  failedCount?: number;
  reconciliationCount?: number;
}

export interface PaymentConnectorStatus {
  payosStatus: 'SANDBOX_READY' | 'CONNECTED' | 'DISCONNECTED' | 'ERROR';
  webhookStatus: 'READY' | 'DEGRADED' | 'DISCONNECTED';
  botQrStatus: 'TEST_ONLY' | 'DISABLED';
  complianceStatus: 'PLATFORM_COMPLIANCE_BLOCKED';
  environment: 'TEST_SANDBOX';
  lastWebhookPingAt?: string;
  notice: string;
}

// ==========================================
// P05 PURCHASE, DELIVERY & FULFILLMENT TYPES
// ==========================================

export type PurchaseUiState =
  | 'NOT_STARTED'
  | 'QUEUED'
  | 'PURCHASING'
  | 'RECONCILING'
  | 'PURCHASE_FAILED'
  | 'CONFIRMED';

export type DeliveryUiState =
  | 'NOT_STARTED'
  | 'READY'
  | 'DELIVERING'
  | 'DELIVERED'
  | 'DELIVERY_FAILED'
  | 'DELIVERY_UNCERTAIN';

export type FulfillmentDecisionGuidance =
  | 'WAIT_RECONCILING_NO_RETRY' // Đang chờ đối soát - Tuyệt đối không gửi lại lệnh mua
  | 'DELIVERY_RETRY_ONLY_NO_PURCHASE' // Chỉ thử gửi lại Telegram, KHÔNG BAO GIỜ mua lại
  | 'PURCHASE_FAILED_PREPARE_REFUND' // Mua thất bại dứt khoát - Chuẩn bị hoàn tiền
  | 'DELIVERY_UNCERTAIN_VERIFY_FIRST' // Gửi bất định - Kiểm tra chat trước để tránh gửi trùng
  | 'POLICY_BLOCKED_TEST_MODE' // Bị chặn do chính sách Telegram Stars
  | 'NORMAL_AUTOMATIC_FLOW'; // Chu trình bình thường

export interface FulfillmentTimelineStep {
  step: string;
  time: string;
  status: 'completed' | 'current' | 'failed' | 'pending';
  note?: string;
  isWarning?: boolean;
}

export interface FulfillmentUiRow {
  id: string;
  orderId: string;
  publicCode: string;
  productTitle: string;
  customerTg: string; // Tên Telegram khách an toàn (ví dụ: @nam_tech hoặc tg_849...)
  quantity: number;
  amountVnd: CurrencyVnd;
  paymentState: string; // ví dụ: "PAID (TEST)"
  purchaseState: PurchaseUiState;
  deliveryState: DeliveryUiState;
  mode: 'TEST' | 'LIVE';
  needsAttention: boolean;
  safeReasonCode: string | null;
  safeReasonMessage?: string | null;
  supplierRef?: string | null; // Mã yêu cầu SumiStore đã che bớt bí mật (e.g. SUMI-REQ-9942)
  attempts: number;
  createdAt: string;
  updatedAt: string;
  deliveredAt?: string | null;
  decisionGuidance?: FulfillmentDecisionGuidance;
  timeline: FulfillmentTimelineStep[];
}

export interface FulfillmentSummary {
  queuedCount: number; // Chờ mua
  purchasingCount: number; // Đang mua
  deliveredCount: number; // Đã giao
  attentionCount: number; // Cần đối soát / xử lý
  totalProcessedCount: number;
}

export interface FulfillmentOperationalHealth {
  workerMode: 'TEST_ONLY' | 'LIVE';
  purchaseEnabled: boolean; // false
  supplierIdempotencyVerified: boolean; // false
  complianceStatus: 'PLATFORM_COMPLIANCE_BLOCKED';
  activeLeases: number;
  lastJobProcessedAt: string | null;
  notice: string;
}

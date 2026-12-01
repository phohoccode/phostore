import type {
  AdminOrderPaymentStatus,
  AdminOrderState,
  FulfillmentAllowedActions,
  FulfillmentDecisionGuidance as ContractFulfillmentDecisionGuidance,
  PaymentPolicy,
  PurchaseInputs,
} from '@sumistore/contracts';

export type CurrencyVnd = number;

export type OrderStatus = AdminOrderState;

export type ProductStatus = 'ACTIVE' | 'DISABLED' | 'OUT_OF_STOCK' | 'UNKNOWN';

export type BotHealth = 'ONLINE' | 'OFFLINE' | 'DEGRADED' | 'UNKNOWN';

export interface AdminOverview {
  ordersToday: number;
  paidOrdersToday: number;
  deliveredOrdersToday: number;
  attentionOrders: number;
  revenueVnd: CurrencyVnd;
  supplierCostVnd: CurrencyVnd | null;
  grossProfitVnd: CurrencyVnd | null;
  isLowBalance?: boolean | null;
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
  stockStatus?: 'IN_STOCK' | 'OUT_OF_STOCK' | 'UNKNOWN' | 'INSUFFICIENT_QTY';
  effectiveSellable?: boolean;
  supplierAvailability?: {
    status: string;
    reason: string | null;
    source: string | null;
    checkedAt: string | null;
    freshness: 'FRESH' | 'STALE' | 'UNKNOWN';
    stockQty: number | null;
  };
  warnings?: string[];
  status: ProductStatus;
  isPublished?: boolean;
  lastSyncedAt: string | null;
  // P02 UI extensions
  customTitle?: string;
  description?: string;
  isPriceConfigured?: boolean; // false = Chưa thiết lập giá bán (onboarding state)
  supplierPriceChangeNote?: string | null; // e.g., "Giá vốn tăng 15.000 ₫"
  marginWarning?: string | null; // e.g., "Tỷ suất thấp < 15%"
  version?: number;
  websiteImageUrl?: string | null;
  supplier?: { externalId: string; title: string; description: string | null; active: boolean; id?: string };
  supplierId?: string;
  productType?: string;
  deliveryType?: 'AUTO' | 'MANUAL' | string;
  purchaseRequirements?: any;
  usageInstructions?: string | null;
  warrantyPolicy?: string | null;
}

export interface AdminOrder {
  id: string;
  publicCode: string;
  storeProductId?: string | null;
  customerLabel: string;
  productTitle: string;
  quantity: number;
  amountVnd: CurrencyVnd | null;
  status: OrderStatus;
  createdAt: string;
  updatedAt?: string;
  /** Payment confirmation timestamp when recognized as PAID */
  paidAt?: string | null;
  /** Sales channel origin */
  channel?: 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN';
  deliveryChannel?: 'WEBSITE' | 'TELEGRAM' | 'UNKNOWN';
  needsAttention?: boolean;
  // Extended timeline info for drawer detail
  customerTgId?: string | null;
  paymentChannel?: string;
  paymentMode?: 'TEST' | 'LIVE' | 'UNKNOWN';
  detailError?: string;
  detailLoading?: boolean;
  paymentId?: string | null;
  paymentIntentId?: string | null;
  payosOrderCode?: number | null;
  paymentStatus?: PaymentState;
  safePaymentRef?: string | null;
  // P05 purchase & delivery status
  purchaseState?: PurchaseUiState;
  deliveryState?: DeliveryUiState;
  refundState?: 'NONE' | 'REFUND_PENDING' | 'REFUNDED' | 'UNKNOWN';
  deliveredAt?: string | null;
  supplierOrderId?: string | null;
  errorReason?: string | null;
  safeReasonCode?: string | null;
  allowedActions?: FulfillmentAllowedActions;
  deliveredContent?: string | null;
  purchaseInputs?: PurchaseInputs | null;
  timeline?: Array<{
    id?: string;
    step: string;
    time: string;
    status: 'completed' | 'current' | 'failed' | 'pending';
    note?: string;
    referenceHash?: string | null;
  }>;
}

export interface AdminCustomer {
  id: string;
  telegramId: string;
  customerLabel: string;
  username?: string;
  identityState?: 'RECORDED' | 'NOT_COLLECTED' | 'REDACTED';
  totalOrders: number;
  totalSpentVnd: CurrencyVnd | null;
  lastOrderAt: string;
  status: 'ACTIVE' | 'BLOCKED' | 'NEW';
}

export type BalanceFreshness = 'fresh' | 'stale' | 'error' | 'unknown';

export interface AdminWalletInfo {
  supplierBalanceVnd: CurrencyVnd | null;
  supplierBalanceCheckedAt: string | null;
  lowBalanceThresholdVnd: CurrencyVnd;
  isLowBalance: boolean | null;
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
  lastSyncedAt: string | null;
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
  cost: number | null;
  profit: number | null;
  orders: number;
}

// ==========================================
// P04 PAYOS PAYMENTS & RECONCILIATION TYPES
// ==========================================

export type PaymentState = AdminOrderPaymentStatus;

export type PaymentChannel = 'PAYOS_VIETQR';

export type ReconciliationReason =
  | 'WEBHOOK_SIGNATURE_MISMATCH'
  | 'ASSOCIATION_MISMATCH'
  | 'AMOUNT_MISMATCH'
  | 'PROVIDER_REVIEW'
  | 'LATE_PAYMENT'
  | 'LATE_OR_CLOSED_PAYMENT'
  | 'REFERENCE_REUSED'
  | 'ADDITIONAL_PAYMENT'
  | 'UNKNOWN_ORDER'
  | 'PAYMENT_CREATE_FAILED'
  | 'DOUBLE_NOTIFICATION'
  | 'UNRESOLVED_STATUS'
  | 'MANUAL_REVIEW_REQUIRED';

export type ReconciliationPriority = 'URGENT' | 'HIGH' | 'MEDIUM' | 'LOW';

export interface PaymentTimelineStep {
  id?: string;
  step: string;
  time: string;
  status: 'completed' | 'current' | 'failed' | 'pending';
  note?: string;
  referenceHash?: string | null;
}

export interface AdminPayment {
  id: string;
  orderId: string;
  orderCode: string;
  customerTg: string | null;
  customerIdMasked?: string | null;
  productTitle: string;
  quantity?: number;
  amountVnd: CurrencyVnd;
  status: PaymentState;
  createdAt: string;
  updatedAt?: string;
  expiresAt: string | null;
  paidAt?: string | null;
  payosOrderCode: number | string | null;
  payosPaymentLinkId: string | null;
  safeTransactionRef: string | null;
  salesChannel?: 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN';
  webhookReceivedAt?: string | null;
  signatureVerified: boolean | null;
  idempotentProcessed: boolean | null;
  reconciliationReason?: string | null;
  reconciliationPriority?: ReconciliationPriority;
  reconciliationAction?: string | null;
  complianceStatus: PaymentPolicy;
  isTestMode: boolean;
  refundState?: 'NONE' | 'REFUND_PENDING' | 'REFUNDED' | 'UNKNOWN';
  needsReview?: boolean;
  fulfillmentStatus?: string;
  timeline: PaymentTimelineStep[];
  detailLoading?: boolean;
  detailError?: string | null;
}

export interface PaymentsSummary {
  totalCount: number;
  pendingCount: number; // PENDING + CREATE_PENDING + CREATE_UNKNOWN
  paidCount: number; // PAID
  expiredCount: number; // EXPIRED
  canceledCount: number; // CANCELED
  failedCount: number; // FAILED
  reviewCount: number; // Canonical reconciliation queue count (PAYMENT_REVIEW + unclosed FAILED)
  totalCollectedVnd: CurrencyVnd;
  pendingAmountVnd: CurrencyVnd;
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
  | 'UNKNOWN'
  | 'NOT_STARTED'
  | 'QUEUED'
  | 'PURCHASING'
  | 'RECONCILING'
  | 'PURCHASE_FAILED'
  | 'CONFIRMED';

export type DeliveryUiState =
  | 'UNKNOWN'
  | 'NOT_STARTED'
  | 'READY'
  | 'DELIVERING'
  | 'DELIVERED'
  | 'DELIVERY_FAILED'
  | 'DELIVERY_UNCERTAIN';

export type FulfillmentDecisionGuidance = ContractFulfillmentDecisionGuidance;

export interface FulfillmentTimelineStep {
  id?: string;
  step: string;
  time: string;
  status: 'completed' | 'current' | 'failed' | 'pending';
  note?: string;
  referenceHash?: string | null;
  isWarning?: boolean;
}

export interface FulfillmentUiRow {
  detailLoading?: boolean;
  detailError?: string | null;
  id: string;
  orderId: string;
  publicCode: string;
  salesChannel?: 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN';
  deliveryChannel?: 'WEBSITE' | 'TELEGRAM' | 'UNKNOWN';
  deliveryEvidence?: 'VERIFIED' | 'UNVERIFIED' | 'NOT_DELIVERED';
  readyToDownload?: boolean;
  productTitle: string;
  customerTg: string | null;
  customerIdMasked?: string | null;
  quantity: number;
  amountVnd: CurrencyVnd | null;
  paymentState: string;
  purchaseState: PurchaseUiState;
  deliveryState: DeliveryUiState;
  mode: 'TEST' | 'LIVE';
  needsAttention: boolean;
  safeReasonCode: string | null;
  safeReasonMessage?: string | null;
  supplierRef?: string | null;
  purchaseAttemptCount?: number;
  deliveryAttemptCount?: number;
  attempts: number;
  createdAt: string;
  updatedAt: string;
  deliveredAt?: string | null;
  refundState?: 'NONE' | 'REFUND_PENDING' | 'REFUNDED' | 'UNKNOWN';
  reconciliationCaseStatus?: 'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED' | null;
  allowedActions?: FulfillmentAllowedActions;
  decisionGuidance?: FulfillmentDecisionGuidance;
  recoveryNotification?: {
    state: string;
    attempts: number;
    sentAt: string | null;
    lastErrorCode: string | null;
  } | null;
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

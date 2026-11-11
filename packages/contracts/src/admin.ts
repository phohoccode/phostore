import type { CatalogWalletDto } from './catalog.js';

export type AdminOrderPaymentStatus =
  | 'CREATE_PENDING'
  | 'CREATE_UNKNOWN'
  | 'PENDING'
  | 'PAID'
  | 'EXPIRED'
  | 'CANCELED'
  | 'PAYMENT_REVIEW'
  | 'FAILED'
  | 'UNKNOWN';
export type AdminOrderMode = 'TEST' | 'LIVE' | 'UNKNOWN';
export type AdminOrderState =
  | 'PENDING_PAYMENT'
  | 'PAID'
  | 'QUEUED'
  | 'PURCHASING'
  | 'RECONCILING'
  | 'PURCHASE_FAILED'
  | 'PURCHASED'
  | 'DELIVERING'
  | 'DELIVERED'
  | 'DELIVERY_FAILED'
  | 'DELIVERY_UNCERTAIN'
  | 'REFUND_PENDING'
  | 'REFUNDED'
  | 'UNKNOWN';
export type AdminOrderPurchaseStatus =
  | 'NOT_STARTED'
  | 'QUEUED'
  | 'PURCHASING'
  | 'RECONCILING'
  | 'PURCHASE_FAILED'
  | 'PURCHASED'
  | 'UNKNOWN';
export type AdminOrderDeliveryState =
  'NOT_STARTED' | 'DELIVERING' | 'DELIVERED' | 'DELIVERY_FAILED' | 'DELIVERY_UNCERTAIN' | 'UNKNOWN';

export type AdminOrderDto = {
  id: string;
  publicCode: string;
  productTitle: string | null;
  quantity: number;
  amountVnd: number | null;
  createdAt: string;
  updatedAt: string;
  orderState: AdminOrderState;
  paymentStatus: AdminOrderPaymentStatus;
  channel: 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN';
  mode: AdminOrderMode;
  purchaseStatus: AdminOrderPurchaseStatus;
  fulfillmentState: string;
  deliveryState: AdminOrderDeliveryState;
  refundState: 'NONE' | 'REFUND_PENDING' | 'REFUNDED' | 'UNKNOWN';
  needsAttention: boolean;
};

export type AdminOrderTimelineEvent = {
  id: string;
  kind: string;
  previousState: string | null;
  nextState: string | null;
  reasonCode: string | null;
  referenceHash: string | null;
  createdAt: string;
};

export type AdminOrderDetail = AdminOrderDto & {
  paymentIntentId: string | null;
  paymentId: string | null;
  customerRef: string;
  timeline: AdminOrderTimelineEvent[];
};

export type OrderResolutionState =
  | 'NONE' | 'NEEDS_REVIEW' | 'RECONCILING' | 'SUPPLIER_UNKNOWN'
  | 'REFUND_REQUESTED' | 'REFUND_REVIEW' | 'REFUND_PENDING_CONFIRMATION'
  | 'REFUNDED' | 'RESOLVED_DELIVERED';
export type RefundRequestStatus = 'REQUESTED' | 'REVIEW' | 'PENDING_CONFIRMATION' | 'REFUNDED' | 'REJECTED';
export type AdminOrderResolutionDto = {
  orderId: string;
  publicCode: string;
  /** Immutable order snapshots safe for the Admin resolution queue. */
  productTitle: string | null;
  quantity: number;
  amountVnd: number;
  currency: 'VND';
  capturedAmountVnd: number | null;
  capturedCurrency: 'VND' | null;
  paymentState: string;
  purchaseState: string;
  fulfillmentState: string;
  refundState: 'NONE' | 'REFUND_PENDING' | 'REFUNDED';
  resolutionState: OrderResolutionState;
  refundRequest: { id: string; status: RefundRequestStatus; amountVnd: number; createdAt: string; updatedAt: string } | null;
  canRequestRefund: boolean;
  canReview: boolean;
  canRecordRefund: boolean;
  canVerifyRefund: boolean;
  needsAttention: boolean;
  timeline: Array<{ action: string; actor: string | null; createdAt: string }>;
  revision: number | null;
  lastUpdatedAt: string;
  recoveryNotice: { event: string; state: string; updatedAt: string } | null;
  supplierEvidenceRedacted: { purchaseState: string; attemptCount: number } | null;
  stockFreshness: { status: string | null; checkedAt: string | null; source: string | null } | null;
  canRetryDelivery: boolean;
  slaDueAt: string | null;
  slaOverdue: boolean;
};

export type AdminOrderPage = {
  items: AdminOrderDto[];
  page: number;
  limit: number;
  total: number;
};

export type AdminCustomerDto = {
  customerRef: string;
  displayName: string;
  username: string | null;
  telegramIdMasked: string | null;
  identityState: 'RECORDED' | 'NOT_COLLECTED' | 'REDACTED';
  telegramProfileUpdatedAt: string | null;
  createdAt: string;
  orderCount: number;
  paidOrderCount: number;
  deliveredOrderCount: number;
  testOrderCount: number;
  liveOrderCount: number;
  testSpendVnd: number;
  liveSpendVnd: number;
  unknownSpendVnd: number | null;
};

export type AdminCustomerDetail = AdminCustomerDto & {
  recentOrders: AdminOrderDto[];
};

export type AdminCustomerPage = {
  items: AdminCustomerDto[];
  page: number;
  limit: number;
  total: number;
};

export type AdminOverviewDto = {
  range: { from: string; to: string; timeZone: 'Asia/Ho_Chi_Minh' };
  orders: { total: number; paid: number; delivered: number; attention: number };
  paidAmountVnd: { test: number; live: number; unknown: number | null };
  estimatedSupplierCostVnd: number | null;
  estimatedGrossProfitVnd: number | null;
  supplierBalance: CatalogWalletDto;
  workerState: 'UNKNOWN' | 'ONLINE' | 'OFFLINE' | 'DEGRADED';
  dataUpdatedAt: string;
};

export type CatalogSchedulerDto = {
  status: 'UNKNOWN' | 'DISABLED' | 'RUNNING' | 'IDLE' | 'ERROR' | 'UNAVAILABLE';
  lastHeartbeatAt: string | null;
  nextRunAt: string | null;
  lastError: string | null;
  lastSuccessAt?: string | null;
  lastRunStatus?: string | null;
  appliedIntervalSeconds?: number;
  configSource?: 'env' | 'admin';
};
export type AdminSettingsDto = {
  available: boolean;
  values: {
    integrationMode: 'live' | 'offline';
    salesMaintenance: boolean;
    paymentRuntimeMode: 'disabled' | 'test' | 'live';
    purchaseRuntimeMode: 'disabled' | 'test' | 'live';
    botPollingEnabled: boolean;
    catalogSyncIntervalSeconds: number;
    supplierDataMaxAgeSeconds: number;
    catalogScheduler?: CatalogSchedulerDto;
  } | null;
  updatedAt: string | null;
};

export type AdminSettingsPatch = {
  salesMaintenance: boolean;
  catalogSyncIntervalSeconds?: number;
};

export type AdminRangeQuery = { from?: string; to?: string };

export type OverviewTimelineRange = 'today' | 'last7days' | 'last30days';
export interface OverviewTimelinePoint {
  time: string;
  timestamp: string;
  revenueVnd: number;
  costVnd: number | null;
  profitVnd: number | null;
  orderCount: number;
}
export interface OverviewTimeline {
  range: { from: string; to: string; granularity: 'hour' | 'day'; timeZone: 'Asia/Ho_Chi_Minh' };
  timeline: OverviewTimelinePoint[];
}

import type { CatalogSupplierId, CatalogWalletDto, PurchaseInputs } from './catalog.js';
import type { FulfillmentAllowedActions } from './fulfillment.js';
import type { PaymentStatus } from './payment.js';
import type { DeliveryChannelFields, DeliveryEventFields } from './channels.js';

export type AdminOrderPaymentStatus = PaymentStatus | 'UNKNOWN';
export type AdminOrderMode = 'TEST' | 'LIVE' | 'UNKNOWN';
export const ADMIN_ORDER_STATES = [
  'PENDING_PAYMENT',
  'CREATE_PENDING',
  'CREATE_UNKNOWN',
  'CANCEL_PENDING',
  'PAID',
  'PAYMENT_REVIEW',
  'EXPIRED',
  'CANCELED',
  'FAILED',
  'QUEUED',
  'PURCHASING',
  'RECONCILING',
  'PURCHASE_FAILED',
  'PURCHASED',
  'DELIVERING',
  'DELIVERED',
  'DELIVERY_FAILED',
  'DELIVERY_UNCERTAIN',
  'REFUND_PENDING',
  'REFUNDED',
  'UNKNOWN',
] as const;
export type AdminOrderState = (typeof ADMIN_ORDER_STATES)[number];
export const ADMIN_ORDER_FILTER_STATUSES = [...ADMIN_ORDER_STATES, 'ATTENTION'] as const;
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

export type AdminOrderDto = DeliveryChannelFields & {
  id: string;
  publicCode: string;
  productTitle: string | null;
  quantity: number;
  amountVnd: number | null;
  createdAt: string;
  /** Payment confirmation timestamp from the persisted payment receipt, when available. */
  paidAt: string | null;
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
  canceledAt?: string | null;
  cancellationReason?: string | null;
  customerDisplay?: string;
};

export type AdminOrderTimelineEvent = DeliveryEventFields & {
  id: string;
  kind: string;
  previousState: string | null;
  nextState: string | null;
  reasonCode: string | null;
  referenceHash: string | null;
  createdAt: string;
};

export type AdminOrderDetail = AdminOrderDto & {
  storeProductId: string | null;
  paymentIntentId: string | null;
  paymentId: string | null;
  payosOrderCode: number | null;
  safePaymentRef: string | null;
  deliveredAt: string | null;
  safeReasonCode: string | null;
  customerRef: string;
  customerDisplay: string;
  customerIdMasked: string | null;
  purchaseInputs?: PurchaseInputs | null;
  allowedActions: FulfillmentAllowedActions;
  timeline: AdminOrderTimelineEvent[];
};

export type OrderResolutionState =
  | 'NONE'
  | 'NEEDS_REVIEW'
  | 'RECONCILING'
  | 'SUPPLIER_UNKNOWN'
  | 'REFUND_REQUESTED'
  | 'REFUND_REVIEW'
  | 'REFUND_PENDING_CONFIRMATION'
  | 'REFUNDED'
  | 'RESOLVED_DELIVERED';
export type RefundRequestStatus =
  'REQUESTED' | 'REVIEW' | 'PENDING_CONFIRMATION' | 'REFUNDED' | 'REJECTED';
export type RefundAdminAction =
  | 'REVIEW'
  | 'RECONCILE'
  | 'PENDING_CONFIRMATION'
  | 'RECORD_MANUAL_REFUND'
  | 'REFUNDED'
  | 'REJECTED';
export type RefundAdminActionInput = {
  revision: number;
  reference?: string | undefined;
  hash?: string | undefined;
  reason?: string | undefined;
  amountVnd?: number | undefined;
  method?: 'BANK_TRANSFER' | undefined;
  transferredAt?: string | undefined;
  confirmedTransferred?: boolean | undefined;
};
export type RefundActionCapability = {
  enabled: boolean;
  reason: string | null;
  requiresConfirmation: boolean;
  requiredFields: Array<keyof RefundAdminActionInput>;
};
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
  refundRequest: {
    id: string;
    status: RefundRequestStatus;
    amountVnd: number;
    rejectionReason?: string | null;
    createdAt: string;
    updatedAt: string;
  } | null;
  canRequestRefund: boolean;
  canReview: boolean;
  canRecordRefund: boolean;
  canVerifyRefund: boolean;
  refundActions?: Record<RefundAdminAction, RefundActionCapability>;
  nextStep?: string | null;
  refundEvidence?: {
    manualTransferRecorded: boolean;
    providerVerificationAvailable: boolean;
    supplierLookupSupported: false;
  };
  needsAttention: boolean;
  timeline: Array<{
    action: string;
    actor: string | null;
    createdAt: string;
    note?: string | null;
    referenceHash?: string | null;
  }>;
  revision: number | null;
  lastUpdatedAt: string;
  recoveryNotice: { event: string; state: string; updatedAt: string } | null;
  supplierEvidenceRedacted: { purchaseState: string; attemptCount: number } | null;
  stockFreshness: { status: string | null; checkedAt: string | null; source: string | null } | null;
  canRetryDelivery: boolean;
  allowedActions?: FulfillmentAllowedActions;
  slaDueAt: string | null;
  slaOverdue: boolean;
};

export type AdminOrderPage = {
  items: AdminOrderDto[];
  page: number;
  limit: number;
  total: number;
};

export type AdminOrderChannel = AdminOrderDto['channel'];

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
  salesChannels: Array<'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE'>;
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
export const SUPPLIER_SYNC_INTERVAL_SECONDS = [0, 60, 180, 300, 600, 900, 1800] as const;

const VALID_SYNC_INTERVAL_SET = new Set<number>(SUPPLIER_SYNC_INTERVAL_SECONDS);
const SYNC_MANAGED_SUPPLIERS = new Set<CatalogSupplierId>([
  'sumistore',
  'canboso',
  'vuavia',
  'nghienai',
  'lehai',
]);

export function isValidSupplierSyncInterval(value: unknown): value is number {
  return (
    typeof value === 'number' && Number.isInteger(value) && VALID_SYNC_INTERVAL_SET.has(value)
  );
}

export function isValidSupplierSyncIntervals(value: unknown): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (!SYNC_MANAGED_SUPPLIERS.has(key as CatalogSupplierId)) return false;
    if (entry !== undefined && !isValidSupplierSyncInterval(entry)) return false;
  }
  return true;
}

export type SupplierSyncStatusDto = {
  status: CatalogSchedulerDto['status'];
  lastAttemptAt: string | null;
  lastSuccessAt: string | null;
  nextRunAt: string | null;
  lastError: string | null;
  lastRunStatus?: string | null;
  intervalSeconds: number;
};

export type WebsiteMaintenanceConfigDto = {
  enabled: boolean;
  title: string;
  message: string;
  expectedEndAt: string | null;
};

export type WebsiteMaintenancePatch = {
  enabled: boolean;
  title?: string;
  message?: string;
  expectedEndAt?: string | null;
};

export type PublicWebsiteMaintenanceDto = WebsiteMaintenanceConfigDto & {
  updatedAt: string | null;
};

export const DEFAULT_WEBSITE_MAINTENANCE_TITLE = 'Website đang bảo trì nâng cấp';
export const DEFAULT_WEBSITE_MAINTENANCE_MESSAGE =
  'PhoStore đang nâng cấp hệ thống để phục vụ Quý khách tốt hơn. Mọi đơn hàng đã thanh toán và số dư tài khoản đều được bảo toàn tuyệt đối.';

export type AdminSettingsDto = {
  available: boolean;
  values: {
    integrationMode: 'live' | 'offline';
    salesMaintenance: boolean;
    websiteMaintenance?: WebsiteMaintenanceConfigDto;
    paymentRuntimeMode: 'disabled' | 'test' | 'live';
    purchaseRuntimeMode: 'disabled' | 'test' | 'live';
    botPollingEnabled: boolean;
    catalogSyncIntervalSeconds: number;
    supplierDataMaxAgeSeconds: number;
    catalogScheduler?: CatalogSchedulerDto;
    supplierSyncIntervals?: Partial<Record<CatalogSupplierId, number>>;
    supplierSchedulers?: Partial<Record<CatalogSupplierId, SupplierSyncStatusDto>>;
  } | null;
  updatedAt: string | null;
};

export type AdminSettingsPatch = {
  salesMaintenance: boolean;
  websiteMaintenance?: WebsiteMaintenancePatch;
  catalogSyncIntervalSeconds?: number;
  supplierSyncIntervals?: Partial<Record<CatalogSupplierId, number>>;
  /** Optional admin overrides. When absent, the server uses the env default. */
  paymentEnabled?: boolean;
  purchaseEnabled?: boolean;
  botPollingEnabled?: boolean;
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

export const ORDER_REF_UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const ORDER_PUBLIC_CODE_PATTERN = /^[A-Za-z0-9_-]{3,64}$/;

export function isUuidOrderRef(value: string): boolean {
  return ORDER_REF_UUID_PATTERN.test(value.trim());
}

export function isValidWalletRefundOrderRef(value: string): boolean {
  const trimmed = value.trim();
  return ORDER_REF_UUID_PATTERN.test(trimmed) || ORDER_PUBLIC_CODE_PATTERN.test(trimmed);
}

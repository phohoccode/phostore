import type { DeliveryChannelFields, DeliveryEventFields } from './channels.js';
export type FulfillmentStatus =
  | 'UNKNOWN'
  | 'NOT_STARTED'
  | 'QUEUED'
  | 'PURCHASING'
  | 'RECONCILING'
  | 'PURCHASE_FAILED'
  | 'READY_TO_DELIVER'
  | 'DELIVERING'
  | 'DELIVERED'
  | 'DELIVERY_FAILED'
  | 'DELIVERY_UNCERTAIN';
export type FulfillmentMode = 'TEST' | 'LIVE';
export type FulfillmentDecisionGuidance =
  | 'WAIT_RECONCILING_NO_RETRY'
  | 'DELIVERY_RETRY_ONLY_NO_PURCHASE'
  | 'PURCHASE_FAILED_PREPARE_REFUND'
  | 'DELIVERY_UNCERTAIN_VERIFY_FIRST'
  | 'POLICY_BLOCKED_TEST_MODE'
  | 'NORMAL_AUTOMATIC_FLOW';
export type FulfillmentAllowedActions = {
  canRetryDelivery: boolean;
  canManualReview: boolean;
};
export type FulfillmentView = DeliveryChannelFields & {
  orderId: string;
  publicCode: string;
  productTitle: string;
  quantity: number;
  amountVnd: number | null;
  customerRef: string;
  customerDisplay: string | null;
  customerIdMasked: string | null;
  paymentStatus: string;
  purchaseStatus: FulfillmentStatus;
  /** Supplier purchase state; purchaseStatus remains the legacy combined projection. */
  purchaseState?: string;
  deliveryState?: string;
  safeReasonCode: string | null;
  safeReasonMessage: string | null;
  decisionGuidance: FulfillmentDecisionGuidance;
  supplierOrderRefRedacted: string | null;
  createdAt: string;
  updatedAt: string;
  deliveredAt: string | null;
  purchaseAttemptCount: number;
  deliveryAttemptCount: number;
  needsAttention: boolean;
  refundState: 'NONE' | 'REFUND_PENDING' | 'REFUNDED' | 'UNKNOWN';
  reconciliationCaseStatus: 'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED' | null;
  allowedActions: FulfillmentAllowedActions;
  mode: FulfillmentMode;
};
export type FulfillmentEvent = DeliveryEventFields & {
  id: string;
  kind: string;
  previousState: string | null;
  nextState: string | null;
  reasonCode: string | null;
  referenceHash: string | null;
  createdAt: string;
};
export type FulfillmentDetail = FulfillmentView & {
  recoveryNotification?: {
    state: string;
    attempts: number;
    sentAt: string | null;
    lastErrorCode: string | null;
    telegramMessageId?: string | null;
  } | null;
  events: FulfillmentEvent[];
  secretsRedacted: true;
};
export type FulfillmentPage = {
  items: FulfillmentView[];
  page: number;
  limit: number;
  total: number;
};
export type FulfillmentHealth = {
  mode: 'DISABLED' | 'TEST' | 'LIVE';
  livePurchaseEnabled: boolean;
  purchaseQueued: number;
  purchaseReconciling: number;
  deliveryQueued: number;
  deliveryUncertain: number;
  lastEventAt: string | null;
  oldestPendingSeconds?: number;
  retryAttempts?: number;
  deadLetterCount?: number;
  undeliveredCount?: number;
  paidUndeliveredCount?: number;
  supplierFailureCount?: number;
};
export type FulfillmentMetrics = {
  mode: FulfillmentMode;
  purchasedCount: number;
  deliveredCount: number;
  reviewCount: number;
  deliveryFailureCount: number;
};
export interface FulfillmentDataProvider {
  listFulfillments(query: {
    page?: number;
    limit?: number;
    status?: FulfillmentStatus;
    search?: string;
    channel?: 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN';
  }): Promise<FulfillmentPage>;
  getFulfillment(id: string): Promise<FulfillmentDetail>;
  getFulfillmentHealth(): Promise<FulfillmentHealth>;
  getFulfillmentMetrics(): Promise<FulfillmentMetrics>;
  getFulfillmentReconciliation(query: {
    page?: number;
    limit?: number;
    search?: string;
    channel?: 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN';
  }): Promise<FulfillmentPage>;
}

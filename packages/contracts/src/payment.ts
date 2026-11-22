export const PAYMENT_STATUSES = [
  'CREATE_PENDING',
  'CREATE_UNKNOWN',
  'PENDING',
  'PAID',
  'EXPIRED',
  'CANCELED',
  'PAYMENT_REVIEW',
  'FAILED',
] as const;
/** CANCEL_PENDING is a read projection; the intent remains PENDING for receipts. */
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number] | 'CANCEL_PENDING';
export type PaymentMode = 'TEST' | 'LIVE';
export type CheckoutPaymentMethod = 'PAYOS_QR' | 'WALLET';
export type PaymentPolicy = 'PLATFORM_COMPLIANCE_BLOCKED' | 'NONE';
export type PaymentView = {
  token: string;
  publicCode: string;
  productId: string;
  title: string;
  unitPriceVnd: number;
  quantity: number;
  amountVnd: number;
  subtotalVnd?: number;
  discountVnd?: number;
  appliedCode?: DiscountQuote | null;
  expiresAt: string;
  status: PaymentStatus;
  mode: PaymentMode;
  policy: PaymentPolicy;
  paymentMethod?: CheckoutPaymentMethod;
  cancellationState?: string;
  canceledAt?: string | null;
  cancellationReason?: string | null;
  checkoutOutcome?:
    | 'LOCAL_INTENT_CREATED'
    | 'PAYOS_LINK_CREATED'
    | 'PAYOS_LINK_REUSED'
    | 'PAYOS_COLLISION_RECOVERED'
    | 'RECONCILE_REQUIRED'
    | 'PAYMENT_UNKNOWN'
    | 'FAILED'
    | 'VERIFIED_PAYMENT_RECORDED';
  checkoutUrl?: string;
  qrPayload?: string;
  transferDescription?: string;
};
export type AdminPaymentListItem = Omit<
  PaymentView,
  'token' | 'checkoutUrl' | 'qrPayload' | 'productId'
> & {
  id: string;
  orderId: string;
  createdAt: string;
  updatedAt: string;
  payosOrderCode: number | null;
  payosPaymentLinkId: string | null;
  safeTransactionRef: string | null;
  paidAt: string | null;
  salesChannel: 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN';
  customerRef: string;
  customerDisplay: string | null;
  customerIdMasked: string | null;
  signatureVerified: boolean | null;
  idempotentProcessed: boolean | null;
  reconciliationReason: string | null;
  refundState: 'NONE' | 'REFUND_PENDING' | 'REFUNDED' | 'UNKNOWN';
  needsReview: boolean;
};
export type PaymentEventSummary = {
  id: string;
  kind: string;
  previousStatus: PaymentStatus | null;
  nextStatus: PaymentStatus | null;
  referenceHash: string | null;
  createdAt: string;
};
export type AdminPaymentDetail = AdminPaymentListItem & {
  events: PaymentEventSummary[];
  purchaseBlocked: true;
};
export type PaymentHealth = {
  mode: 'DISABLED' | 'TEST' | 'LIVE';
  policy: PaymentPolicy;
  liveEnabled: boolean;
  pendingInbox: number;
  lastEventAt: string | null;
};
export type PaymentMetrics = {
  currency: 'VND';
  mode: 'DISABLED' | 'TEST' | 'LIVE';
  totalCount: number;
  paidCount: number;
  paidAmountVnd: number;
  pendingCount: number;
  pendingAmountVnd: number;
  expiredCount: number;
  canceledCount: number;
  failedCount: number;
  reviewCount: number;
};
export type PaymentPage = {
  items: AdminPaymentListItem[];
  page: number;
  limit: number;
  total: number;
};
export type PaymentReconciliationCase = AdminPaymentListItem;
export type WebsiteCartLineInput = {
  productId: string;
  quantity: number;
  purchaseInputs?: import('./catalog.js').PurchaseInputs;
};

export type WalletBalance = {
  customerId: string;
  currency: 'VND';
  availableBalanceVnd: number;
  updatedAt: string;
};

export type WalletTransaction = {
  id: string;
  direction: 'CREDIT' | 'DEBIT';
  operationType: 'TOPUP_CREDIT' | 'WALLET_PAYMENT' | 'WALLET_REFUND';
  amountVnd: number;
  sourceType: 'WALLET_TOPUP' | 'ORDER' | 'WALLET_REFUND';
  sourceId: string;
  balanceAfterVnd: number;
  createdAt: string;
};

export type WalletTopup = {
  id: string;
  amountVnd: number;
  currency: 'VND';
  status:
    'CREATED' | 'PENDING' | 'PAID_CREDITED' | 'EXPIRED' | 'FAILED' | 'RECONCILIATION_REQUIRED';
  payosOrderCode: number;
  checkoutUrl?: string;
  qrPayload?: string;
  expiresAt: string;
  createdAt: string;
};
export type DiscountQuote = {
  code: string;
  type: 'PERCENT' | 'FIXED_VND';
  value: number;
  subtotalVnd: number;
  discountVnd: number;
  totalVnd: number;
};
export type WebsiteCartQuoteLine = {
  productId: string;
  title: string;
  quantity: number;
  unitPriceVnd: number;
  lineTotalVnd: number;
  availableStock: number | null;
  version: number;
};
export type WebsiteCartQuote = {
  quoteToken?: string;
  currency: 'VND';
  lines: WebsiteCartQuoteLine[];
  totalVnd: number;
  subtotalVnd: number;
  discountVnd: number;
  appliedCode: DiscountQuote | null;
  quotedAt: string;
  expiresAt: string;
  checkoutAllowed: boolean;
  checkoutBlockReason: 'MULTI_ITEM_CHECKOUT_UNSUPPORTED' | null;
};
export interface PaymentDataProvider {
  listPayments(query: {
    page?: number;
    limit?: number;
    status?: PaymentStatus;
    search?: string;
    channel?: 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN';
  }): Promise<PaymentPage>;
  getPayment(id: string): Promise<AdminPaymentDetail>;
  getPaymentHealth(): Promise<PaymentHealth>;
  getPaymentMetrics(): Promise<PaymentMetrics>;
  getReconciliationQueue(query: {
    page?: number;
    limit?: number;
    search?: string;
    channel?: 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN';
  }): Promise<PaymentPage>;
}

export type PaymentStatus =
  | 'CREATE_PENDING'
  | 'CREATE_UNKNOWN'
  | 'PENDING'
  | 'PAID'
  | 'EXPIRED'
  | 'CANCELED'
  | 'PAYMENT_REVIEW'
  | 'FAILED';
export type PaymentMode = 'TEST' | 'LIVE';
export type PaymentPolicy = 'PLATFORM_COMPLIANCE_BLOCKED' | 'NONE';
export type PaymentView = {
  token: string;
  publicCode: string;
  title: string;
  unitPriceVnd: number;
  quantity: number;
  amountVnd: number;
  expiresAt: string;
  status: PaymentStatus;
  mode: PaymentMode;
  policy: PaymentPolicy;
  checkoutUrl?: string;
  qrPayload?: string;
  transferDescription?: string;
};
export type AdminPaymentListItem = PaymentView & {
  id: string;
  createdAt: string;
  updatedAt: string;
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
  paidCount: number;
  paidAmountVnd: number;
  reviewCount: number;
};
export type PaymentPage = {
  items: AdminPaymentListItem[];
  page: number;
  limit: number;
  total: number;
};
export type PaymentReconciliationCase = AdminPaymentListItem;
export interface PaymentDataProvider {
  listPayments(query: {
    page?: number;
    limit?: number;
    status?: PaymentStatus;
    search?: string;
  }): Promise<PaymentPage>;
  getPayment(id: string): Promise<AdminPaymentDetail>;
  getPaymentHealth(): Promise<PaymentHealth>;
  getPaymentMetrics(): Promise<PaymentMetrics>;
  getReconciliationQueue(query: { page?: number; limit?: number }): Promise<PaymentPage>;
}

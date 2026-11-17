export type CustomerStockLabel = 'AVAILABLE' | 'LOW_STOCK' | 'OUT_OF_STOCK' | 'UNKNOWN';
export type CustomerCategory = { id: string; name: string; productCount: number };
export type CustomerProduct = {
  id: string;
  title: string;
  description: string | null;
  categoryId: string | null;
  priceVnd: number | null;
  stockLabel: CustomerStockLabel;
  canPreview: boolean;
  quantityMax: number;
  availableStock?: number | null;
  version?: number;
};
export type CustomerProductPage = {
  items: CustomerProduct[];
  page: number;
  pageSize: number;
  total: number;
  hasNext: boolean;
  categoryId: string | null;
};
export type CustomerOrder = {
  paymentState?: string;
  purchaseState?: string;
  fulfillmentState?: string;
  publicCode: string;
  productTitle: string;
  quantity: number;
  amountVnd: number;
  state: 'PENDING_PAYMENT' | 'CANCELING' | 'CANCELED' | 'PAID' | 'PROCESSING' | 'DELIVERED' | 'EXPIRED' | 'ATTENTION';
  createdAt: string;
};
export type CustomerPreview = {
  productId: string;
  title: string;
  quantity: number;
  unitPriceVnd: number;
  totalVnd: number;
  paymentEnabled: false;
};

export const customerOrderStatusLabels: Record<CustomerOrder['state'], string> = {
  PENDING_PAYMENT: 'Chờ thanh toán',
  CANCELING: 'Đang kiểm tra hủy đơn',
  CANCELED: 'Đã hủy',
  PAID: 'Đã thanh toán',
  PROCESSING: 'Đang xử lý',
  DELIVERED: 'Đã giao',
  EXPIRED: 'Hết hạn thanh toán',
  ATTENTION: 'Cần hỗ trợ',
};
export function customerOrderState(r: {
  payment_state: string;
  purchase_state: string;
  fulfillment_state: string;
  intent_status?: string;
}): CustomerOrder['state'] {
  return customerOrderPaymentState(r.payment_state,r.intent_status) === 'PAYMENT_CANCELED' ? 'CANCELED'
    : r.payment_state === 'PAYMENT_CANCELING' ? 'CANCELING'
    : r.payment_state === 'PAYMENT_EXPIRED'
    ? 'EXPIRED'
    : r.payment_state !== 'PAID' && r.payment_state !== 'PENDING_PAYMENT'
      ? 'ATTENTION'
      : r.fulfillment_state === 'DELIVERED'
        ? 'DELIVERED'
        : r.payment_state === 'PENDING_PAYMENT'
          ? 'PENDING_PAYMENT'
          : ['PURCHASE_FAILED', 'RECONCILING'].includes(r.purchase_state) ||
              ['DELIVERY_FAILED', 'DELIVERY_UNCERTAIN'].includes(r.fulfillment_state)
            ? 'ATTENTION'
            : r.purchase_state === 'NOT_QUEUED'
              ? 'PAID'
              : 'PROCESSING';
}
/** Preserve historical DB rows where old cancellation was projected as expiry. */
export function customerOrderPaymentState(paymentState: string, intentStatus?: string): string {
  return paymentState!=='PAID' && intentStatus==='CANCELED' ? 'PAYMENT_CANCELED' : paymentState;
}
export type CustomerOrderWebView = {
  publicCode: string;
  title: string;
  quantity: number;
  unitPriceVnd: number;
  totalVnd: number;
  createdAt: string;
  paymentState: string;
  purchaseState: string;
  fulfillmentState: string;
  status: CustomerOrder['state'];
  statusLabel: string;
  expiresAt: string | null;
  description: string | null;
  usageGuide: string | null;
  warranty: string | null;
  deliveryFormat: 'P08' | 'ZIP_V1';
  artifactAvailable?: boolean;
  /** @deprecated Use artifactAvailable; retained for older clients. */
  zipAvailable: boolean;
  supportText: string;
  resolutionState: import('./admin.js').OrderResolutionState;
  refundStatus: import('./admin.js').RefundRequestStatus | null;
  refundConsiderationAmountVnd: number | null;
  canRequestRefund: boolean;
  canCancel: boolean;
  canceledAt: string | null;
  cancellationReason?: string | null;
  /** Safe, customer-owned payment projection. Never contains callback tokens. */
  payment: CustomerOrderPayment | null;
};

export type CustomerOrderPaymentReason =
  | 'PAYMENT_AVAILABLE'
  | 'PAYMENT_QR_UNAVAILABLE'
  | 'PAYMENT_ALREADY_COMPLETED'
  | 'PAYMENT_RECONCILING'
  | 'PAYMENT_ATTEMPT_EXPIRED'
  | 'ORDER_EXPIRED'
  | 'PAYMENT_CANCELED'
  | 'PAYMENT_FAILED'
  | 'PAYMENT_UNAVAILABLE';

/**
 * The account page receives only fields needed to render a payment state.
 * `qrPayload` is included only for the authenticated owner's current website
 * attempt while it is pending and unexpired.
 */
export type CustomerOrderPayment = {
  attemptId: string;
  attemptNo: number;
  amountVnd: number;
  currency: 'VND';
  status: import('./payment.js').PaymentStatus;
  expiresAt: string;
  serverTime: string;
  canPay: boolean;
  canRefreshQr: boolean;
  canCreateNewAttempt: boolean;
  reason: CustomerOrderPaymentReason;
  checkoutUrl?: string;
  qrPayload?: string;
  transferDescription?: string;
};

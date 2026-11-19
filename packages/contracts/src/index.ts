/** Nonnegative integer VND; validate before crossing the API boundary. */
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
}
export interface AdminProduct {
  id: string;
  title: string;
  categoryName: string;
  salePriceVnd: CurrencyVnd;
  /** Admin-only. Never include this field in a public product DTO. */
  supplierCostVnd: CurrencyVnd | null;
  availableStock: number | null;
  status: ProductStatus;
  lastSyncedAt: string | null;
}
export interface AdminOrder {
  id: string;
  publicCode: string;
  customerLabel: string;
  productTitle: string;
  quantity: number;
  amountVnd: CurrencyVnd;
  status: OrderStatus;
  createdAt: string;
}
export * from './catalog.js';
export * from './customer.js';
export * from './order-cancellation.js';
export * from './payment.js';
export * from './purchase-inputs.js';
export * from './fulfillment.js';
export * from './channels.js';
export * from './admin.js';
export * from './announcements.js';
export * from './discounts.js';
export * from './bot-content.js';
export * from './bot-ui.js';
export * from './supplier-wallet.js';
export * from './vuavia.js';
export * from './supplier-policy.js';
export * from './supplier-admin-read.js';
export * from './admin-api.js';

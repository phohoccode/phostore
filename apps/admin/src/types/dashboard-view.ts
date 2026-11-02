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
  // Extended timeline info for drawer detail
  customerTgId?: string;
  paymentChannel?: string;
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

export interface AdminWalletInfo {
  supplierBalanceVnd: CurrencyVnd | null;
  supplierBalanceCheckedAt: string | null;
  lowBalanceThresholdVnd: CurrencyVnd;
  isLowBalance: boolean;
  recentTransactions: Array<{
    id: string;
    orderCode: string;
    productTitle: string;
    amountVnd: CurrencyVnd;
    type: 'DEBIT_PURCHASE' | 'REFUND_CREDIT' | 'TOPUP';
    createdAt: string;
  }>;
}

export interface AdminSettings {
  botHealth: BotHealth;
  isBotSalesPaused: boolean;
  lowBalanceAlertThresholdVnd: CurrencyVnd;
  supplierEndpoint: string;
  payosChannelStatus: 'DISCONNECTED' | 'CONNECTED' | 'ERROR';
  autoReconcileIntervalMinutes: number;
  lastConfigSyncAt: string;
}

export interface ChartDataPoint {
  time: string;
  revenue: number;
  profit: number;
  orders: number;
}


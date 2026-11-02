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
  // P02 UI extensions
  customTitle?: string;
  description?: string;
  isPriceConfigured?: boolean; // false = Chưa thiết lập giá bán (onboarding state)
  supplierPriceChangeNote?: string | null; // e.g., "Giá vốn tăng 15.000 ₫"
  marginWarning?: string | null; // e.g., "Tỷ suất thấp < 15%"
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

export type BalanceFreshness = 'fresh' | 'stale' | 'error';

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
}

export interface ChartDataPoint {
  time: string;
  revenue: number;
  profit: number;
  orders: number;
}

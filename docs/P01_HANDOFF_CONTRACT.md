# P01 handoff contract

This contract is intentionally independent of SQL and UI. `packages/contracts/src/index.ts` is the TypeScript source of truth for the dashboard demo and future API mapping. `apps/admin/**` is owned by Gemini and must consume these names without changing them silently.

- `CurrencyVnd`: non-negative integer VND.
- `OrderStatus`: `PENDING_PAYMENT | PAID | QUEUED | PURCHASING | RECONCILING | PURCHASE_FAILED | DELIVERING | DELIVERED | DELIVERY_FAILED | REFUND_PENDING | REFUNDED`.
- `ProductStatus`: `ACTIVE | DISABLED | OUT_OF_STOCK | UNKNOWN`.
- `BotHealth`: `ONLINE | OFFLINE | DEGRADED | UNKNOWN`.
- `AdminOverview`: orders/payment/delivery counts, revenue/cost/gross profit, nullable supplier balance/check time, bot health, ISO update time.
- `AdminProduct`: id/title/category, sale price, nullable admin-only supplier cost, nullable stock, status and sync time.
- `AdminOrder`: id/public code/customer label/product title/quantity/amount/status/ISO created time.

P01 API endpoints are foundation only. They return health/readiness and do not expose supplier cost publicly. Real API mapping, pagination, authentication and business data are later phase contracts.

## Exact baseline

```ts
type CurrencyVnd = number; // integer VND >= 0; timestamps below are ISO strings
type OrderStatus =
  | 'PENDING_PAYMENT' | 'PAID' | 'QUEUED' | 'PURCHASING'
  | 'RECONCILING' | 'PURCHASE_FAILED' | 'DELIVERING'
  | 'DELIVERED' | 'DELIVERY_FAILED' | 'REFUND_PENDING' | 'REFUNDED';
type ProductStatus = 'ACTIVE' | 'DISABLED' | 'OUT_OF_STOCK' | 'UNKNOWN';
type BotHealth = 'ONLINE' | 'OFFLINE' | 'DEGRADED' | 'UNKNOWN';
interface AdminOverview {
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
interface AdminProduct {
  id: string;
  title: string;
  categoryName: string;
  salePriceVnd: CurrencyVnd;
  supplierCostVnd: CurrencyVnd | null; // admin only
  availableStock: number | null;
  status: ProductStatus;
  lastSyncedAt: string | null;
}
interface AdminOrder {
  id: string;
  publicCode: string;
  customerLabel: string;
  productTitle: string;
  quantity: number;
  amountVnd: CurrencyVnd;
  status: OrderStatus;
  createdAt: string;
}
```

No baseline field was renamed. Gemini's optional local drawer/customer/wallet/settings fields are UI demo extensions, not a public API or permission to expose fulfillment content. P01 does not return financial data from an API.

## State and SQL adapters

P00 `PURCHASE_QUEUED` maps to SQL/UI `QUEUED`; `SUPPLIER_RECONCILING` maps to `RECONCILING`; `REFUND_REVIEW` maps to `REFUND_PENDING`. SQL keeps payment/purchase/fulfillment/refund states separate. Expired, mismatched and reconciling payment states do not fit the baseline UI union: P03/P04 must add a reviewed exception mapping or a versioned contract before serving those real orders. Do not silently map them to `PAID` or `PENDING_PAYMENT`.

Postgres `bigint` values are returned as strings by `pg`; a future DTO adapter must range-check before converting to JS numbers. Gross profit may become negative on real sales, while the requested baseline CurrencyVnd says nonnegative: this is an open reporting-contract decision before P06, not a reason to clamp losses.

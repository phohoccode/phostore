# P06 admin API inventory

All paths below are actual routes registered by `apps/api/src/server.ts` under the `/admin` prefix. Every route requires `Authorization: Bearer <Supabase access token>`; backend verification calls Supabase Auth and then checks active local `admin_users` role `OWNER` or `ADMIN`. Browser role headers are ignored. Successful responses are `{data,requestId}` and use `Cache-Control: no-store`.

| Method | Actual path | Auth | Input | Actual DTO | UI consumer | Verified by | Missing / boundary |
|---|---|---|---|---|---|---|---|
| GET | `/admin/catalog/categories` | bearer + OWNER/ADMIN | none | `CatalogCategoryDto[]` | Products category filter | `catalog.test.ts`, repository tests | source category ID is admin-only |
| GET | `/admin/catalog/products` | bearer + OWNER/ADMIN | `page`, `limit`, `search`, UUID `categoryId`, status | `CatalogProductPage` | Products | `catalog.test.ts`, P02 QA | null price/stock UNKNOWN preserved |
| GET | `/admin/catalog/products/:id` | bearer + OWNER/ADMIN | internal store UUID | `CatalogProductDto` | Product drawer | `catalog.test.ts` | supplier fields admin-only |
| PATCH | `/admin/catalog/products/:id` | bearer + OWNER/ADMIN | version + one or more `title`, `description`, `salePriceVnd`, `isPublished`, `sortOrder`, `minimumMarginBps` | `CatalogProductDto` | Product price/edit drawer | `catalog.test.ts` | 409 stale version; SDK never retries |
| POST | `/admin/catalog/sync-runs` | bearer + OWNER/ADMIN | exact `FULL`, `BALANCE`, `PRODUCT`, `PARTIAL` discriminated input | `{id,status:'RUNNING'}` | Products sync action | `catalog.test.ts`, sync tests | 202 means queued/running; poll exact run |
| GET | `/admin/catalog/sync-runs/:id` | bearer + OWNER/ADMIN | sync UUID | `CatalogSyncRunDto` | Products sync status | `catalog.test.ts` | terminal state may already be changed |
| GET | `/admin/supplier/wallet` | bearer + OWNER/ADMIN | none | `CatalogWalletDto` | Wallet | `catalog.test.ts`, P02 QA | no transaction history; null is unknown |
| GET | `/admin/catalog/health` | bearer + OWNER/ADMIN | none | catalog health DTO | Dashboard/products | `catalog.test.ts` | bot health is UNKNOWN until heartbeat exists |
| GET | `/admin/payments` | bearer + OWNER/ADMIN | page, limit, exact `PaymentStatus` | `PaymentPage` | Payments | `payment.test.ts` | mode TEST and policy blocked |
| GET | `/admin/payments/:id` | bearer + OWNER/ADMIN | payment intent UUID | `AdminPaymentDetail` | Payment drawer | `payment.test.ts` | `purchaseBlocked:true`; no live action |
| GET | `/admin/payments/summary` | bearer + OWNER/ADMIN | none | `PaymentMetrics` | Payments/dashboard | `payment.test.ts` | amounts are TEST only, not revenue |
| GET | `/admin/payments/health` | bearer + OWNER/ADMIN | none | `PaymentHealth` | Payments/settings | `payment.test.ts` | no provider connectivity claim |
| GET | `/admin/payments/reconciliation` | bearer + OWNER/ADMIN | page, limit | `PaymentPage` filtered review | Payment reconciliation | `payment.test.ts` | invalid signature is rejected before this queue |
| GET | `/admin/fulfillment` | bearer + OWNER/ADMIN | page, limit, exact `FulfillmentStatus` | `FulfillmentPage` | Fulfillment | `fulfillment.test.ts`, P05 QA | TEST mode only |
| GET | `/admin/fulfillment/:id` | bearer + OWNER/ADMIN | internal order UUID | `FulfillmentDetail` | Fulfillment/order drawer | `fulfillment.test.ts` | no credentials, ciphertext, Telegram body |
| GET | `/admin/fulfillment/reconciliation` | bearer + OWNER/ADMIN | page, limit | attention-only `FulfillmentPage` | Fulfillment attention | `fulfillment.test.ts` | no retry/ack mutation |
| GET | `/admin/fulfillment/health` | bearer + OWNER/ADMIN | none | `FulfillmentHealth` | Fulfillment/settings | `fulfillment.test.ts` | persisted counts, not worker heartbeat |
| GET | `/admin/fulfillment/metrics` | bearer + OWNER/ADMIN | none | `FulfillmentMetrics` | Fulfillment/dashboard | `fulfillment.test.ts` | TEST counts only |

Not implemented and intentionally excluded: authenticated Orders list, Customers list, Settings read/write, overview finance aggregate, refund, force-paid, supplier purchase retry, delivery retry, acknowledge/reconcile mutation and decrypt endpoint. Existing `/admin/orders/:id` is a 501 foundation route and is not an SDK contract.

# P07 admin API inventory

All listed routes are under the Fastify `/admin` prefix and inherit Supabase bearer verification plus active local `admin_users` OWNER/ADMIN membership. Successful responses are `{data,requestId}` and `Cache-Control: no-store`.

| Method | Path | Source | DTO | State |
|---|---|---|---|---|
| GET | `/admin/catalog/categories` | P02 | `CatalogCategoryDto[]` | VERIFIED |
| GET | `/admin/catalog/products` | P02 | `CatalogProductPage` | VERIFIED |
| GET/PATCH | `/admin/catalog/products/:id` | P02 | `CatalogProductDto` | VERIFIED/versioned |
| GET/POST | `/admin/catalog/sync-runs`, `/:id` | P02 | run list/object; 202 start | VERIFIED |
| GET | `/admin/supplier/wallet` | P02 | `CatalogWalletDto` | VERIFIED/null-aware |
| GET | `/admin/catalog/health` | P02 | catalog health | VERIFIED |
| GET | `/admin/payments`, `/:id`, `/summary`, `/health`, `/reconciliation` | P04 | payment contracts | TEST only |
| GET | `/admin/fulfillment`, `/:id`, `/reconciliation`, `/health`, `/metrics` | P05 | fulfillment contracts | TEST only |
| GET | `/admin/orders`, `/:id` | P07 | `AdminOrderPage/Detail` | VERIFIED local PostgreSQL |
| GET | `/admin/customers`, `/:id` | P07 | `AdminCustomerPage/Detail` | VERIFIED local PostgreSQL |
| GET | `/admin/overview` | P07 | `AdminOverviewDto` | VERIFIED local PostgreSQL |
| GET | `/admin/settings` | P07 | `AdminSettingsDto` | VERIFIED runtime flags |

P07 order/customer DTOs omit Telegram user ID, phone, plaintext credentials, ciphertext, raw supplier responses and provider bodies. No refund, force-paid, force-delivered, supplier retry, delivery retry or settings mutation endpoint exists. `/admin/status` remains a foundation route and is not a readiness/worker-liveness claim.

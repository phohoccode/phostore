# P07 full API endpoint matrix

Audit date: 2026-11-04. The matrix is derived from the current source tree. The Next route is owned by Gemini; Fastify, contracts, repositories and provider code are owned by Codex.

All data routes are reached through `GET|POST|PATCH /api/admin/<path>` in the Admin BFF and then `GET|POST|PATCH /admin/<path>` in the API. The BFF uses the HttpOnly server session, sends a short lived bearer token server-side, and never accepts a browser `Authorization` header. API authentication is `verifyAdmin` plus an `admin` or `owner` role; missing identity is 401 and a membership denial is 403. Every response includes a request id.

| Admin page/action | BFF method/path | API method/path | DTO / source | Dependencies and status contract |
|---|---|---|---|---|
| `/`, dashboard overview | GET `/api/admin/overview?from=&to=` | GET `/admin/overview` | `AdminOverviewDto`, `AdminReadRepository.overview` | Postgres; 200, 400 `INVALID_DATE_RANGE`, 401/403, 503 read failure |
| `/`, recent orders | GET `/api/admin/orders?page=1&limit=5` | GET `/admin/orders` | `AdminOrderPage` | Postgres; 200, 400 query, 401/403, 503 |
| `/orders`, list | GET `/api/admin/orders?...` | GET `/admin/orders` | `AdminOrderPage` | bounded page/limit/status/date/search; 200, 400, 401/403, 503 |
| `/orders`, drawer detail | GET `/api/admin/orders/:id` | GET `/admin/orders/:id` | `AdminOrderDetail` | UUID and Postgres; 200, 400, 404, 401/403, 503 |
| `/customers`, list | GET `/api/admin/customers?...` | GET `/admin/customers` | `AdminCustomerPage` | bounded page/limit/date/search; 200, 400, 401/403, 503 |
| `/customers`, detail | GET `/api/admin/customers/:id` | GET `/admin/customers/:id` | `AdminCustomerDetail` | UUID and Postgres; 200, 400, 404, 401/403, 503 |
| `/products`, categories | GET `/api/admin/catalog/categories` | GET `/admin/catalog/categories` | `CatalogCategoryDto[]` | Postgres catalog; 200, 401/403, 503 |
| `/products`, list/filter | GET `/api/admin/catalog/products?...` | GET `/admin/catalog/products` | `CatalogProductPage` | Postgres catalog and derived sellability; 200, 400, 401/403, 503 |
| `/products`, edit/publish | PATCH `/api/admin/catalog/products/:id` | PATCH `/admin/catalog/products/:id` | `CatalogProductPatch` → `CatalogProductDto` | session + Origin + CSRF, optimistic `version`; 200, 400, 401/403, 404, 409 stale version, 422 publish validation, 503 |
| `/products`, start sync | POST `/api/admin/catalog/sync-runs` | POST `/admin/catalog/sync-runs` | `CatalogSyncInput` → `{id,status}` | session + Origin + CSRF; requires real key and `LIVE_READ_ONLY_CONSENT=true`; 202, 400, 401/403, 503 `SUPPLIER_CONFIG_OR_CONSENT_MISSING` |
| `/products`, poll run | GET `/api/admin/catalog/sync-runs/:id` | GET `/admin/catalog/sync-runs/:id` | `CatalogSyncRunDto` | Postgres history; 200, 400, 404, 401/403, 503 |
| `/products`, catalog health | GET `/api/admin/catalog/health` | GET `/admin/catalog/health` | `CatalogHealthDto` | Postgres sync history; 200, 401/403, 503 |
| `/wallet`, supplier balance | GET `/api/admin/supplier/wallet` | GET `/admin/supplier/wallet` | `CatalogWalletDto` | Postgres snapshots/history; 200 with `null` when unverified, 401/403, 503 |
| `/payments`, list | GET `/api/admin/payments?...` | GET `/admin/payments` | `PaymentPage` | Postgres payment state; status enum includes `CANCELED`; 200, 400, 401/403, provider-specific 503 |
| `/payments`, summary/health | GET `/api/admin/payments/summary` or `/health` | GET `/admin/payments/summary` or `/health` | `PaymentMetrics` / `PaymentHealth` | Postgres/payments engine; 200, 401/403, 503 |
| `/payments`, reconciliation | GET `/api/admin/payments/reconciliation?...` | GET `/admin/payments/reconciliation` | `PaymentPage` | filters `PAYMENT_REVIEW`; 200, 400, 401/403, 503 |
| `/payments`, detail | GET `/api/admin/payments/:id` | GET `/admin/payments/:id` | `AdminPaymentDetail` | UUID; 200, 400, 404/engine error, 401/403, 503 |
| `/fulfillment`, list/metrics | GET `/api/admin/fulfillment?...`, `/metrics` | GET `/admin/fulfillment`, `/admin/fulfillment/metrics` | `FulfillmentPage`, `FulfillmentMetrics` | Postgres read model; status enum includes `READY_TO_DELIVER`; 200, 400, 401/403, 503 |
| `/fulfillment`, health/reconciliation/detail | GET BFF matching path | GET matching `/admin/fulfillment/*` | `FulfillmentHealth`, `FulfillmentPage`, `FulfillmentDetail` | UUID/query validation; 200, 400, 404, 401/403, 503 |
| `/settings` | GET `/api/admin/settings` | GET `/admin/settings` | `AdminSettingsDto` | safe server settings only; 200, 401/403, 503 gateway |
| login/session/logout | POST `/api/admin/auth/login`, GET `/api/admin/auth/session`, POST `/api/admin/auth/logout` | BFF session routes; login calls Supabase Auth server-side and membership check | HttpOnly encrypted session + CSRF cookie | Origin/CSRF and no token injection; 200, 400, 401 invalid credentials, 403 membership, 503 provider/DB unavailable |

The Fastify API exposes collection `GET /admin/catalog/sync-runs` for real history, but the current Gemini-owned BFF forwards only a specific run id for polling. Adding the collection route is a Gemini handoff item; neither layer may synthesize an empty list for an upstream failure. Starting a run remains the only path that requires supplier consent.

Unauthenticated probes performed against the running API returned 401 for orders, settings, catalog, wallet and sync routes. `/health` returned 200 and `/ready` returned 200 with the local database available.

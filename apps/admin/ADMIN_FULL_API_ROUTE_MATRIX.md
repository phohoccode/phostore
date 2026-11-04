# SumiStore Admin — Full API & Route Matrix

**Audit & Completion Date:** 2026-11-04  
**Project:** SumiStore Telegram Auto Sales Bot  
**Subsystem:** Admin Dashboard & Next.js BFF (`apps/admin/**`)  
**Frontend Owner:** Gemini  
**Backend & Database Owner:** Codex (`apps/api/**`, `packages/admin-server/**`, `packages/contracts/**`, database)

---

## 1. Architectural & Security Contract Invariants

1. **HttpOnly Encrypted Session Bridge (Zero Client-Side Token Storage):**
   - The browser never receives or stores access tokens, refresh tokens, or bearer headers in `localStorage`, `sessionStorage`, or cookies.
   - The BFF establishes and maintains a secure, encrypted HttpOnly session cookie (`__Host-` or `SameSite=Lax; HttpOnly; Secure; Path=/`).
   - Server-side calls from Next.js BFF to Fastify API (`http://127.0.0.1:3001/admin/*`) use short-lived bearer tokens minted server-side by `@sumistore/admin-server`.

2. **Strict Prohibition of Browser Authorization Headers:**
   - Any client request to `/api/admin/*` carrying an `Authorization` header is immediately rejected with `400 BROWSER_AUTHORIZATION_PROHIBITED`.

3. **Origin & CSRF Mutation Protection:**
   - All state-mutating requests (`POST`, `PATCH`, `PUT`, `DELETE`) require a valid session, matching `Origin` header against `ADMIN_ALLOWED_ORIGINS`, and a matching `x-csrf-token` header.

4. **Fail-Closed Principle:**
   - If Supabase Auth, Fastify backend, or database is unavailable, the system fails closed (401 or 503) without granting elevated permissions or falling back to synthetic mock data.
   - Missing supplier balance renders `"Chưa xác minh"`, never `0 ₫`. Unset product sale price renders `"Chưa đặt giá"`, never `0 ₫`.

5. **Exact Error Code Preservation:**
   - Structured error responses from Fastify (`SUPPLIER_CONFIG_OR_CONSENT_MISSING`, `STALE_PRODUCT_VERSION`, `ADMIN_AUTH_REQUIRED`, etc.) are passed cleanly through the BFF and mapped to actionable, merchant-friendly messages without misattributing backend server status.

---

## 2. Route & Action Endpoint Matrix

| # | Admin Page / UI Action | Trigger / Event | Next.js BFF Path & Method | Upstream Fastify API Path & Method | Status Contract | DTO / Contract Type | Error Codes & UI Behavior | Owner |
|---|---|---|---|---|---|---|---|---|
| **1** | `/` (Dashboard Overview) | Page load, "Làm mới" button | `GET /api/admin/overview?from=&to=` | `GET /admin/overview` | `200`, `400`, `401`, `403`, `503` | `AdminOverviewDto` | `INVALID_DATE_RANGE` (400), `ADMIN_READ_FAILED` (503). Shows `DashboardLoadingSkeleton` -> KPI metrics -> ErrorState if failed. | Gemini (UI/BFF), Codex (API) |
| **2** | `/` (Recent Orders) | Page load, "Làm mới" button | `GET /api/admin/orders?page=1&limit=5` | `GET /admin/orders?page=1&limit=5` | `200`, `400`, `401`, `403`, `503` | `AdminOrderPage` | `ADMIN_READ_FAILED` (503). Empty orders renders honest `EmptyState`. | Gemini (UI/BFF), Codex (API) |
| **3** | `/orders` (Order List) | Page load, search, filter, pagination | `GET /api/admin/orders?page=&limit=&status=&search=` | `GET /admin/orders` | `200`, `400`, `401`, `403`, `503` | `AdminOrderPage` | `INVALID_QUERY` (400). Displays `OrdersLoadingSkeleton` -> 8-col table -> EmptyState if 0 items. | Gemini (UI/BFF), Codex (API) |
| **4** | `/orders` (Order Detail Drawer) | Row click / "Xem chi tiết" | `GET /api/admin/orders/:id` | `GET /admin/orders/:id` | `200`, `400`, `404`, `401`, `403`, `503` | `AdminOrderDetail` | `ORDER_NOT_FOUND` (404), `INVALID_ORDER_ID` (400). Displays full timeline, PII-masked info. | Gemini (UI/BFF), Codex (API) |
| **5** | `/customers` (Customer List) | Page load, search, pagination | `GET /api/admin/customers?page=&limit=&search=` | `GET /admin/customers` | `200`, `400`, `401`, `403`, `503` | `AdminCustomerPage` | `INVALID_QUERY` (400). Masked PII (`telegramId: 'Bảo mật PII'`). 1:1 skeleton -> table. | Gemini (UI/BFF), Codex (API) |
| **6** | `/customers` (Customer Detail) | Customer row inspection | `GET /api/admin/customers/:id` | `GET /admin/customers/:id` | `200`, `400`, `404`, `401`, `403`, `503` | `AdminCustomerDetail` | `CUSTOMER_NOT_FOUND` (404). Shows order history and spend metrics. | Gemini (UI/BFF), Codex (API) |
| **7** | `/products` (Categories Filter) | Page load (single-fetch on mount) | `GET /api/admin/catalog/categories` | `GET /admin/catalog/categories` | `200`, `401`, `403`, `503` | `CatalogCategoryDto[]` | Populates category dropdown filters cleanly. | Gemini (UI/BFF), Codex (API) |
| **8** | `/products` (Catalog List) | Page load, category filter, status filter, search | `GET /api/admin/catalog/products?page=&limit=&search=&categoryId=&status=` | `GET /admin/catalog/products` | `200`, `400`, `401`, `403`, `503` | `CatalogProductPage` | Shows `ProductsLoadingSkeleton` -> 8-col table with real prices, margins, and versions. | Gemini (UI/BFF), Codex (API) |
| **9** | `/products` (Edit Price & Details) | Drawer submit / Save price | `PATCH /api/admin/catalog/products/:id` | `PATCH /admin/catalog/products/:id` | `200`, `400`, `401`, `403`, `404`, `409`, `422`, `503` | `CatalogProductPatch` -> `CatalogProductDto` | `STALE_PRODUCT_VERSION` (409) prompts reload; `INVALID_PRODUCT_PATCH` (400). Uses CSRF + Origin. | Gemini (UI/BFF), Codex (API) |
| **10** | `/products` (Toggle Status) | Status switch click | `PATCH /api/admin/catalog/products/:id` | `PATCH /admin/catalog/products/:id` | `200`, `400`, `401`, `403`, `409`, `503` | `CatalogProductPatch` -> `CatalogProductDto` | `isPublished: boolean`, `version: target.version`. Optimistic concurrency control. | Gemini (UI/BFF), Codex (API) |
| **11** | `/products` (Trigger Sync) | Click "Đồng bộ từ SumiStore" | `POST /api/admin/catalog/sync-runs` | `POST /admin/catalog/sync-runs` | `202`, `400`, `401`, `403`, `409`, `503` | `CatalogSyncInput` -> `{ id: string, status: 'RUNNING' }` | `SUPPLIER_CONFIG_OR_CONSENT_MISSING` (503) -> Actionable setup message. `SYNC_ALREADY_RUNNING` (409). | Gemini (UI/BFF), Codex (API) |
| **12** | `/products` (Poll Sync Run) | Automatic bounded polling post-trigger | `GET /api/admin/catalog/sync-runs/:id` | `GET /admin/catalog/sync-runs/:id` | `200`, `400`, `404`, `401`, `403`, `503` | `CatalogSyncRunDto` | Max 40 iterations (~60s). Cleans up timer on unmount, success, or failure. | Gemini (UI/BFF), Codex (API) |
| **13** | `/products` (Catalog Health) | Catalog status inspection | `GET /api/admin/catalog/health` | `GET /admin/catalog/health` | `200`, `401`, `403`, `503` | `CatalogHealthDto` | Real health status from catalog sync history. | Gemini (UI/BFF), Codex (API) |
| **14** | `/wallet` (Supplier Wallet) | Page load, "Kiểm tra lại số dư" | `GET /api/admin/supplier/wallet` | `GET /admin/supplier/wallet` | `200`, `401`, `403`, `503` | `CatalogWalletDto` | `supplierBalanceVnd: null` renders `"Chưa xác minh"`. Freshness badge handles fresh/stale/error/unknown. | Gemini (UI/BFF), Codex (API) |
| **15** | `/payments` (Payment List) | Page load, status filter, search, pagination | `GET /api/admin/payments?page=&limit=&status=` | `GET /admin/payments` | `200`, `400`, `401`, `403`, `503` | `PaymentPage` | Real payment transactions with payOS order code and checksum status. | Gemini (UI/BFF), Codex (API) |
| **16** | `/payments` (Payment Metrics) | Page load KPI cards | `GET /api/admin/payments/summary` | `GET /admin/payments/summary` | `200`, `401`, `403`, `503` | `PaymentMetrics` | Live revenue, collected amounts, attention count. | Gemini (UI/BFF), Codex (API) |
| **17** | `/payments` (Reconciliation) | "Đơn cần đối soát" tab | `GET /api/admin/payments/reconciliation?page=&limit=` | `GET /admin/payments/reconciliation` | `200`, `400`, `401`, `403`, `503` | `PaymentPage` | Filters `PAYMENT_REVIEW` cases for manual merchant verification. | Gemini (UI/BFF), Codex (API) |
| **18** | `/payments` (Payment Detail) | Row click / Detail inspection | `GET /api/admin/payments/:id` | `GET /admin/payments/:id` | `200`, `400`, `404`, `401`, `403`, `503` | `AdminPaymentDetail` | Reconcile actions only when supported by backend contract. | Gemini (UI/BFF), Codex (API) |
| **19** | `/fulfillment` (Fulfillment List) | Page load, status tabs, filter | `GET /api/admin/fulfillment?page=&limit=&status=` | `GET /admin/fulfillment` | `200`, `400`, `401`, `403`, `503` | `FulfillmentPage` | Real purchase & delivery attempts with encrypted-at-rest invariant. | Gemini (UI/BFF), Codex (API) |
| **20** | `/fulfillment` (Metrics) | KPI metric cards | `GET /api/admin/fulfillment/metrics` | `GET /admin/fulfillment/metrics` | `200`, `401`, `403`, `503` | `FulfillmentMetrics` | Real counts for queued, purchasing, delivered, failed. | Gemini (UI/BFF), Codex (API) |
| **21** | `/fulfillment` (Health) | Operational health widget | `GET /api/admin/fulfillment/health` | `GET /admin/fulfillment/health` | `200`, `401`, `403`, `503` | `FulfillmentHealth` | Reflects worker queue health and provider response status. | Gemini (UI/BFF), Codex (API) |
| **22** | `/settings` (Runtime Flags) | Page load, "Làm mới" | `GET /api/admin/settings` | `GET /admin/settings` | `200`, `401`, `403`, `503` | `AdminSettingsDto` | Read-only projection of 7 environment feature flags. Zero secrets exposed. | Gemini (UI/BFF), Codex (API) |
| **23** | `/login` (Admin Login) | Form submit (email + password) | `POST /api/admin/auth/login` | Server-side Supabase Auth + `admin_users` role check | `200`, `400`, `401`, `403`, `503` | `{ user, csrfToken, expiresAt }` | `INVALID_CREDENTIALS` (401), `ADMIN_ACCESS_DENIED` (403), `AUTH_PROVIDER_UNCONFIGURED` (503). Sets HttpOnly cookies. | Gemini (UI/BFF), Codex (Auth) |
| **24** | Session Probe | Mount / Route guard verification | `GET /api/admin/auth/session` | BFF session cookie decrypt | `200` | `{ authenticated: boolean, user?, csrfToken? }` | Validates active encrypted cookie. Single probe per session mount. | Gemini (UI/BFF) |
| **25** | Logout | Click "Đăng xuất" | `POST /api/admin/auth/logout` | BFF session revocation | `200`, `403` | `{ success: true }` | Clears cookies with `Max-Age=0`. Redirects to `/login`. | Gemini (UI/BFF) |

---

## 3. Deliberate Contract Boundaries

- **`GET /catalog/sync-runs` (Collection):**
  - Intentionally NOT exposed via Next.js BFF (returns `404 ADMIN_ROUTE_NOT_FOUND`).
  - The BFF exposes only `GET /catalog/sync-runs/:id` because the UI starts a run and polls that specific `id`.
  - The backend collection route is reserved for internal server clients. The BFF does NOT synthesize fake empty arrays `[]`.
- **Zero Mock / Zero Fallback Policy:**
  - When the API returns an error or unverified data, the UI renders `ErrorState` or honest nullable semantics (`"Chưa đặt giá"`, `"Chưa xác minh"`).
  - No synthetic fallback arrays, no hardcoded demo revenue, and no fake status badges exist in runtime code.


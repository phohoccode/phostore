# P07 Admin UI Operator Runbook & Handoff

> Hồ sơ bàn giao theo thời điểm P07. Các kết quả bên dưới được giữ nguyên như lịch sử; trạng thái hiện tại xem [kiến trúc](../../docs/ARCHITECTURE.md) và [gate triển khai/LIVE](../../docs/deploy-audit/04_GO_NO_GO.md).

**Project:** SumiStore Telegram Auto Sales Bot
**Component:** Admin Web Application & BFF Gateway (`apps/admin/**`)
**Frontend Owner:** Gemini / Antigravity (Sole Owner of `apps/admin/**`)
**Backend & Database Owner:** Codex (`apps/api/**`, `packages/**`, migrations, Docker)
**Date:** 2026-11-04
**Status:** **PRODUCTION-READY ADMIN UI & BFF SECURITY GATEWAY (P07 VERIFIED)**

---

## 1. System Architecture & Security Invariants

```mermaid
graph TD
    Client["Browser (Operator)"]
    NextAdmin["apps/admin (Next.js 14 :3000)"]
    BFF["Next.js BFF Router (/api/admin/*)"]
    Fastify["apps/api (Fastify :3001)"]
    Postgres[("PostgreSQL Database :5432 / :54329")]
    Supabase[("Supabase GoTrue Auth")]

    Client -->|HTTPS + HttpOnly Cookies (sumistore_admin_sid, sumistore_admin_csrf)| NextAdmin
    NextAdmin --> BFF
    BFF -->|Validate Session via AES-256-GCM in DB| Postgres
    BFF -->|Supabase GoTrue Credentials Verification| Supabase
    BFF -->|Internal Short-Lived Server Bearer Token| Fastify
    Fastify --> Postgres
```

### Key Architectural Invariants
1. **Zero Browser Tokens:** The browser holds **zero** access or refresh tokens. It only receives an HttpOnly session cookie (`sumistore_admin_sid`) and a CSRF cookie (`sumistore_admin_csrf`).
2. **Server-Side Encryption:** Sessions and tokens are encrypted at rest with AES-256-GCM in the `admin_sessions` table in PostgreSQL.
3. **BFF Allowlist:** Only 24 allowlisted routes are accepted by the Next.js BFF. Arbitrary proxies and browser authorization headers (`400 BROWSER_AUTHORIZATION_PROHIBITED`) are strictly rejected.
4. **Authoritative Admin RBAC:** Role permissions (`OWNER`, `ADMIN`) are read directly from `public.admin_users` in PostgreSQL. Email strings or client metadata cannot elevate privileges.
5. **Fail-Closed Principle:** If backend services or auth fail, the system fails closed (401 or 503) without granting access or injecting synthetic mock data.
6. **Honest Nullable Semantics:** Missing supplier balance renders `"Chưa xác minh"`, never `0 ₫`. Unset product sale price renders `"Chưa đặt giá"`, never `0 ₫`.

---

## 2. Completed Implementations & Fixes

1. **Specific Error Code Preservation (`SUPPLIER_CONFIG_OR_CONSENT_MISSING`):**
   - In `apps/admin/src/lib/admin-data-provider.ts` and `apps/admin/src/app/products/page.tsx`, Fastify HTTP 503 error code `SUPPLIER_CONFIG_OR_CONSENT_MISSING` is preserved and mapped to:
     > *"Chưa cấu hình API Key đối tác hoặc chưa cấp quyền đồng bộ (LIVE_READ_ONLY_CONSENT)."*
   - Eliminates misleading warnings that backend port :3001 was offline when the API was actually running.
2. **Request Storm & Idle Request Elimination:**
   - Memoized `useAdminDataProvider` with active CSRF token dependency.
   - Standardized `AbortController` lifecycle across all 8 pages.
   - Bounded catalog sync polling to max 40 iterations (~60s).
   - Achieved 0 unsolicited background requests during 60s idle periods.
3. **Unified 1:1 Loading Skeleton System:**
   - Implemented 8 dedicated skeleton components in `apps/admin/src/components/LoadingSkeleton.tsx` (`DashboardLoadingSkeleton`, `ProductsLoadingSkeleton`, `OrdersLoadingSkeleton`, `PaymentsLoadingSkeleton`, `FulfillmentLoadingSkeleton`, `CustomersLoadingSkeleton`, `WalletLoadingSkeleton`, `SettingsLoadingSkeleton`).
   - Integrated across all pages, completely eliminating blank screens and 0-data metric flickering.
4. **Wallet Freshness Runtime Bug Fix:**
   - Added `'unknown'` to `BalanceFreshness` and configured `BALANCE_FRESHNESS_META.unknown`.
   - Resolved `TypeError: Cannot read properties of undefined (reading 'badgeClass')` in `WalletBalanceCard.tsx`.
5. **Modernized Admin Login Screen:**
   - Premium centered card with Emerald Mesh Glow (`brand-500/20 & brand-600/15`), micro-grid background, custom emerald checkbox, and subtle AES-256 footer badge.
6. **UI Jargon & Clutter Clean-up:**
   - Removed all occurrences of `100% PostgreSQL`, `SSR Secure`, `P07`, `Demo local state`, `Chưa xác định (Demo)`, and port numbers `(:3001)` from user-facing screens.

---

## 3. Operational Runbook

### Step 1: Starting the Services
```bash
# 1. Start Docker containers (PostgreSQL)
docker compose up -d postgres

# 2. Check configuration status (redacted report)
pnpm config:check

# 3. Start Backend API (:3001)
pnpm dev:api

# 4. Start Next.js Admin UI (:3000)
pnpm dev:admin
```

### Step 2: Logging into Admin
1. Open `http://localhost:3000/login` in the browser.
2. Enter the valid administrator credentials provisioned in Supabase Auth and `public.admin_users`.
3. If credentials fail: System returns HTTP 401 with a clean Vietnamese error message.
4. If role is not OWNER/ADMIN: System returns HTTP 403 `Tài khoản không có quyền truy cập bảng quản trị.`
5. If Supabase is unconfigured: System returns HTTP 503 `Máy chủ xác thực Supabase chưa được cấu hình hợp lệ.`

### Step 3: Verifying Real Operational Data
- **`/` (Dashboard Overview):** Live revenue and KPI cards computed from real order tables.
- **`/products`:** Products list with real margins. Clicking "Đồng bộ từ SumiStore" triggers sync if consent and keys are configured; otherwise displays actionable consent requirement.
- **`/orders`:** Real orders list with search, filter, and detail drawer.
- **`/payments`:** Real payment intents with test-mode badges and reconciliation filter.
- **`/fulfillment`:** Real fulfillment queue with encrypted-at-rest invariant.
- **`/customers`:** Real customer table with masked PII.
- **`/wallet`:** Live supplier wallet balance or honest `"Chưa xác minh"`.
- **`/settings`:** Read-only projection of 7 environment feature flags.

---

## 4. Release Verification Checklist

Every release must pass all 4 verification gates:

```bash
# Gate 1: Automated Unit & Integration Tests (22/22 PASS)
pnpm --filter @sumistore/admin test

# Gate 2: TypeScript Zero-Error Check (0 errors)
pnpm --filter @sumistore/admin typecheck

# Gate 3: ESLint Zero-Warning Check (0 warnings, 0 errors)
pnpm --filter @sumistore/admin lint

# Gate 4: Production Prerender & Build (13/13 Routes PASS)
pnpm --filter @sumistore/admin build
```

---

## 5. Codex Backend Handoff Requests

No backend contract bugs were detected during this implementation:
- The Fastify endpoint matrix matches all requirements in `docs/P07_FULL_API_ENDPOINT_MATRIX.md`.
- `SUPPLIER_CONFIG_OR_CONSENT_MISSING` is fully integrated and handled in the Admin frontend.
- When operators enable partner keys in production, they must set `LIVE_READ_ONLY_CONSENT=true` and configure `SUMISTORE_PARTNER_API_KEY` in environment variables.

## Tra cứu hồ sơ P07

Chỉ mục chuyển hướng trước đây trong `P07_UI_QA_REPORT.md` được gộp vào đây; file đó không chứa kết quả kiểm thử riêng. Hồ sơ chi tiết được bảo toàn:

- [Security fixes G-01–G-06](P07_SECURITY_FIX_IMPLEMENTATION.md).
- [Browser/runtime QA và giới hạn bằng chứng](P07_BROWSER_E2E_QA.md).
- [Root cause request storm](P07_REQUEST_STORM_ROOT_CAUSE.md).
- [Audit dữ liệu và mock runtime](P07_REAL_DATA_NO_MOCK_AUDIT.md).
- [Yêu cầu backend theo thời điểm](P07_CODEX_FOLLOWUPS.md).

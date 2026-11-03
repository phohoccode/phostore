# P07 Admin UI Operator Runbook & Handoff
**Project**: SumiStore Telegram Auto Sales Bot  
**Component**: Admin Web Application (`apps/admin/**`)  
**Owner**: Gemini / Antigravity (Sole Owner of `apps/admin/**`)  
**Audience**: Codex & System Operators  
**Date**: 2026-11-03  
**Status**: **PRODUCTION-READY ADMIN UI & BFF SECURITY GATEWAY**

---

## 1. System Architecture & Boundaries

```mermaid
graph TD
    Client["Browser (Operator)"]
    NextAdmin["apps/admin (Next.js 14 :3000)"]
    BFF["Next.js BFF Router (/api/admin/*)"]
    Fastify["apps/api (Fastify :3001)"]
    Postgres[("PostgreSQL Database :5432")]
    Supabase[("Supabase GoTrue Auth")]

    Client -->|HTTPS + HttpOnly Cookies (sumistore_admin_sid)| NextAdmin
    NextAdmin --> BFF
    BFF -->|Validate Session via AES-256-GCM| Postgres
    BFF -->|Supabase GoTrue Credentials Verification| Supabase
    BFF -->|Internal Server Bearer Token| Fastify
    Fastify --> Postgres
```

### Key Architectural Boundaries
1. **Zero Browser Tokens**: The browser holds **zero** access or refresh tokens. It only receives an HttpOnly session cookie (`sumistore_admin_sid`) and a CSRF cookie (`sumistore_admin_csrf`).
2. **Server-Side Encryption**: Tokens are encrypted at rest with AES-256-GCM in the `admin_sessions` table in PostgreSQL.
3. **BFF Allowlist**: Only 24 allowlisted routes are accepted by the Next.js BFF. Arbitrary proxies and browser authorization headers are strictly rejected.
4. **Authoritative Admin RBAC**: Role permissions (`OWNER`, `ADMIN`) are read directly from the `public.admin_users` table in PostgreSQL. Email strings or client metadata cannot elevate privileges.

---

## 2. Operational Prerequisites for Live Environment

To run the complete system with live data (rather than ErrorStates), the operator must ensure the following three services are operational:

| Service | Port / Target | Prerequisite Check |
|---|---|---|
| **PostgreSQL Database** | Port `5432` / `54329` | Docker container `postgres` must be running and migrations applied (including `0008_admin_sessions.sql`). |
| **Fastify Backend API** | `http://127.0.0.1:3001` | `curl http://127.0.0.1:3001/ready` must return `200 OK` (`{"status":"ready","database":"connected"}`). |
| **Supabase GoTrue** | Project URL & Anon Key | Valid Supabase credentials in `.env` (not `example.supabase.co`). |
| **Admin User Record** | Database table | Active row in `public.admin_users` where `auth_subject = '<supabase_user_id>'`, `is_active = true`, and `role = 'OWNER'`. |

---

## 3. Operator Runbook: Step-by-Step Verification

### Step 1: Starting the Services
In separate terminal windows:
```bash
# 1. Start Docker containers (PostgreSQL)
docker compose up -d postgres

# 2. Start Backend API (:3001)
pnpm dev:api

# 3. Start Next.js Admin UI (:3000)
pnpm dev:admin
```

### Step 2: Accessing the Admin Login Screen
1. Navigate to: `http://localhost:3000/login`
2. **Security Warning**: There is **NO** "any password" bypass, mock toggle, or demo credentials.
3. Enter the valid Supabase administrator email and password provisioned in Supabase Auth.
4. If invalid credentials are typed: The system responds with HTTP 401 `Email hoặc mật khẩu không chính xác.`
5. If the user exists in Supabase but lacks an approved row in `admin_users`: The system responds with HTTP 403 `Tài khoản không có quyền truy cập bảng quản trị.`
6. If Supabase is unreachable: The system responds with HTTP 503 `Máy chủ xác thực tạm thời không khả dụng.`

### Step 3: Navigating the Dashboard & Admin Pages
Upon successful login, the operator is redirected to `/` (or their requested deep-link).
- **`/` (Dashboard Overview)**: Live revenue, order count, and recent 5 orders.
- **`/orders`**: Paginated order records with search, filter, and detail drawer.
- **`/customers`**: Customer profiles with masked PII.
- **`/products`**: Catalog management with CSRF-protected price updates.
- **`/wallet`**: Provider balance from SumiStore API v1.
- **`/payments`**: Payment intent reconciliation tracking.
- **`/fulfillment`**: Delivery tracking and error inspection.
- **`/settings`**: Read-only backend configuration and environment flags.

### Step 4: Graceful Handling of Backend Downtime
If the backend or database becomes temporarily unavailable:
- The UI will **NOT** crash, freeze, or enter an infinite request loop.
- The UI will display a clean `ErrorState` card with a single "Thử lại" button.
- Network activity is completely paused during idle (0 background requests).

---

## 4. Release Verification Checklist

Before deploying any future updates to `apps/admin`:
- [ ] Run automated tests: `pnpm --filter @sumistore/admin test` (Must pass 17/17 tests).
- [ ] Run typecheck: `pnpm --filter @sumistore/admin typecheck` (0 errors).
- [ ] Run linter: `pnpm --filter @sumistore/admin lint` (0 warnings).
- [ ] Run production build: `pnpm --filter @sumistore/admin build` (All routes static/dynamic compile cleanly).
- [ ] Verify bundle purity: Ensure no mock files or demo strings are present in `.next/static`.

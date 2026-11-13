# PhoStore Customer Authentication — Gemini UI Integration Matrix

This document maps all Customer UI routes, components, and user actions to the authoritative server contract defined by Codex in `docs/customer-auth/CUSTOMER_AUTH_CONTRACT.md`.

---

## 1. Route & Component Integration Mapping

| Route | Component | Action / BFF Endpoint | Auth Required | Server Return Shape | Handled UI States |
|---|---|---|---|---|---|
| `/login` | `LoginForm` | `POST /api/customer/auth/login` | None (Public) | `200 { data: { authenticated: true, next: string } }` | **Pending**: Spinner on CTA<br>**Success**: Local redirect to validated `next`<br>**Error**: 401 generic message, 429 rate limit, 503 provider unconfigured |
| `/login` | `TelegramLoginButton` | Probe `GET /api/customer/auth/telegram/start?probe=1&next=/account`, then browser navigation to `GET /api/customer/auth/telegram/start?next=/account` | None (Public) | Probe: `200 { data: { available: true } }`; start: HTTP 302 to Supabase Custom OIDC | **Disabled/Blocked**: 503 `TELEGRAM_LOGIN_UNAVAILABLE` shows honest warning without faking redirect<br>**Success**: Browser navigation starts the Supabase broker flow |
| `/register` | `RegisterForm` | `POST /api/customer/auth/register` | None (Public) | `201 { data: { authenticated: true, pendingVerification: false } }` or `202 { data: { authenticated: false, pendingVerification: true } }` | **Pending**: Spinner on submit button<br>**Success 201**: Direct redirect to `/account`<br>**Success 202**: Email confirmation pending screen with resend action<br>**Error**: 400 validation, 429 rate limit, 503 provider unconfigured |
| `/register` | `RegisterForm` (Pending View) | `POST /api/customer/auth/resend-confirmation` | None (Public) | `200 { data: { accepted: true } }` | **Pending**: Spinner<br>**Success**: Confirmation toast message<br>**Error**: Generic failure message |
| `/forgot-password` | `PasswordRecoveryForm` | `POST /api/customer/auth/forgot-password` | None (Public) | `200 { data: { accepted: true } }` (generic, account-existence-safe) | **Pending**: Spinner<br>**Success**: Generic confirmation screen preserving account existence invariant<br>**Error**: 400 format error, 429 rate limit |
| `/reset-password` | `ResetPasswordForm` | `POST /api/customer/auth/reset-password` | Recovery Session (`customer_auth_session` + `x-csrf-token`) | `200 { data: { success: true } }` | **Initial Check**: Validates active session via `GET /session`<br>**Expired/Invalid**: Displays invalid/expired link card with action to `/forgot-password`<br>**Pending**: Spinner<br>**Success**: Success screen with link to `/account` |
| `/account` | `AccountOverview` | `GET /api/customer/auth/session` | Customer Session | `200 { data: { authenticated: true, customerId, email, csrfToken } }` | **Loading**: Centered spinner<br>**Empty**: Null email rendered as "Chưa thiết lập (Tài khoản Telegram)"<br>**Success**: Customer ID, email, security badges |
| `/account/security` | `AccountSecurity` | `POST /api/customer/auth/reset-password` | Customer Session + `x-csrf-token` | `200 { data: { success: true } }` | **Pending**: Spinner on password change button<br>**Success**: Success banner<br>**Error**: Validation error, expired session |
| `/account/security` | `AccountSecurity` | `POST /api/customer/auth/logout` | Customer Session + `x-csrf-token` | `200 { data: { success: true } }` | **Pending**: Spinner on logout button<br>**Success**: Clears session, redirects to `/login` |
| `/account/telegram` | `TelegramLinkCard` | `POST /api/customer/auth/telegram/link` | Customer Session + `x-csrf-token` | `200 { data: { botStartPayload, expiresAt } }` | **Pending**: Spinner on link button<br>**Success**: Deep link to Telegram Bot (`/start link_<token>`), live countdown timer<br>**Expired**: Timer reaches 0, button resets to "Tạo mã mới"<br>**Conflict (409)**: "Tài khoản Telegram này đã được liên kết với một tài khoản khác. Vui lòng liên hệ hỗ trợ nếu cần trợ giúp." |
| `/account/telegram` | `TelegramLinkCard` (OIDC) | Probe `GET /api/customer/auth/telegram/start?probe=1&mode=link`, then anchor navigation to `GET /api/customer/auth/telegram/start?mode=link` | Customer Session | Probe: `200 { data: { available: true } }`; start: HTTP 302 to Supabase Custom OIDC | **Status check**: 503 renders honest notice "Đăng nhập Telegram OIDC hiện chưa khả dụng..."<br>**Available**: Renders a link that starts the broker flow and sets PKCE cookie |
| `/admin/login` | `LoginForm` (Admin) | `POST /api/admin/auth/login` | Admin Session (`sumistore_admin_sid`) | `200 { data: { admin: ... } }` | Preserves 100% of existing Admin appearance, logic, and tests |

---

## 2. Security Invariants Preserved

1. **Strict Ownership Boundary**:
   - Gemini has NOT modified any Fastify API route, SQL migration, Bot runtime, or server auth logic in `customer-auth.ts`.
   - Admin internal session logic (`sumistore_admin_sid`, `/admin/**` layout guard) remains untouched.
2. **Double-Submit CSRF Enforcement**:
   - All state-mutating requests (`logout`, `reset-password`, `telegram/link`) extract and deliver the `customer_auth_csrf` token in the `x-csrf-token` HTTP header.
3. **No Credential / Secret Leaks**:
   - Token digests and Bot link challenges are treated as opaque strings. No secret is logged to client console.
4. **Zero-Mock Policy**:
   - Zero runtime mock data, fake order counters, or synthetic customer records. Unconfigured services (e.g. Telegram OIDC) honestly report unavailable state.

---

## 3. QA & Verification Summary

- **TypeScript Compilation**: `pnpm --filter @sumistore/admin typecheck` -> **PASS (0 errors)**.
- **Admin & Client Unit Tests**: `pnpm --filter @sumistore/admin test` -> **PASS (55/55 passed)**.
  - Added 12 automated client integration tests in `customer-auth-client.test.ts` verifying CSRF handling, 201/202 responses, error mapping, and Telegram availability guards.
- **Production Next.js Build**: `pnpm --filter @sumistore/admin build` -> **PASS (26 static/dynamic routes generated cleanly)**.
- **Admin Regressions**: **NONE**. `/admin/login` was restored to render the genuine Admin `LoginForm` instead of re-exporting the customer login page.


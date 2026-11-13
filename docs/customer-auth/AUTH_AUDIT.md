# Customer authentication reconnaissance

Ngày: 2026-11-13. Đây là audit trước implementation cho Phase Customer Authentication 01.

## Verified repository facts

- Monorepo dùng `pnpm`, Next.js 14 App Router tại `apps/admin/src/app`, Fastify V1 tại `apps/api`, grammY Bot tại `apps/bot`, Worker tại `apps/worker`.
- Admin migration đã hoàn tất: page Admin nằm dưới `apps/admin/src/app/admin/**`; `/admin/layout.tsx` gọi `getSession` server-side và `/login` vẫn là Admin login.
- Admin auth dùng Supabase Auth password grant ở server, sau đó tạo cookie/session riêng trong bảng `admin_sessions`; cookie mặc định `sumistore_admin_sid`, CSRF `sumistore_admin_csrf`. Không có middleware global; Admin server layout + client guard là boundary hiện tại.
- Customer order web flow hiện hữu là one-time Telegram link: `/api/customer/session`, `/api/customer/redeem`, `/api/customer/orders/:publicCode`, `/api/customer/orders/:publicCode/download`. Flow dùng `customer_web_sessions`, `customer_order_links`, `customer_order_grants`, CSRF và owner-bound predicates. Flow này không được đổi.
- Schema hiện hữu: `customers(id, email nullable, telegram_user_id nullable unique, Telegram profile fields)`, `orders.customer_id` bắt buộc FK và `orders.owner_telegram_snapshot`; migration ledger là `schema_migrations` và migration files tại `supabase/migrations/0001..0037`.
- Bot identity duy nhất đáng tin là `ctx.from.id`, được `CustomerRepository.ensureCustomer` ghi vào `customers.telegram_user_id`. Username/name chỉ là metadata quan sát được. Không có mapping OIDC Telegram hiện tại.
- Fastify hiện chỉ có Admin auth guard dưới `/admin`; chưa có customer bearer verifier hoặc customer profile/order routes.
- Runtime DB dùng `DATABASE_URL`; `LOCAL_DATABASE_URL` không được hỗ trợ. `TEST_DATABASE_URL` chỉ dành isolated test harness trong pool helper.
- Không tìm thấy `@supabase/ssr`, OIDC library hoặc custom Telegram provider configuration trong source/package manifest. Vì vậy Telegram OIDC chưa thể được tuyên bố verified.

## Identity decisions

`customers.id` tiếp tục là business `customer_id`. Supabase Auth UUID, Telegram OIDC `sub`, và Bot numeric ID là provider identities, không được dùng thay thế cho customer PK. Migration mới sẽ thêm `customer_identities` với unique `(provider, provider_subject)` và `customer_auth_sessions` với hashed opaque browser session; token plaintext chỉ nằm trong encrypted server-side session record.

Email Auth creates a customer identity only from a server-verified Supabase Auth user. An existing Telegram customer is never auto-merged by email, username, display name, or OIDC `sub`. Explicit Telegram linking remains conflict-safe and returns `ACCOUNT_MERGE_REVIEW_REQUIRED` when identities belong to different customers.

## Provider status

Email/password uses Supabase Auth REST endpoints and is code-ready after operator supplies a real project. Telegram uses a guarded Custom OIDC start/callback path; it returns `TELEGRAM_LOGIN_UNAVAILABLE` unless the operator enables and verifies the Supabase `custom:telegram` provider and redirect allowlist. No Bot token, OIDC secret, or live provider call is performed by tests.

## Implementation plan

1. Add forward-only migration `0038_customer_auth_identity.sql` with identity/session/state tables and constraints; do not run it automatically.
2. Add typed identity repository in `packages/database` with transactional create/link/conflict operations and customer-owned order read.
3. Add server-only Customer Auth service in `apps/admin/src/lib/server/customer-auth.ts`, using native Supabase Auth REST, encrypted opaque sessions, generic errors, rate limits, and safe local `next` paths.
4. Add Next route handlers under `/api/customer/auth/*` and `/auth/callback`; keep existing Telegram order-link handlers untouched.
5. Add server guard for `/account/**` and route handlers deriving identity from the session, never request `customer_id`.
6. Add tests for validation, session expiry/revocation, generic duplicate/invalid responses, identity uniqueness/conflict, safe redirects, and provider-not-configured Telegram behavior.

## Explicit non-goals

No production migration, deployment, Bot message, payment/order/fulfillment change, Admin session rewrite, or claim that Telegram OIDC is browser-verified.

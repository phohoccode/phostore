# PhoStore P01–P06 audit matrix

Audit date: 2026-11-15 (Asia/Saigon). Scope: repository state on `main`, commit `f3c005e`, local services only. No production writes, migrations, live payOS calls, supplier purchases, commits or deploys were performed.

| Feature / control | Service and evidence | Expected | Actual evidence | Severity | Status |
|---|---|---|---|---|---|
| P01 customer/admin route inventory | `apps/admin/src/app/**`, `apps/api/src/server.ts` | Customer and admin routes are separated and API prefixes are explicit | Route inventory contains customer, checkout, catalog and `/admin` BFF routes; Fastify scopes `/admin` and `/customer` separately | P1 | PASS |
| P01 admin session + CSRF | `apps/admin/src/app/api/admin/[...path]/route.ts`, `apps/admin/src/lib/server/session.ts` | HttpOnly session, origin and CSRF checks on mutation | `protectMutation` is used for settings, bot content and catalog PATCH; browser Authorization is rejected | P0 | PASS |
| P01 BFF allowlist | `apps/admin/src/app/api/admin/[...path]/route.ts`, `apps/admin/src/lib/server/admin-bff-policy.ts`, `admin-bff-read-handler.ts` | Unknown paths and traversal fail closed | Centralized path/header/body policy plus explicit read dispatch, UUID validation, 404/400 envelopes | P1 | PASS |
| P01 readiness timeout | `apps/api/src/server.ts` | Readiness is bounded | `boundedCheck` bounds the HTTP response; custom callbacks have no cancellation signal | P2 | CONDITIONAL |
| P02 identity separation | `packages/database/src/customer-auth.ts`, migrations 0038/0039 | Supabase UUID, provider subject and Telegram numeric ID remain distinct | Provider-scoped unique identities and explicit merge-review guards are present | P0 | PASS |
| P02 identity linking | `packages/database/src/customer-auth.ts` tests | Linking requires verified provider and ownership | `ACCOUNT_MERGE_REVIEW_REQUIRED` guards cross-customer collisions; existing tests cover it | P0 | PASS |
| P02 order ownership / IDOR | `apps/api/src/customer-dashboard.ts`, `packages/customer/src/order-access.ts` | Every read/download is customer scoped | API tests pass ownership and cross-customer hiding cases | P0 | PASS |
| P02 session refresh/logout | `apps/admin/src/lib/server/customer-auth.ts`, `customer-auth-context.tsx` | Refresh and logout revoke/refresh safely | Encrypted server session, refresh near expiry, cache invalidation on logout | P1 | PASS |
| P03 public catalog projection | `apps/api/src/catalog-routes.ts`, `packages/catalog/src/repository.ts` | Published customer-safe fields only | Public route is separate from admin; tests cover hidden/private fields | P1 | PASS |
| P03 catalog validation/pagination | `apps/api/src/catalog-routes.ts` | Bounded page/limit and invalid query rejection | Zod/route validation and catalog tests cover invalid pagination/filter cases | P1 | PASS |
| P03 frontend query race/flicker | `apps/admin/src/lib/query-cache.ts`, product/admin pages | Cache key, stale-response fencing, no Empty→Loading flash | Existing query cache, request fencing and background-fetch states are present; no browser evidence available | P2 | CONDITIONAL |
| P04 authoritative quote | `apps/api/src/server.ts`, `packages/payments/src/index.ts` | Server owns price, stock and quantity | Checkout quote and engine use DB snapshot/preflight; client never supplies price | P0 | PASS |
| P04 checkout idempotency | migrations 0034/0035, `packages/payments` tests | Repeated key cannot create duplicate active payment | Unique active order/idempotency indexes and replay tests pass | P0 | PASS |
| P04 webhook authenticity/replay | `packages/payments/src/index.ts`, `apps/api/src/server.ts` | Signed, duplicate and out-of-order events are safe | Webhook verification and 20-retry regression tests pass | P0 | PASS |
| P04 BFF CSRF for checkout | `apps/admin/src/lib/server/checkout-api.ts` | Authenticated POST must carry session CSRF | **Fixed:** quote/create now validate session token; browser client sends `x-csrf-token` | P0 | PASS |
| P05 supplier purchase uncertainty | `packages/sumistore/src/purchase.ts`, worker tests | Unknown provider outcome must reconcile, never blind retry | `completion_not_applied`/reconcile paths and tests are present | P0 | PASS |
| P05 delivery uncertainty | `packages/fulfillment/src/delivery.ts`, worker tests | Send timeout must not resend automatically | `UNCERTAIN` result and no-resend regression tests pass | P0 | PASS |
| P05 ZIP/download entitlement | `packages/fulfillment/src/zip-delivery.ts`, customer routes | Authenticated, safe ZIP only | Keyring decrypt + ZIP planning + customer ownership tests pass | P0 | PASS |
| P05 authenticated download CSRF | `apps/admin/src/lib/server/customer-dashboard-api.ts` | Bearer BFF download must validate CSRF | **Fixed:** bearer download now requires exact session CSRF | P0 | PASS |
| P06 admin RBAC | `apps/api/src/server.ts`, admin route tests | Server-side role checks | Fastify admin hook requires admin/owner; mutation routes use owner checks where required | P0 | PASS |
| P06 filters/pagination | `apps/api/src/admin-read-routes.ts`, BFF allowlist | Bounded query and INVALID_QUERY behavior | Route schemas and admin tests cover pagination/query constraints | P1 | PASS |
| P06 counts/revenue | `apps/api/src/admin-read-model.ts`, revenue tests | Cross-channel counts do not double count | Read-model/revenue tests pass; production data parity not verified | P1 | CONDITIONAL |
| Build/type/lint | workspace scripts | Reproducible checks | Build, serial typecheck and lint pass; concurrent typecheck/build can race `.next/types` | P1 | CONDITIONAL |
| Browser E2E | `tests/browser/*.mjs`, local ports 3000/3001 | Network/console/responsive evidence | Services answered health/readiness; CUA browser host unavailable, so pages were not driven | P1 | BLOCKED |
| Production migration drift | `supabase/migrations`, read-only only | No production schema mutation | Migration files reviewed; production drift query not run | P1 | NOT TESTED |

Dependency map: Next.js `apps/admin` → BFF route handlers → Fastify `apps/api` → shared domain packages → PostgreSQL/Supabase. Telegram `apps/bot` and Worker `apps/worker` share customer/order/payment/fulfillment packages and the same database. payOS is called only by the payment provider adapter; supplier calls are isolated in `packages/sumistore` and worker orchestration.


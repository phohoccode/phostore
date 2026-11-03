# P06 precheck

Date: 2026-11-03. Source of truth was the current repository, migrations, tests and the P02-P05 handoffs. `apps/admin/**` was inspected only; it remains Gemini-owned.

## Decision

Proceed with a Codex-owned server-only admin SDK and contract tests. The SDK calls only existing authenticated admin endpoints, preserves the backend's bearer/member authorization boundary, and exposes no UI or browser auth implementation. Do not add guessed Orders/Customers/Settings endpoints, refund/force-paid/retry/decrypt actions, or a fake overview. Gemini must wire the SDK from Next server components/actions after reviewing the handoff.

P05 is **VERIFIED for isolated local TEST workflow**: migration 0007, fulfillment read DTOs/routes, fake provider/intercepted delivery, and the final 128-test regression are present and passing. P05 is **BLOCKED for live commerce** by the documented platform, supplier idempotency/history/rights and settlement gates. P06 does not change that decision.

## Evidence matrix

| Area | Status | Evidence | P06 scope / missing |
|---|---|---|---|
| P02 catalog read model | VERIFIED | `apps/api/src/catalog-routes.ts`, `packages/catalog/src/repository.ts`, `apps/api/src/catalog.test.ts`, P02 QA | SDK methods for exact GET DTOs and bounded queries |
| P02 catalog PATCH | VERIFIED | `productPatchSchema`, repository transaction/version/audit, API test including stale version | SDK versioned mutation; map 409 without blind retry |
| P02 catalog sync | VERIFIED | POST returns 202 `{id,status}`, `CatalogSync` run polling and tests | SDK starts/polls exact run; never claims success at 202 |
| P02 wallet/health | VERIFIED | repository DTO and API routes/tests | SDK preserves null, freshness and empty transaction list |
| P04 payment reads | VERIFIED TEST-only | `payment-routes.ts`, `PaymentEngine`, contract/API tests, P04 QA | SDK exposes TEST/policy fields; no live/payment mutation |
| P05 fulfillment reads | VERIFIED local TEST-only | `fulfillment-routes.ts`, `FulfillmentReadRepository`, P05 QA and 16 fulfillment tests | SDK exposes five exact GET routes; no mutation |
| Admin auth | VERIFIED backend boundary | `createSupabaseAdminVerifier`, API negative cases; token + active OWNER/ADMIN membership | SDK carries server access token only; backend remains authority |
| Supabase browser/session adapter | MISSING in Codex-owned code | Admin has mock client pages and no Supabase SSR dependency/route | Document a provider interface for Gemini's Next `@supabase/ssr` wiring; do not add to `apps/admin/**` |
| Orders/customers/settings API | BLOCKED / absent | Existing `/admin/orders/:id` is a 501 foundation route; no customer/settings read DTO route | No invented endpoint or SDK method; UI remains DEMO/awaiting backend contract |
| Overview/finance KPI API | BLOCKED / absent | No authoritative aggregate endpoint; P04 amounts are TEST | No overview provider; dashboard must show unavailable/TEST explicitly when wired |
| Worker liveness | BLOCKED as live signal | P05 health reports persisted counts and mode, not heartbeat | SDK preserves `DISABLED`/`TEST`; no online claim |
| Live commerce | BLOCKED | P04 compliance gate and P05 supplier audit | P06 makes no live toggle, POST, payment, Telegram or deployment change |

## Endpoint inventory decision

The exact inventory is in [P06_ADMIN_API_INVENTORY.md](P06_ADMIN_API_INVENTORY.md). Every SDK method maps to an implemented route. The route prefix is `/admin`; no `/api/admin/*` or mock fallback is introduced. API success is `{data,requestId}`, errors are safe `{error,requestId}` envelopes, and all server SDK requests use `no-store`.

## Files and ownership

Codex may add `packages/admin-server/**`, shared contract types only when additive, API/backend tests and `docs/P06_*`. Codex must not edit, format, generate, lint-fix or build `apps/admin/**`; `.env` remains untouched. `.env.example` may gain only a non-secret server API-origin placeholder if needed.

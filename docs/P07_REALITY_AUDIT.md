# P07 reality audit

Date: 2026-11-03. This is an evidence audit of the current repository, not a claim that the dashboard is production-ready.

| Capability | Existing code | Route/DTO | Auth | DB provenance | Upstream real/test | Test evidence | Missing | Owner | Severity |
|---|---|---|---|---|---|---|---|---|---|
| Catalog read/edit/sync | `packages/catalog`, `apps/api/src/catalog-routes.ts` | P02 catalog DTOs, versioned PATCH, sync 202/poll | Supabase verifier + active `admin_users` OWNER/ADMIN | `categories`, `supplier_products`, `store_products`, sync/balance snapshots | Partner GET is real only with consent; no supplier POST | catalog/API/SDK tests and local smoke | Admin secure SSR wiring | Codex + Gemini | High |
| Wallet/health | catalog repository | `/admin/supplier/wallet`, `/admin/catalog/health` | inherited admin auth | validated snapshot and sync runs | balance GET only; transactions intentionally absent | catalog tests | no provider connectivity claim | Codex | Medium |
| Payments | `packages/payments`, `payment-routes.ts` | P04 read DTOs | inherited admin auth | payment intents/events/inbox | SDK adapter is TEST; live payOS disabled | payment/API tests | no live payment evidence; Telegram QR policy blocked | Codex | Critical for go-live |
| Fulfillment | `packages/fulfillment`, `fulfillment-routes.ts` | P05 read DTOs only | inherited admin auth | orders, purchases, fulfillments, attempts/events | synthetic TEST provider/transport only | fulfillment/API tests | supplier POST rights/idempotency unverified; no mutation | Codex | Critical for go-live |
| Orders | `AdminReadRepository` | GET `/admin/orders`, `/:id` -> `AdminOrderPage/Detail` | inherited admin auth | persisted `orders` plus latest payment/intent and persisted events | no upstream call | `admin-read.test.ts` on isolated PostgreSQL | no browser E2E yet | Codex | Medium |
| Customers | `AdminReadRepository` | GET `/admin/customers`, `/:id` -> aggregate DTO | inherited admin auth | persisted `customers`/`orders` | no upstream call | `admin-read.test.ts` | PII intentionally redacted; no browser E2E | Codex | Medium |
| Overview | `AdminReadRepository` | GET `/admin/overview` -> persisted KPI DTO | inherited admin auth | persisted orders + wallet snapshot | no inferred worker liveness | `admin-read.test.ts` | worker heartbeat table does not exist; state is UNKNOWN | Codex | Medium |
| Settings | `server.ts` safe env projection | GET `/admin/settings` | inherited admin auth | runtime configuration only; no secret values | flags expose actual disabled/live state | API test | no settings mutation contract | Codex | Low |
| Admin session | `packages/admin-server/src/session.ts` + migration 0008 | opaque cookie/session helper | server-owned role/session; API still verifies Supabase bearer | persisted `admin_sessions`, encrypted access/refresh tokens | Supabase exchange must be injected by Next wrapper | 8 session tests | Gemini must wire login/callback/BFF; no browser proof yet | Codex + Gemini | Critical |
| Admin BFF | Gemini `apps/admin/src/app/api/admin/[...path]/route.ts` | generic proxy currently | accepts browser `Authorization` | no server session lookup | forwards arbitrary path/method to API base | static build only | no path/method allowlist, no origin/CSRF, error detail leakage | Gemini | Critical |
| Admin auth UI | Gemini `auth-context.tsx` | client context | `DEMO` default, sessionStorage token | no server session | token can be browser supplied | UI report is static only | HttpOnly/PKCE/server membership not proven | Gemini | Critical |
| Runtime mock providers | Gemini `mock-dashboard.ts`, mock provider classes | UI-only fixtures | none | no DB provenance | demo data | no production runtime proof | UI must remove mock selection for real mode | Gemini | High |
| Freshness | config + catalog/customer guards | `SUPPLIER_DATA_MAX_AGE_SECONDS` default 60 | n/a | supplier `synced_at` | ENV-driven sync scheduler default 900 seconds, supported interval >=300 | config/catalog tests | operator must choose aligned TTL/cadence; stale data becomes unsellable | Codex/Ops | High |

## Evidence conclusions

- `apps/api/src/server.ts` now mounts the P02, P04, P05 and P07 read routes. Prior `/admin/orders/:id` 501 behavior has been removed; an unavailable repository returns a safe 503 and invalid IDs return 400.
- `admin_users.active` and role are checked only after Supabase Auth user verification. Browser role headers and user metadata are not authority.
- Orders/customers/overview/settings are sourced from PostgreSQL or explicit runtime flags. No hard-coded KPI, balance, customer count or order is introduced.
- P04 and P05 remain TEST/blocked for live commerce. A green local test is not evidence of paid provider or supplier delivery.
- The dashboard's Gemini claims of static build/13 routes do not prove secure SSR auth, real data, or browser E2E. Those items remain BLOCKED pending the handoff in `P07_GEMINI_FIX_REQUEST.md`.

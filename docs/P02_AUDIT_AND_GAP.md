# P02 audit: AS-IS, GAP, plan and non-goals

Snapshot: 2026-11-13 (Asia/Ho_Chi_Minh). This is the implementation audit for the P02 Customer Dashboard and unified order history request. All evidence below is local repository or isolated PostgreSQL evidence; it is not production evidence.

## AS-IS

| Area | Current behavior | Evidence |
|---|---|---|
| Next.js boundary | Customer pages and same-origin BFF live in `apps/admin`; Admin remains under `/admin`. | `apps/admin/src/app/**`, `apps/admin/src/app/api/admin/[...path]/route.ts` |
| Auth authority | Customer auth uses Supabase Auth. The Fastify verifier calls the configured Supabase `/auth/v1/user`, then resolves the subject through `customer_identities`. | `apps/api/src/customer-auth.ts`, `apps/admin/src/lib/server/customer-auth.ts` |
| Telegram flow | Login starts at Supabase `/auth/v1/authorize?provider=custom:telegram`; the callback only exchanges a Supabase-issued code with PKCE. | `apps/admin/src/lib/server/customer-auth.ts:516-649`, `apps/admin/src/app/auth/callback/route.ts` |
| Identity mapping | `customer_identities` has a unique `(provider, provider_subject)`. Migration 0038 backfills `TELEGRAM_BOT`; Telegram OIDC subjects remain opaque and never resolve to a Bot owner by numeric appearance. | `supabase/migrations/0038_customer_auth_identity.sql`, `packages/database/src/customer-auth.ts`, `packages/database/src/customer-auth-migration.test.ts` |
| Order ownership | All P02 SQL predicates use the resolved canonical `customer_id`; no client customer/Telegram selector is accepted. | `apps/api/src/customer-dashboard.ts`, `apps/api/src/customer-dashboard.test.ts` |
| Order data | One `orders` table is queried for Website and historical Telegram rows. Stable sort is `created_at DESC, id DESC`; page limit is bounded to 100. | `apps/api/src/customer-dashboard.ts:159-224`, `docs/P02_CUSTOMER_API_CONTRACT.md` |
| Delivery | Read-only eligibility checks payment, purchase, fulfillment, refund and all ZIP delivery parts. Actual bytes remain behind the existing CSRF-protected download path, now available to canonical Customer sessions as well as legacy Telegram link sessions. | `apps/api/src/customer-dashboard.ts:271-306`, `packages/customer/src/order-access.ts`, `apps/admin/src/lib/server/customer-orders.ts` |
| API/BFF | Fastify V1 exposes `/customer/me`, `/overview`, `/orders`, detail, delivery and connections. Next BFF forwards the opaque server-side session bearer; provider tokens are not sent to the browser. | `apps/api/src/server.ts:299-455`, `apps/admin/src/lib/server/customer-dashboard-api.ts` |
| Database | Local isolated PostgreSQL contains migration 0039; no P02 migration was required. | `pnpm db:where`, `packages/database/src/customer-auth-migration.test.ts` |

## GAP and release gates

| Gap | Impact | Evidence / owner | Gate |
|---|---|---|---|
| Supabase provider settings and callback allowlist are not proven in the target environment. | A correct local flow can still fail live. | No target provider configuration or browser callback evidence in this workspace. | Block live GO; operator must verify provider and allowlist. |
| Real browser login has not completed with a test account. | Session, callback, identity provisioning and exact `customer_id` mapping remain unproven end to end. | QA report records the browser allowlist blocker; no credentials were entered. | Block live GO; run browser regression. |
| Target production schema/migration 0039 has not been independently verified. | Google identity provisioning may fail in production if the migration is absent. | Local `pnpm db:where` only. | Apply through reviewed deployment process, then verify schema. |
| Live Telegram OIDC claim semantics/provider configuration remain unverified. | `custom:telegram` can remain unavailable or return a nonconforming claim. | Code tests validate the contract; no live callback evidence. | Keep production Telegram flag disabled until browser/provider gate passes. |

## Plan

1. Apply and verify the reviewed forward migrations in the target non-production environment.
2. Configure Supabase Custom Provider `custom:telegram`, native Google (if enabled), and application callback allowlist; use the Supabase callback URI as the provider redirect URI.
3. Run browser regression for Email, Google and Telegram: callback, refresh/logout, session, `/customer/me`, one canonical `customer_id`, historical ownership, repeat login idempotency and `/admin` isolation.
4. Run the focused SQL/IDOR/delivery tests and the full isolated workspace suite. Record status codes and redacted network evidence in `docs/P02_CUSTOMER_BACKEND_QA.md`.
5. Only after the above evidence exists, enable live provider flags and deploy through the normal reviewed process.

## NON-GOALS

- No new storefront, checkout, payment, refund, supplier purchase or Worker flow.
- No second Telegram OAuth flow, direct Telegram authorization request, token storage in the browser, or client-side identity merging.
- No automatic customer/order reparenting, destructive migration, production reset, deployment, secret rotation or provider setting mutation by this task.
- No provider-side credentials or raw supplier/fulfillment payloads in Customer DTOs.
- No claim of live GO while provider, browser and target-schema evidence are missing.

## Result

The code-level P02 backend is **CONDITIONAL GO** for local integration. The remaining gaps are external verification/deployment gates, not a reason to fabricate live success. The API contract, identity policy, QA report and Gemini handoff are in:

- [`P02_CUSTOMER_API_CONTRACT.md`](./P02_CUSTOMER_API_CONTRACT.md)
- [`P02_CUSTOMER_IDENTITY_OWNERSHIP.md`](./P02_CUSTOMER_IDENTITY_OWNERSHIP.md)
- [`P02_CUSTOMER_BACKEND_QA.md`](./P02_CUSTOMER_BACKEND_QA.md)
- [`P02_HANDOFF_TO_GEMINI.md`](./P02_HANDOFF_TO_GEMINI.md)

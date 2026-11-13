# PhoStore Project Context

Snapshot: 2026-11-13 (Asia/Ho_Chi_Minh)

This is a handoff snapshot for another developer or coding agent. It describes the current repository state and remaining release gates. It does not replace the source, migrations, or live-provider configuration.

## Repository

- Repository: `E:\Project\phohoccodeshop_bot`
- Branch: `main`
- Current commit: `abedc5e feat(email-templates): add reset password and reauthentication email templates`
- Working tree was clean before this snapshot file was added; this file is currently untracked until you choose to add it.
- Package manager: pnpm `10.34.5`.
- Node range: `>=22.13.1 <23`.
- Workspace layout: `apps/*` and `packages/*`.

## Architecture

PhoStore is a Telegram-first digital goods shop:

| Component | Responsibility |
|---|---|
| `apps/admin` | Next.js Customer pages at `/`, Admin pages at `/admin`, and same-origin BFF routes. |
| `apps/api` | Fastify API V1, admin authorization, customer/order APIs, and payOS webhooks. |
| `apps/bot` | grammY Telegram bot for catalog, checkout, order lookup, and support. |
| `apps/worker` | Durable catalog sync, supplier purchase, fulfillment, and recovery jobs. |
| `packages/database` | PostgreSQL pool, migrations, repositories, identities/sessions, and queue storage. |
| `packages/customer` / `packages/catalog` | Customer order ownership and approved catalog data. |
| `packages/payments` / `packages/payos` | Payment intents, payOS integration, verification, and idempotency. |
| `packages/sumistore` / `packages/fulfillment` | SumiStore Partner API v1, encryption, packaging, and delivery. |
| `packages/config` / `packages/security` / `packages/contracts` | Configuration, key handling, and shared contracts. |

PostgreSQL is the durable store and queue. Supabase Auth is the authentication authority. There is no separate Google OAuth server, Firebase, NextAuth, or NestJS/API V2 flow.

## Authentication boundaries

The Customer UI is Gemini-owned. Codex-owned server/auth files remain the source of truth for callback, session, identity mapping, database, and security behavior. Gemini UI must consume the contract and must not exchange provider tokens or implement OAuth callbacks.

### Customer flows

- Email/password register and login use the existing Customer BFF and Supabase Auth.
- Telegram uses Supabase Custom Provider `custom:telegram`.
- Google uses Supabase native provider `google`.
- OAuth starts at Supabase `/auth/v1/authorize`, never directly at Google or Telegram.
- The application callback is `/auth/callback`.
- Callback accepts a Supabase-issued auth code and exchanges it through PKCE. Raw Google/Telegram codes are rejected.
- Short-lived HttpOnly PKCE cookies: `customer_google_pkce` and `customer_telegram_pkce`.
- Explicit callback markers (`provider=google` and `provider=custom:telegram`) prevent stale/ambiguous PKCE cookies from selecting the wrong flow.
- Redirect destinations are validated relative paths; external URLs, protocol-relative URLs, control characters, and `/admin` fall back to `/account`.

### Important files

- `apps/admin/src/app/api/customer/auth/google/start/route.ts` — Google probe and Supabase authorize redirect.
- `apps/admin/src/app/api/customer/auth/telegram/start/route.ts` — Telegram Custom Provider start.
- `apps/admin/src/app/auth/callback/route.ts` — shared callback and PKCE exchange dispatch.
- `apps/admin/src/lib/server/customer-auth.ts` — auth, encrypted opaque sessions, PKCE, identity provisioning, CSRF, and errors.
- `apps/admin/src/lib/server/workspace-env.ts` — loads root `.env` for local server routes; process/container variables win.
- `apps/admin/src/lib/customer-auth-client.ts` — browser BFF helper; it does not hold provider tokens.
- `packages/database/src/customer-auth.ts` — transactional identity/session repository.
- `supabase/migrations/0038_customer_auth_identity.sql` — base identity/session schema and Telegram Bot backfill.
- `supabase/migrations/0039_customer_google_identity.sql` — permits `GOOGLE` identities.
- `apps/admin/src/lib/server/session.ts` and `apps/admin/src/app/api/admin/[...path]/route.ts` — separate Admin session/membership boundary.

### Identity model

1. Supabase Auth user UUID (`SUPABASE`).
2. Google `sub`, Telegram OIDC subject, or numeric Bot ID (`GOOGLE`, `TELEGRAM_OIDC`, `TELEGRAM_BOT`).
3. PhoStore business `customer_id`, which owns orders.

`customer_identities` enforces uniqueness on `(provider, provider_subject)`. Conflicts fail closed with `ACCOUNT_MERGE_REVIEW_REQUIRED`; login never reparents orders, payments, or fulfillment rows. Session cookies are opaque random values; access and refresh tokens are encrypted at rest. Customer ownership is derived server-side, never from a browser-supplied `customer_id`.

## Google configuration

Feature flag: `CUSTOMER_GOOGLE_OIDC_ENABLED`.

- Local `.env` currently enables it for probing.
- `.env.example`, `.env.production.example`, and `compose.production.yml` default it to `false`.
- Production must remain disabled until the live gates pass.

Operator configuration:

1. Enable native Google in Supabase Authentication → Providers → Google.
2. Configure Google OAuth consent/branding, audience/test users, and a Web OAuth client.
3. Google Authorized redirect URI must be `https://<project-ref>.supabase.co/auth/v1/callback`.
4. Supabase URL Configuration must allowlist application callbacks, for example `http://localhost:3000/auth/callback` and `https://phostore.shop/auth/callback`.
5. Keep the Google client secret in Supabase only. Never put it in `NEXT_PUBLIC_*`, the repository, logs, or Telegram.

The local Supabase project is represented by `SUPABASE_URL` in `.env`; do not copy secrets from `.env` into documentation or commits.

## Environment and Compose

Root `.env` is the local source for server-only values. Production containers use Compose interpolation and `ENV_FILE=/dev/null`; they do not read a host `.env` inside the image.

Important variable groups:

- Runtime: `NODE_ENV`, `APP_ENV`, `DATABASE_URL`, `API_HOST`, `API_PORT`, `LOG_LEVEL`.
- Supabase: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, server-only key.
- Customer: `CUSTOMER_WEB_BASE_URL`, `CUSTOMER_SESSION_ENCRYPTION_KEY_BASE64`, `CUSTOMER_SESSION_TTL_SECONDS`, Google/Telegram flags, and `CUSTOMER_BOT_LINK_CONFIRM_SECRET`.
- Admin: `ADMIN_API_ORIGIN`, `ADMIN_ALLOWED_ORIGINS`, admin session encryption/TTL/cookie/allowlist variables.
- Telegram: bot token, update mode, polling/webhook settings, callback secret.
- Supplier/worker: SumiStore key, catalog limits, purchase mode, lease/heartbeat values.
- Payments: payOS URL/keys/webhook/return/cancel URLs, runtime mode, and maintenance flag.

Never commit `.env`, secrets, provider tokens, session keys, or real customer data.

## UI handoff

Authoritative contract: [`docs/CUSTOMER_GOOGLE_AUTH_UI_CONTRACT.md`](docs/CUSTOMER_GOOGLE_AUTH_UI_CONTRACT.md).

Gemini UI must:

- Navigate to same-origin `/api/customer/auth/google/start?next=/account`.
- Optionally probe `?probe=1`; render unavailable on `503 GOOGLE_LOGIN_UNAVAILABLE`.
- Show loading, disabled, cancellation, and provider errors truthfully.
- Read `linkedProviders` only from `/api/customer/auth/session`.
- Avoid direct Google URLs, token exchange/storage, fake flags, and client-side identity merging.

## Verification evidence

Latest local verification:

- `pnpm --filter @sumistore/admin test` — 64/64 passed.
- `pnpm --filter @sumistore/database exec tsx --test src/customer-auth-migration.test.ts` — 3/3 passed, including post-0038 Telegram OIDC idempotency.
- Admin typecheck, lint, and production build — passed.
- `pnpm test` — full workspace suite passed, including Google identity idempotency/conflict tests.
- `pnpm typecheck`, `pnpm lint`, and `pnpm config:check` — passed.
- `git diff --check` — reports only new blank lines at EOF in two preserved Gemini UI files: `apps/admin/src/components/customer-auth/google-login-button.tsx` and `apps/admin/src/lib/customer-google-auth-ui.test.ts`.
- Local Google availability probe returned HTTP 200.
- Local Google start returned HTTP 307 to Supabase with `provider=google`, S256 challenge, callback marker, and HttpOnly PKCE cookie.
- Supabase provider broker returned HTTP 302 to the real Google sign-in endpoint using the Supabase `/auth/v1/callback` redirect URI.
- Chrome rendered the Gemini login button and reached the real Google sign-in page. No credentials were entered.
- Local PostgreSQL contains identity/session tables and the Google provider constraint.

## Release status

Google Login is **NO-GO for live production**. Code and isolated tests are green, but the live end-to-end gate is incomplete.

Still required:

1. Use a real Google test account in a browser.
2. Prove `Google → Supabase callback → PhoStore /auth/callback → session → Customer API → exactly one customer_id`.
3. Verify repeat login is idempotent and does not duplicate identities/customers.
4. Verify Google cannot enter `/admin` without real admin membership.
5. Verify Email and Telegram live regressions and customer order ownership/IDOR behavior.
6. Apply and verify migration `0039_customer_google_identity.sql` in the target production database through a reviewed deployment process.
7. Keep `CUSTOMER_GOOGLE_OIDC_ENABLED=false` in production until this evidence exists.

Detailed report: [`docs/CUSTOMER_GOOGLE_LOGIN_QA_REPORT.md`](docs/CUSTOMER_GOOGLE_LOGIN_QA_REPORT.md).

## Useful commands

```powershell
pnpm dev:admin
pnpm dev:api
pnpm --filter @sumistore/admin test
pnpm --filter @sumistore/admin typecheck
pnpm --filter @sumistore/admin lint
pnpm --filter @sumistore/admin build
pnpm test
pnpm typecheck
pnpm lint
pnpm config:check
pnpm db:where
pnpm db:migrate
```

Do not run `pnpm db:migrate` against production automatically. Do not reset the database, rotate/delete provider secrets, deploy, or change external provider settings without an explicit reviewed operation.


## Current export status

Exported: 2026-11-13 (Asia/Ho_Chi_Minh)

Git worktree at export:

- Modified: apps/admin/src/app/api/customer/orders/[publicCode]/route.ts
- Modified: apps/admin/src/components/customer-auth/google-login-button.tsx
- Modified: apps/admin/src/lib/customer-google-auth-ui.test.ts
- Modified: apps/admin/src/lib/server/customer-auth.ts
- Modified: apps/admin/src/lib/server/customer-orders.ts
- Modified: apps/api/src/index.ts
- Modified: apps/api/src/server.ts
- Modified: packages/customer/src/index.test.ts
- Modified: packages/customer/src/order-access.ts
- Modified: packages/database/src/customer-auth-migration.test.ts
- Modified: packages/database/src/customer-auth.ts
- Untracked: PROJECT_CONTEXT.md
- Untracked: PROJECT_CONTEXT_EXPORT.md
- Untracked: apps/admin/src/app/api/customer/connections/
- Untracked: apps/admin/src/app/api/customer/me/
- Untracked: apps/admin/src/app/api/customer/orders/[publicCode]/delivery/
- Untracked: apps/admin/src/app/api/customer/orders/route.ts
- Untracked: apps/admin/src/app/api/customer/overview/
- Untracked: apps/admin/src/lib/server/customer-dashboard-api.ts
- Untracked: apps/api/src/customer-dashboard.test.ts
- Untracked: apps/api/src/customer-dashboard.ts
- Untracked: docs/P02_AUDIT_AND_GAP.md
- Untracked: docs/P02_CUSTOMER_API_CONTRACT.md
- Untracked: docs/P02_CUSTOMER_BACKEND_QA.md
- Untracked: docs/P02_CUSTOMER_IDENTITY_OWNERSHIP.md
- Untracked: docs/P02_HANDOFF_TO_GEMINI.md
- Untracked: docs/ui/UI_CONTEXT_AND_RULES.md

The Gemini UI files were existing work and were preserved. The remaining live gates are provider/browser/target-schema verification.
## P02 implementation update

The P02 Customer Dashboard backend is now implemented locally:

- `apps/api/src/customer-dashboard.ts` provides server-owned profile, overview, filtered bounded order pages, order detail, delivery eligibility and connection projections.
- `apps/api/src/server.ts` registers the P02 Customer API V1 routes and accepts the canonical catalog pool through `databasePool`; `apps/api/src/index.ts` passes that pool so Customer requests do not fall back to an unconfigured second pool.
- `apps/admin/src/lib/server/customer-dashboard-api.ts` and the same-origin routes under `apps/admin/src/app/api/customer/{me,overview,connections,orders}` bridge the opaque Customer session to Fastify server-side. Provider tokens are not sent to the browser.
- Required handoff documents are in `docs/P02_CUSTOMER_API_CONTRACT.md`, `docs/P02_CUSTOMER_IDENTITY_OWNERSHIP.md`, `docs/P02_CUSTOMER_BACKEND_QA.md`, and `docs/P02_HANDOFF_TO_GEMINI.md`.
- Added `apps/api/src/customer-dashboard.test.ts` covering verified ownership, filters/page bounds, profile/overview, delivery projection, IDOR denial and documented 503 dependency failures.
- Added `docs/P02_AUDIT_AND_GAP.md` with the required AS-IS/GAP/PLAN/NON-GOALS table and evidence references.
- Canonical Customer sessions can now download an eligible retained ZIP through the existing CSRF-protected BFF action; legacy Telegram one-time-link downloads remain supported.
- Verified numeric Telegram OIDC subjects resolve to the matching `TELEGRAM_BOT` owner when present; conflicting Supabase/provider ownership fails closed with `ACCOUNT_MERGE_REVIEW_REQUIRED`.
- Fixed and regression-tested the post-0038 case where `customers.telegram_user_id` exists before its derived `TELEGRAM_BOT` identity row; repeated numeric Telegram OIDC login remains bound to the same canonical customer.

Validation for this update: API typecheck, Admin typecheck and API lint pass; the new Customer Dashboard integration tests pass. The complete API test command still reports pre-existing environment fixture guards (`P05_FIXTURE_PRODUCTION_FORBIDDEN` and `ISOLATED_TEST_REQUIRED`) in unrelated fulfillment/order-resolution tests; these are recorded in the QA document and are not a P02 route failure.

The latest workspace `pnpm test` run exited `0` after the identity regression fix under the repository's isolated test wrapper (`NODE_ENV=test`, `APP_ENV=test`, payment/purchase disabled). All workspace test projects passed, including the P02 tests. No migration was added or run, and no production/provider setting was changed.

Runtime evidence: existing local API `127.0.0.1:3001` returned `/health=200`, `/ready=200` with database available, and unauthenticated Customer routes returned 401 `CUSTOMER_AUTH_REQUIRED`. Existing local Next BFF `127.0.0.1:3000/api/customer/me` also returned 401 without a Customer cookie. `pnpm db:where` reports migration `0039_customer_google_identity.sql`; no P02 migration was needed.

The live browser gate remains open: the available Computer Use browser session could not verify its current URL against the allowlist. No credentials were entered and no live provider callback or ownership mapping was claimed.


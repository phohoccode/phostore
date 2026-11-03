# P06 QA report

Date: 2026-11-03. This report covers the Codex-owned P06 backend SDK, API contracts and local verification. `apps/admin/**` was inspected only; no admin build or visual QA is claimed.

## Verified commands

| Command | Result | Evidence |
|---|---|---|
| `pnpm install --frozen-lockfile` | PASS | 17 workspace projects; lockfile up to date |
| `pnpm -r --filter '!@sumistore/admin' typecheck` | PASS | 15 projects, including API, bot, worker and `@sumistore/admin-server` |
| `pnpm -r --filter '!@sumistore/admin' build` | PASS | 15 projects |
| `pnpm lint` | PASS | Codex-owned API/bot/worker/packages/tests |
| `pnpm format:check` | PASS | all matched source files |
| `git diff --check` | PASS | no whitespace errors |
| `pnpm --filter @sumistore/admin-server typecheck` | PASS | package typecheck |
| `pnpm --filter @sumistore/admin-server build` | PASS | package build |
| `pnpm --filter @sumistore/admin-server lint` | PASS | package lint |
| `pnpm --filter @sumistore/admin-server test` | PASS | 4 tests, 0 failed |
| `pnpm --filter @sumistore/api typecheck` | PASS | API typecheck, including shared DTO assignments |
| `pnpm --filter @sumistore/api lint` | PASS | API lint |
| `pnpm --filter @sumistore/api test` | PASS | 15 tests, 0 failed on isolated local PostgreSQL |
| workspace regression with `.env` loaded into the child process | PASS | 15 non-admin projects; all tests passed, including database, catalog, payment, fulfillment, bot and API suites |
| `pnpm test:smoke` with `.env` loaded | PASS | health/readiness and anonymous admin 401 checks |
| `pnpm test:p03:local` with `.env` loaded | PASS | real local read model; 505 rows inspected, 0 writes/upstream calls |
| secrets scan excluding `.env` and generated files | PASS | only `.env.example` contains the expected placeholder assignments; `.env` diff is empty |

The workspace test scripts require `TEST_DATABASE_URL` or `LOCAL_DATABASE_URL` in the process environment. The successful run loaded the existing local `.env` through Node's `--env-file` mechanism without printing or changing its values. The `.env` file was not modified.

## P06 acceptance matrix

| Requirement | Result | Evidence |
|---|---|---|
| Precheck and actual route inventory | PASS | `P06_PRECHECK.md`, `P06_ADMIN_API_INVENTORY.md`; routes checked against API source and tests |
| Server-only typed package | PASS | `@sumistore/admin-server`; Node-only imports and browser runtime guard |
| Bearer/member auth boundary | PASS | injected server session token; API Supabase verifier plus active `admin_users` OWNER/ADMIN membership; spoofed headers denied |
| Exact catalog/payment/fulfillment routes | PASS | SDK methods and API inventory; sync-run detail matches the actual object DTO |
| Real local DTO contract tests | PASS | API tests assign catalog, wallet, health, payment, fulfillment page/detail/health/metrics responses to `@sumistore/contracts` types and exercise isolated PostgreSQL routes |
| Nullable and TEST semantics | PASS | shared contracts, API assertions and `P06_ADMIN_DATA_MAPPING.md` preserve null/UNKNOWN/TEST/policy values |
| Versioned catalog PATCH | PASS | authenticated API test proves version increment, audit actor and 409 stale-version response; SDK never retries PATCH |
| Sync 202 polling | PASS | API returns `RUNNING`, test drains and reads terminal `CatalogSyncRunDto`; SDK only treats the 202 as start |
| GET retry/timeout/no-store | PASS | SDK tests cover bounded retry, request cache policy, redirect denial and safe errors |
| Expired session | PASS | one GET refresh; PATCH/POST auth failure stops without retry |
| Missing Orders/Customers/Settings/overview contracts | SUPERSEDED BY P07 | P07 adds read-only PostgreSQL contracts; live browser wiring remains pending |
| CSRF/cookie BFF and secure SSR UI | BLOCKED pending Gemini | requirements are published; Codex did not edit `apps/admin/**` |

## P05 and commerce boundary

P05 backend is VERIFIED for isolated local TEST workflow by its authenticated API suite, fulfillment tests and the workspace regression. It exposes read-only admin DTOs and no retry/ack/refund/decrypt mutation. `PLATFORM_COMPLIANCE_BLOCKED` remains in force for payOS QR digital-goods commerce in Telegram. No live payment, supplier POST, Telegram delivery, remote migration, production Supabase write or deployment was performed.

## Not run / not claimed

No browser visual QA, Next production build, Supabase Auth PKCE/cookie exchange, remote API request, live provider connectivity, live payOS operation, supplier purchase, Telegram secret delivery or production migration was run. The current Gemini admin tree still uses client/demo auth and is not evidence of secure SSR integration; it remains `WAITING_FOR_GEMINI_WIRING` in the handoff.

# P08 QA report

Date: 2026-11-04. All evidence below is redacted; no password, token, or raw connection string is included.

| Area | Status | Evidence |
| --- | --- | --- |
| Runtime pool contract | PASS | `packages/database/src/pool.test.ts`: runtime reads `DATABASE_URL` even when local/test variables conflict; missing URL, wrong environment target, and remote TLS disable fail with `DB_CONFIG_INVALID`. |
| Admin session database contract | PASS | `apps/admin/src/lib/server/session.ts` reads only `DATABASE_URL`, uses the shared `@sumistore/database/pool` guard with TLS verification for remote targets, and root `.env` loading was verified without printing values. Admin tests: 17/17 passed; typecheck and production build passed. |
| TypeScript regression | PASS | `pnpm typecheck` completed for all 16 workspace projects. |
| Build regression | PASS | `pnpm build` completed, including the Next.js Admin build and all Codex-owned packages/apps. |
| Lint and format | PASS | `pnpm lint`; `pnpm format:check`. |
| Real local PostgreSQL | PASS | Docker Compose PostgreSQL healthy on the local port mapping. `pnpm db:where` reported `db.kind=local_docker`, database `sumistore`, server port `5432`, migration `0009_admin_bootstrap.sql`, and `admin_users`/`store_products` tables. The current catalog table has zero rows; no seed or supplier sync was run. |
| Database integration/lease tests | PASS | `TEST_DATABASE_URL` was mapped to the local Compose URL in the child process; `pnpm --filter @sumistore/database test`: 8/8 passed, including concurrent claims, lease fencing, and real constraint/RLS checks. |
| Workspace regression | PASS | With the same explicit local test child-process mapping, `pnpm test` completed across API, Bot, Worker, Admin, database, catalog, customer, payments, fulfillment, security, supplier, and contract suites. |
| API liveness/readiness | PASS | Started with local `DATABASE_URL` on port `3311` and `ADMIN_BOOTSTRAP_ENABLED=false`; startup emitted only redacted `appEnv`/database target metadata, `/health` returned 200, and `/ready` returned 200 with `database=available` after `SELECT 1` plus schema table checks. |
| Worker runtime | PASS | `pnpm --filter @sumistore/worker exec tsx src/index.ts --once` used `db.kind=local_docker` and completed with no handlers or writes. |
| Local smoke and read model | PASS | `pnpm test:smoke` passed health/readiness and anonymous admin boundary checks. `node tests/p03-local.mjs` completed read-only with `total=0`; no upstream calls or writes occurred. |
| Local catalog data acceptance | NOT_RUN | `store_products` currently has zero rows. No local seed or supplier sync was run because both are operator-controlled writes/GET workflows. |
| Production Compose shape | PASS | `docker compose -f compose.production.yml config --services` (dummy redacted variables only) returned `api`, `admin`, `nginx`, `worker`; there is no `postgres` service or production database volume. The optional Bot is profile-gated. |
| Production URL guard dry-run | PASS | Unit guard rejects local/loopback targets under `APP_ENV=production`, rejects remote `sslmode=disable`, and accepts a syntactically valid Supabase-style host with TLS required without connecting. |
| Read-only target command | PASS | `pnpm db:where` prints target kind/host, current database, server address/port, schema version, table existence, and counts; it does not print a URL. |
| Missing test database without explicit harness mapping | BLOCKED (expected) | A plain `pnpm --filter @sumistore/database test` exits with `DATABASE_TEST_BLOCKED`; this prevents a false PASS. Re-run with an explicit test child-process URL as above. |
| Supabase remote PostgreSQL preflight | NOT_RUN | No production PostgreSQL URL was used and no remote migration/write was attempted. A separate earlier API start inherited the current enabled Auth bootstrap setting and performed the Auth user-list read needed to return `EXISTS_VERIFIED`; it did not create an Auth user or write a remote database row. Future live bootstrap/preflight remains operator-controlled. |
| Admin browser/login E2E | NOT_RUN | No browser flow was driven against a live Supabase Auth project. |
| Catalog supplier GET sync | NOT_RUN | Live-read-only consent and supplier credentials were not exercised. No supplier POST, seed, or catalog write was run. |
| Telegram live, payOS live, supplier purchase, fulfillment delivery | NOT_RUN | Explicitly excluded from this change; no money, order, or delivery transaction occurred. |

The earlier local split-brain was confirmed from configuration names/hosts without printing secrets and corrected for the runtime `.env` value. Admin session storage now follows the same source-level `DATABASE_URL` contract as the other runtimes.

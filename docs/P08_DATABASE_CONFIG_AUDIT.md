# P08 database configuration audit

Audit date: 2026-11-04 (Asia/Saigon).

## Findings before the change

The repository had two different local targets in the working environment: `DATABASE_URL` pointed to `localhost:5432`, while `LOCAL_DATABASE_URL` pointed to the Docker port mapping `127.0.0.1:54329`. Runtime selection made this a real split-brain risk:

| Process or script | Before source and selection | Failure or risk |
| --- | --- | --- |
| API | `apps/api/src/index.ts` selected `LOCAL_DATABASE_URL` or `TEST_DATABASE_URL` before `DATABASE_URL` | Production could silently use a local/test target; payment and catalog could use different pools. |
| Worker | `apps/worker/src/index.ts` exited idle unless `TEST_DATABASE_URL`/`LOCAL_DATABASE_URL` existed, then called `createLocalPool()` | Production worker did not use the production database contract. |
| Bot | `apps/bot/src/index.ts` called `createLocalPool()` when polling was enabled | Bot state and polling lease followed local/test precedence. |
| Catalog runtime, scheduler, CLI | `packages/catalog/src/runtime.ts` fell back to `createLocalPool()`; `cli.ts` and `scheduler.ts` called it without a runtime URL | Sync could target a different database from API. |
| Database pool | `packages/database/src/pool.ts` used `TEST_DATABASE_URL || LOCAL_DATABASE_URL` | Correct for explicitly local migration/test tools, unsafe as a runtime pool. |
| Admin session store | At audit start, `apps/admin/src/lib/server/session.ts:94,114` used `LOCAL_DATABASE_URL || DATABASE_URL` | Production admin sessions could use a local database when both variables were present. This was corrected in the final source. |
| Production Compose | `compose.production.yml` defined a `postgres` service and injected `LOCAL_DATABASE_URL` into every service | VPS could run a second PostgreSQL and diverge from Supabase. |

The working `.env` was normalized so its runtime `DATABASE_URL` uses the Docker host mapping. Secret values were not printed or copied into documentation.

## Contract after the change

- `packages/database/src/pool.ts:25-65` validates a PostgreSQL URI, applies the `APP_ENV` target guard, rejects missing/invalid URLs with `DB_CONFIG_INVALID`, and requires TLS for non-local targets.
- `packages/database/src/pool.ts:72-88` exposes `createRuntimePool()`. It reads only `DATABASE_URL`, reuses one `pg.Pool`, bounds connection/query timeouts, and sets `rejectUnauthorized: true` for remote PostgreSQL.
- `packages/database/src/pool.ts:90-113` retains `localDatabaseUrl()`/`createLocalPool()` exclusively for migration, seed, and test helpers. Those commands use the validated local `DATABASE_URL`; only an explicit `TEST_DATABASE_URL` may override it for an isolated integration test. `LOCAL_DATABASE_URL` is rejected.
- `packages/catalog/src/runtime.ts:1-18` uses `createRuntimePool()`; API, scheduler, and catalog sync therefore share the same runtime URL.
- `apps/api/src/index.ts:12-20` creates the catalog only when `DATABASE_URL` is configured and never checks local/test variables. Readiness remains database-backed (`apps/api/src/index.ts:89-99`, `apps/api/src/server.ts:172-190`).
- `apps/worker/src/index.ts:7-56` and `apps/bot/src/index.ts:1-58` use the runtime pool and emit only redacted target metadata (`kind`, host, database, SSL mode).
- `compose.production.yml` has only `api`, `admin`, `worker`, optional `bot`, and `nginx`. Each service that needs PostgreSQL receives the same injected `DATABASE_URL`; no PostgreSQL image, volume, or local fallback remains.
- `packages/database/src/where.ts` and root `db:where` provide a read-only target/schema/count preflight without printing a connection string.

## Remaining risks and blockers

Admin server sessions now read only `DATABASE_URL` and create their pool through the shared `@sumistore/database/pool` runtime guard. The same `APP_ENV` target policy and remote TLS verification therefore apply to API, Worker, Bot, catalog sync, and Admin session storage.

Supabase credentials, migration approval, backup, and remote connectivity were not available and were not used. No remote migration, seed, reset, payment, supplier purchase, or Telegram live operation was performed.

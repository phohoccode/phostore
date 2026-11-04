# P08 handoff

## Codex-owned changes

- `packages/database/src/pool.ts`, `index.ts`, and `pool.test.ts`: shared runtime pool, URL/APP_ENV/TLS guard, redacted target metadata, and guard tests.
- `packages/catalog/src/runtime.ts`: catalog runtime now uses the shared `DATABASE_URL` pool.
- `apps/api/src/index.ts`: removed local/test precedence; catalog/readiness use the runtime URL.
- `apps/worker/src/index.ts` and `apps/bot/src/index.ts`: runtime pools, real `SELECT 1` startup checks, and redacted database status.
- `apps/admin/src/lib/server/session.ts`: root `.env` loading for the Next server, `DATABASE_URL`-only session storage, shared runtime URL/TLS guard, and server-only Supabase key precedence.
- `packages/database/package.json`: exported the shared `pool` subpath consumed by the Admin server bundle.
- `packages/database/src/where.ts`, package scripts, and root `db:where`: read-only target/schema/count preflight.
- `compose.production.yml`: removed PostgreSQL container, volume, local URL, and database dependency; injected one secret-managed `DATABASE_URL` into required services.
- `.env.example` and local ignored `.env`: documented/normalized the Docker host mapping and `ADMIN_API_ORIGIN` without exposing secrets.
- `docs/P08_DATABASE_CONFIG_AUDIT.md`, `P08_DATABASE_CONTRACT.md`, `P08_MIGRATION_TO_SUPABASE_RUNBOOK.md`, and `P08_QA_REPORT.md`.

## Development

1. Start only the local database: `docker compose up -d postgres`.
2. Set `APP_ENV=development` and `DATABASE_URL` for the process namespace. A Windows host uses `127.0.0.1:54329`; an application container uses `postgres:5432`.
3. Apply local schema only when requested: `pnpm db:migrate` (and `pnpm db:seed` only for an approved local seed).
4. Start API/Worker/Bot with the same `DATABASE_URL`. Use `pnpm db:where` to prove the target. `/health` is liveness; `/ready` checks the real database.
5. For database tests, map an explicit local/test URL into the child process as `TEST_DATABASE_URL`; the runtime must continue to receive only `DATABASE_URL`.

## Production

Provision through the VPS secret manager, never a committed `.env` or Docker build argument:

```text
APP_ENV=production
DATABASE_URL=postgresql://<exact-uri-from-supabase-dashboard>
SUPABASE_URL=https://<project-id>.supabase.co
SUPABASE_SERVICE_ROLE_KEY=<server-only-secret>
ADMIN_SESSION_ENCRYPTION_KEY_BASE64=<32-byte-key>
ADMIN_API_ORIGIN=https://<admin-origin>
ADMIN_ALLOWED_ORIGINS=https://<admin-origin>
```

Add the Telegram and supplier/payment secrets only after their separate approvals. Deploy `docker compose -f compose.production.yml up -d`; verify no `postgres` service exists, then run `/ready` and the read-only `db:where` preflight. Do not run remote migration, seed, reset, or live transactions from this handoff.

## Admin follow-up

The Admin server-side path is now aligned with the database contract. It does not expose `DATABASE_URL`, database passwords, or Supabase server keys to the browser, uses `SUPABASE_URL` only for Auth, fails closed when its database/session store is unavailable, and reports service-unavailable behavior instead of demo data. Browser/login E2E against Supabase remains blocked until an operator supplies credentials and approval.

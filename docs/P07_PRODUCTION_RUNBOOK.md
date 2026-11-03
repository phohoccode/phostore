# P07 production runbook

## Current readiness

The repository is backend/read-model ready for local verification. `compose.yml` remains the developer PostgreSQL-only stack. A production scaffold is now in `compose.production.yml`, `Dockerfile` and `deploy/nginx.production.conf`; it is configuration-validated but **not a go-live approval** while Gemini's secure SSR/BFF wiring and provider/commerce gates remain open.

The scaffold uses an internal PostgreSQL hostname with the explicit `LOCAL_DATABASE_ALLOW_NONLOOPBACK=true` guard. It does not run migrations at startup. The `bot` service is behind the `testbot` profile because the current polling contract is an allowlisted P03 TEST consumer; the worker currently has no live purchase handler.

## Local startup

```powershell
docker compose up -d postgres
$env:LOCAL_DATABASE_URL='postgresql://<local-user>:<local-password>@127.0.0.1:54329/sumistore'
pnpm db:migrate
pnpm --filter @sumistore/api dev
```

Validate the production interpolation with placeholders only:

```powershell
$env:POSTGRES_USER='sumistore'; $env:POSTGRES_PASSWORD='change-me'; $env:POSTGRES_DB='sumistore'
$env:SUPABASE_URL='https://example.supabase.co'; $env:SUPABASE_SERVICE_ROLE_KEY='placeholder'
$env:ADMIN_SESSION_ENCRYPTION_KEY_BASE64='AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA='
$env:ADMIN_ALLOWED_ORIGINS='https://admin.example.com'
docker compose -f compose.production.yml config | Out-Null
```

This proves YAML/interpolation only. Before VPS use, provision real secrets through a secret manager, replace the sample reverse-proxy listener with TLS, run reviewed migrations separately, and perform health/restart/backup/rollback drills.

Migrations are explicit and application startup never runs them automatically. Back up the database before migration; keep the migration checksum table and roll back application code rather than deleting applied tables.

## Required production gates

- Provision a unique 32-byte `ADMIN_SESSION_ENCRYPTION_KEY_BASE64`, Supabase server credentials and database secret through the deployment secret manager. Never commit or print them.
- Put API/Admin behind HTTPS and a trusted reverse proxy with a fixed `ADMIN_ALLOWED_ORIGINS`; set `ADMIN_SESSION_SECURE_COOKIE=true`.
- Run as non-root containers with healthchecks for `/health` and `/ready`, graceful SIGTERM, restart policy, bounded logs and alerting for queue/reconciliation/error rates.
- Use PostgreSQL backup/restore drills, migration review, retention for `admin_sessions`/audit/event tables and a tested rollback procedure.
- Configure sync cadence (>=300s) and supplier freshness deliberately. Stale supplier data must make `effectiveSellable=false`.
- Keep `SALES_ENABLED=false`, `LIVE_PURCHASE_ENABLED=false`, `PAYOS_LIVE_ENABLED=false` and Telegram QR digital-goods policy blocked until separately approved.
- Do not enable supplier POST until official contract, resale rights, partner idempotency and ambiguous-response reconciliation are proven with a bounded operator-approved test.

## Incident actions

Revoke affected admin sessions by updating `admin_sessions.revoked_at` through a controlled operator procedure, rotate the encryption key only with a planned session invalidation, disable sales/purchase flags, and preserve event/audit rows. Never replay ambiguous supplier POST or decrypt delivery payloads for dashboard convenience.

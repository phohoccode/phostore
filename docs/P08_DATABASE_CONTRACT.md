# P08 database contract

## One runtime PostgreSQL setting

Every long-running runtime process receives exactly one PostgreSQL connection string:

```text
DATABASE_URL=postgresql://<user>:<password>@<host>:<port>/<database>?sslmode=require
```

`SUPABASE_URL` is a separate HTTPS REST/Auth project URL. Supabase auth keys are separate server credentials. `SUPABASE_URL` is never parsed as a PostgreSQL URL and never substitutes for `DATABASE_URL`.

`LOCAL_DATABASE_URL` and `TEST_DATABASE_URL` are reserved for explicit migration, seed, and test harness commands. Runtime code does not inspect them. A test runner may map a test target into the child process's `DATABASE_URL`; it must not make a production runtime discover a test target.

## Environment guard

`APP_ENV` is one of `development`, `test`, or `production`. It selects validation policy, not a URL:

| APP_ENV | Accepted target | TLS |
| --- | --- | --- |
| development/test | Docker loopback (`127.0.0.1:54329` for a host process) or a Compose hostname (`postgres`, `db`, `database`) in an explicitly local tool | disabled for local PostgreSQL |
| production | Managed/remote PostgreSQL, normally Supabase direct or Shared Pooler Session mode | required; certificate verification remains enabled |

Missing URLs, malformed schemes, local production targets, remote development targets, and remote `sslmode=disable` fail closed with `DB_CONFIG_INVALID`. No default host, password substitution, `SUPABASE_URL` inference, or fallback is allowed.

The shared implementation is `packages/database/src/pool.ts`. `createRuntimePool()` creates one bounded `pg.Pool` per process. It uses connection timeout 3s, query/statement timeout 10s, idle timeout 30s, and a default maximum of eight connections; each deployment should size that limit against the Supabase plan and total API/worker/admin instances.

## Local Docker

The local Compose database is exposed as `127.0.0.1:54329` on the Windows host and listens as `postgres:5432` inside a Compose network. Use the matching URL for the process namespace:

```text
# PowerShell host process
DATABASE_URL=postgresql://<local-user>:<local-password>@127.0.0.1:54329/sumistore

# A future local application container
DATABASE_URL=postgresql://<local-user>:<local-password>@postgres:5432/sumistore
```

`compose.yml` owns the persistent local volume and healthcheck. Migrations and seed are operator commands (`pnpm db:migrate`, `pnpm db:seed`) and are never run by API startup.

## Production Supabase

Copy the exact URI from Supabase Dashboard → Connect. Choose a direct connection when the VPS supports the required network path, or Shared Pooler **Session** mode for IPv4-only deployments. Do not construct a pooler hostname by guesswork. Transaction mode is unsuitable for session-level advisory locks and worker leases.

`compose.production.yml` injects the same secret-managed `DATABASE_URL` into API, Admin, Worker, and the optional Bot. It does not define or start PostgreSQL. Do not put this value in a Docker build argument, image layer, `NEXT_PUBLIC_*` variable, browser bundle, or logs.

Remote connections require TLS and retain certificate verification. Never use `rejectUnauthorized:false` or `NODE_TLS_REJECT_UNAUTHORIZED=0`. Review pool limits, grants/RLS, `public` schema access, migration version, admin session tables, advisory locks, and transaction isolation before an operator cutover.

## Health and target evidence

`/health` reports process liveness. `/ready` executes a real `SELECT 1` and returns 503 when the database is missing or unavailable. `pnpm db:where` is read-only and reports `current_database()`, server address/port, schema migration version, table existence, counts, and redacted target kind/host; it never prints a URL.

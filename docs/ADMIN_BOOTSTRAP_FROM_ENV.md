# OWNER bootstrap from server environment

The API has an opt-in, one-time OWNER bootstrap. It is disabled unless `ADMIN_BOOTSTRAP_ENABLED=true`. Only the trusted API startup path runs it; Admin requests, Bot, Worker, and catalog jobs never run bootstrap.

## Variables

```env
ADMIN_BOOTSTRAP_ENABLED=false
ADMIN_BOOTSTRAP_EMAIL=
ADMIN_BOOTSTRAP_PASSWORD=
ADMIN_BOOTSTRAP_INSTANCE_ID=
ADMIN_BOOTSTRAP_TIMEOUT_MS=5000

SUPABASE_URL=https://<project-id>.supabase.co
SUPABASE_SECRET_KEY=<server-only-secret>
# Legacy compatibility when SUPABASE_SECRET_KEY is unavailable:
SUPABASE_SERVICE_ROLE_KEY=<server-only-secret>
DATABASE_URL=postgresql://<runtime-target>
```

The password must be at least 16 characters and contain upper/lowercase letters, a digit, and a symbol. Placeholder values are rejected. `ADMIN_BOOTSTRAP_INSTANCE_ID` must be stable and unique per deployment environment; do not reuse a local identifier in production. Never put the password or Auth key in `NEXT_PUBLIC_*`, an image layer, source control, or logs.

`SUPABASE_URL` is the Auth/REST HTTPS endpoint. `DATABASE_URL` is the PostgreSQL connection used for `admin_users`; they are different settings. Local development uses the Docker PostgreSQL URL, while production uses the secret-managed Supabase PostgreSQL URL with TLS.

## First run

1. Apply the reviewed migrations to the intended database. The API does not run migrations automatically.
2. Confirm `DATABASE_URL`, `SUPABASE_URL`, and one server-only Auth Admin key are valid. Keep `ADMIN_AUTH_SUBJECT_ALLOWLIST` empty for the first creation unless the bootstrap UUID is already known.
3. Set `ADMIN_BOOTSTRAP_ENABLED=true`, the owner email, a unique strong password, and the environment-specific instance ID in the API secret manager.
4. Start exactly one API startup job or one replica at a time. The API checks database readiness, acquires a PostgreSQL advisory lock, calls the Supabase Auth Admin API with `email_confirm: true` and a provenance marker, then inserts `admin_users(auth_subject=<Auth UUID>, role='OWNER', active=true)` in the same configured database.
5. The startup log contains only a status code, masked email, and masked UUID. It never contains the password, Auth key, URL, or access/refresh token.
6. After `CREATED` or `RECONCILED`, record the Auth UUID through an approved secret-handling process, optionally add it to `ADMIN_AUTH_SUBJECT_ALLOWLIST`, set `ADMIN_BOOTSTRAP_ENABLED=false`, and remove the bootstrap password from the runtime environment. The user continues to sign in through the normal Supabase Auth email/password flow.

## Later starts and failures

An existing Auth user is accepted only when its exact email and `app_metadata` markers match the same instance ID and OWNER bootstrap marker. The API never resets its password. A same-marker Auth user with a missing database row is reconciled; a matching active OWNER row is reported as verified. An email collision without the marker, a different deployment marker, a missing allowlist entry, a revoked/inactive membership, a downgraded role, a banned/unconfirmed Auth account, an invalid URL/key, a missing migration, or a database/Auth outage fails closed and prevents API startup.

To rotate the password, use the approved Supabase Auth Admin/operator procedure after disabling bootstrap. Do not change `ADMIN_BOOTSTRAP_PASSWORD` and expect a restart to reset an existing account. To recover a revoked membership, use a reviewed manual database/Auth operation; bootstrap deliberately will not reactivate or promote it.

No live Supabase bootstrap was executed by Codex. The automated tests use a controlled Auth HTTP fake and a real isolated Docker PostgreSQL schema only.

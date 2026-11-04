# OWNER bootstrap security audit

## Trust boundary and startup path

`apps/api/src/index.ts` is the only caller. It runs bootstrap after the real database/schema readiness check and before `app.listen`. Runtime uses the existing `DATABASE_URL` pool; no second database URL or request-time setup path exists.

`apps/api/src/admin-bootstrap.ts` uses the Supabase Auth Admin HTTP API with a server-only key. It sends `email_confirm: true` only for the operator-supplied owner email and records an explicit `app_metadata` marker containing the deployment instance, normalized email, and OWNER role.

## Collision and idempotency controls

- Exact email lookup occurs before creation. An existing same-email account without the expected marker is a hard collision; it never receives OWNER access.
- Existing marked users must be confirmed, not actively banned, and associated with the same instance ID. Passwords are never updated.
- `admin_users.bootstrap_instance_id` and `bootstrap_email` record provenance. A partial Auth-success/DB-failure can be reconciled only when the marker matches.
- Migration `0009_admin_bootstrap.sql` adds a partial unique index on `bootstrap_instance_id`.
- A PostgreSQL advisory lock serializes API startups sharing the configured database. Auth duplicate responses are re-listed and accepted only with matching marker evidence. The lock does not pretend to make Supabase Auth and PostgreSQL one atomic transaction.
- An inactive or downgraded membership is a stop condition. Bootstrap never reactivates or promotes it.

## Authorization and secret handling

`ADMIN_AUTH_SUBJECT_ALLOWLIST` remains authoritative. A configured allowlist must contain the verified Auth UUID; bootstrap does not add or bypass it. The normal API verifier still requires a verified Supabase bearer token plus an active `admin_users` membership. Session Manager and logout behavior are unchanged.

Configuration rejects missing/placeholder Auth URL/key, weak bootstrap password, invalid email/instance ID, missing `DATABASE_URL`, and invalid schema. Auth and database failures return safe status codes to the API startup log; password, connection string, Auth key, and tokens are never logged or returned.

The bootstrap password is not stored in PostgreSQL. After the first successful run, disable the flag and remove the password from runtime secrets. Password rotation uses the approved Supabase Auth procedure, not a restart.

## Remaining operational limits

The database migration must be applied by an operator before enabling bootstrap. Production replicas should use a single controlled bootstrap startup or the shared advisory lock against the same database; a replica pointed at a different database cannot be coordinated. Live Supabase creation, real login, and browser E2E remain unverified until explicitly authorized.

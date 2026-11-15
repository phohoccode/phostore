# P08 migration to Supabase runbook

This is an operator-reviewed procedure. Codex did not connect to or write to a Supabase project.

## 1. Prepare and approve

1. Select the exact Supabase project and schema owner. Copy its connection URI from Dashboard → Connect; decide direct versus Shared Pooler Session mode based on VPS networking. Record the target without pasting the password into chat or source control.
2. Confirm a secret manager entry for `DATABASE_URL`, `SUPABASE_URL`, either `SUPABASE_SECRET_KEY` or legacy `SUPABASE_SERVICE_ROLE_KEY`, `ADMIN_SESSION_ENCRYPTION_KEY_BASE64`, and the other server-only credentials. Keep both server-side; never expose them to the browser.
3. Review the migration diff in `supabase/migrations/` and application schema assumptions. Confirm `schema_migrations`, `admin_users`, `admin_sessions`, catalog, queue, payment, and fulfillment tables, indexes, constraints, grants, and RLS policies.
4. Take and verify a backup of the source database. Define an owner-approved rollback point and a maintenance window. Do not use `db reset`, destructive seed, or automatic migration on API startup.

## 2. Non-destructive preflight

Run only after the operator has supplied the target secret and approved a read-only check. Inject `APP_ENV=production` and `DATABASE_URL` into the command environment, then run:

```powershell
pnpm db:where
```

The command executes only metadata reads (`current_database`, server address/port, schema version, table existence, and counts) and prints a redacted result. Verify the database name, server address, expected latest migration, `admin_users`/catalog table presence, TLS, and row counts. A mismatch is a stop condition; do not “fix” it by adding a second URL.

## 3. Apply schema under operator control

1. Review checksums and migration order against the backup and deployment commit.
2. Run the migration command from a controlled operator shell using the approved target only when the owner has explicitly authorized the write. The command must be pointed at the intended target and observed; never place a production URL in a committed `.env`.
3. Re-run `pnpm db:where` and compare the migration version, table existence, and counts with the backup. Verify grants/RLS using the actual application role.
4. Provision or verify the intended `admin_users` subject through a reviewed administrative procedure. Do not auto-enroll a user from a browser login.

## 4. Cut over services

1. Inject the same `DATABASE_URL` secret into API, Worker, Admin, and the one active Bot consumer. Set `APP_ENV=production`. Do not set `LOCAL_DATABASE_URL` in the production service environment.
2. Deploy `compose.production.yml`; confirm the service list contains no `postgres` service or database volume.
3. Check `/health` and `/ready`, then run `pnpm db:where` from the deployment environment. Compare the target evidence from API/worker/admin logs and the preflight output.
4. Keep sales, payOS live operations, supplier POST, Telegram live polling/webhooks, and fulfillment disabled until their separate approvals and QA gates are complete.

## 5. Rollback

If readiness, schema checks, auth, queue leases, or data invariants fail, stop the cutover, disable new writes, preserve logs with secrets redacted, and use the approved backup/rollback procedure. Do not point the service back to a hidden local URL through precedence or fallback. Record the exact migration version and target evidence for the incident review.

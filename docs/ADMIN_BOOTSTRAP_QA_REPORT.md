# OWNER bootstrap QA report

Date: 2026-11-03. Secrets and raw connection strings are redacted.

| Check | Status | Evidence |
| --- | --- | --- |
| Bootstrap disabled | PASS | Unit test confirms `SKIPPED` and performs no Auth request or database work. |
| First creation | PASS | Controlled Auth fake returns a real UUID-shaped subject; real isolated Docker PostgreSQL records one `OWNER`, `active=true` row with bootstrap markers. |
| Restart idempotency | PASS | Second run returns `EXISTS_VERIFIED`; Auth POST count remains one and the password is never resent. |
| Partial recovery | PASS | Auth marker remains while the membership row is deleted; next run returns `RECONCILED` and inserts only the marked membership. |
| Collision/marker guard | PASS | Same email without the marker returns `AUTH_USER_EMAIL_COLLISION`; different instance markers are not accepted. |
| Allowlist guard | PASS | A non-empty allowlist without a known bootstrap UUID blocks before Auth creation; no silent allowlist bypass. |
| Revoked membership | PASS | `active=false` membership returns `BOOTSTRAP_MEMBERSHIP_REVOKED_OR_DOWNGRADED`; restart does not reactivate it. |
| Concurrent startup | PASS | Two calls against one real PostgreSQL schema serialize on `pg_advisory_lock`; one returns `CREATED`, one `EXISTS_VERIFIED`, and one row remains. |
| Local migration | PASS | `pnpm db:migrate` applied `0009_admin_bootstrap.sql` to the local Docker database only. |
| API regression | PASS | With an explicit local `TEST_DATABASE_URL`, `pnpm --filter @sumistore/api test`: 24/24 passed. |
| Workspace checks | PASS | `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, and `pnpm build` completed. |
| Current local `.env` safety guard | PASS/BLOCKED as intended | The current `.env` has bootstrap enabled but a sample Supabase URL and weak password; API startup rejects it without contacting Auth. Running with `ADMIN_BOOTSTRAP_ENABLED=false` produced `/health` 200 and `/ready` 200 against local Docker PostgreSQL. |
| Live Supabase Auth creation/login | NOT_RUN | No operator-approved production Auth key or instruction was provided. No remote user was created and no real login was attempted. |
| Browser Admin E2E | NOT_RUN | `apps/admin/**` remains Gemini-owned and was not modified. |

The local fake Auth is test-only. It is not loaded by runtime code and does not represent a live Supabase Auth PASS.

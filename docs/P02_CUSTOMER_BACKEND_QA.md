# P02 backend QA

## Implemented checks

- `pnpm --filter @sumistore/api typecheck` — passed after the Customer Dashboard routes and canonical pool reuse were added.
- `pnpm --filter @sumistore/api exec tsx --test src/customer-dashboard.test.ts` — 3/3 passed (ownership, filter/page, profile/overview, delivery projection, IDOR denial and documented 503 dependency failures).
- `pnpm --filter @sumistore/api lint` — passed.
- `pnpm --filter @sumistore/admin typecheck` — passed.
- `pnpm --filter @sumistore/admin test` — 64/64 passed.
- `pnpm --filter @sumistore/database exec tsx --test src/customer-auth-migration.test.ts` — 3/3 passed, including post-0038 Telegram OIDC idempotency.
- `pnpm --filter @sumistore/admin build` — passed; all Customer BFF routes compiled.
- `pnpm typecheck` — passed across the workspace.
- `pnpm lint` — passed across API, Bot, Worker, packages and tests.
- Local runtime probe against the existing API on `127.0.0.1:3001`: `/health` 200, `/ready` 200 with database available, and unauthenticated `/customer/me`, `/overview`, `/orders`, `/connections` each returned 401 `CUSTOMER_AUTH_REQUIRED`.
- Local Next BFF probe on `127.0.0.1:3000`: `/api/customer/me` returned 401 `CUSTOMER_AUTH_REQUIRED` without a Customer cookie.
- `pnpm db:where` — local Docker database available, migration version `0039_customer_google_identity.sql`; no P02 migration was required.
- Browser live gate remains unverified: the available Computer Use browser session could not verify its current URL against the allowlist, so no provider credentials were entered and no live callback/session/ownership claim is reported.
- Customer SQL predicates use the verified identity's `customer_id`; no query accepts a customer selector from the client.
- Pagination is bounded (`limit <= 100`) and ordered by `created_at DESC, id DESC`.
- Delivery access checks retained ZIP escrow and acknowledged delivery parts without exposing encrypted payloads. The POST download path now reuses the same checks for canonical Customer sessions and legacy Telegram link sessions.
- Telegram OIDC identity provisioning keeps `sub` opaque and separate from `TELEGRAM_BOT`; only the explicit verified Bot challenge can link them. A second Supabase subject for an already claimed provider identity returns `ACCOUNT_MERGE_REVIEW_REQUIRED`; isolated database tests cover this policy.
- Regression coverage also verifies a post-0038 customer with only `telegram_user_id` is mapped on first OIDC login and remains idempotent on repeat login.

## Current gate

`CONDITIONAL GO` for local backend integration: code-level authorization and type verification are present, but live browser/provider authentication and target-environment migration/schema verification are not evidence in this snapshot.

The workspace command `pnpm test` was rerun after the identity regression fix through `scripts/test-isolated.mjs` with `NODE_ENV=test`, `APP_ENV=test`, and disabled payment/purchase runtime modes. It exited `0`; all workspace test projects passed, including API, Bot, Worker, database and Customer suites. Running the API package directly without the test environment is invalid for fixture tests and triggers the intended `P05_FIXTURE_PRODUCTION_FORBIDDEN` / `ISOLATED_TEST_REQUIRED` guards.

## Required before live GO

Run isolated Postgres tests covering Bot-only, Website-only and linked customers, filters/pagination, IDOR references, delivery escrow missing/uncertain, and concurrent link conflict. Then run the existing admin/Bot/worker/payment regressions, and use real test accounts to prove Supabase session → one `customer_id` → Customer API ownership. Keep Google and Telegram production flags disabled until those browser/provider gates pass.

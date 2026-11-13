# Customer order link `SERVICE_UNAVAILABLE` fix

Baseline: branch `main`, commit `0733421`; Node `22.13.1`, pnpm `10.34.5`; local development with Docker PostgreSQL. Existing Worker/fulfillment presentation changes were preserved. No commit or deployment was performed for this mission.

## Root cause

The reported detail request (`GET /api/customer/orders/[redacted]`, request ID `ba2f6547-f909-4c2f-a01c-4046faceaf42`) reached the real Next customer BFF. The authenticated grant lookup passed; the failure occurred in `packages/customer/src/order-access.ts:252` while evaluating the P17 read projection:

```sql
p17_resolution_state(payment_state, purchase_state, fulfillment_state, refund_state, refund_request.status)
```

The local PostgreSQL `public` schema contained the P17 tables, columns, and migration ledger entries for `0026`/`0027`, but it did not contain `p17_resolution_state(text,text,text,text,text)`. A direct read-only query reproduced SQLSTATE `42883` (`undefined_function`). The BFF correctly returned HTTP 503, but the previous client showed the generic busy message for every unexpected failure. This was a real schema outage, not an invalid token, ownership failure, ZIP key failure, or payment/provider failure.

The local ledger uses the historical 0026 checksum accepted by `packages/database/src/migrate.ts:18`; its compatibility check inspected tables/columns but did not require this function. The exact history of the missing function is not proven. Migration `0028` was applied through the normal local migration command; the operator then confirmed that reloading the previously failing order opens successfully.

The actual call graph is Bot `/orders` or `/donhang` → fragment-only token → Next `/customer/orders/open` → `GET /api/customer/session` (CSRF/pre-session bootstrap; no database or ZIP key) → `POST /api/customer/redeem` (`{token}`, Origin + CSRF) → HttpOnly same-origin session → `GET /api/customer/orders/[code]` → shared customer repository → PostgreSQL. ZIP is a separate CSRF-protected `POST /api/customer/orders/[code]/download` and requires acknowledged delivery plus decryption keys. These customer routes do not traverse Fastify or Supabase Auth and do not depend on a Telegram login in the browser.

## Changes

- `supabase/migrations/0028_p17_resolution_projection.sql` restores the canonical P17 projection with `CREATE OR REPLACE FUNCTION`; it is additive and does not mutate orders or rewrite historical migrations.
- `packages/database/src/readiness.ts` now requires the projection in the selected schema, so a deployment with the old 0026 historical checksum cannot report ready while the read function is absent.
- `apps/admin/src/lib/server/customer-orders.ts` attaches a request ID to every response and records only sanitized cause/SQLSTATE/frame metadata. Unexpected errors remain `500 INTERNAL_ERROR`; missing schema/dependency errors remain `503 SERVICE_UNAVAILABLE`.
- `packages/customer/src/order-access.ts` makes same-browser redeem recovery idempotent after a lost response, serializes concurrent session binding, and keeps consumed links denied in another browser.
- Customer client/pages now distinguish network, auth, expired-link, internal, conflict, and dependency errors; retries are user-triggered, bounded, and protected against double-click/request storms. URL history state is preserved while the token fragment is removed. A confirmed additional browser defect is fixed: a newly copied link that only changes the fragment in an existing landing tab now replaces the old expired token instead of leaving the previous error on screen.
- `scripts/config-check.mts`, `apps/admin/src/lib/server/readiness.ts`, and Compose require/validate the customer origin. No runtime fixture or provider fallback was added.

## Evidence and tests

- Direct local diagnostic: `p17_resolution_state` was absent before migration `0028`; after `pnpm --filter @sumistore/database migrate:local`, the function exists in `public`.
- `apps/admin/__tests__/customer-order-access.test.ts`: 12 subtests pass, including historical missing projection → 503/SQLSTATE `42883` → migration repair → 200 with unchanged grant, lost response recovery, concurrent redemption, replay isolation, malformed input, CSRF, and sanitized logs.
- `apps/admin/__tests__/customer-client.test.ts`: network/dependency/auth/internal mapping and bounded retry tests pass.
- `pnpm --filter @sumistore/admin test`: **70 passed**.
- `pnpm test`: **393 passed, 0 failed** across the workspace.
- `pnpm typecheck`, `pnpm lint`, Prettier checks, and `pnpm build` with a fresh `ADMIN_BUILD_DIR`: **PASS**.
- `node tests/p10-browser.mjs` against an isolated PostgreSQL schema and intercepted provider/Telegram transports: **PASS**. Real browser coverage included Telegram link → redeem → detail, reload, ZIP download, mobile 390px, desktop 1440px, same-session replay recovery, missing-cookie detail denial (`401`), invalid token (`410`), replacing a bad fragment with a new link in the same tab, a schema outage (`503`) followed by recovery (`200`), zero additional customer requests during 45 seconds idle, no page errors, and no live supplier/Telegram activity. Fastify `/ready` also returned 200 against the isolated DB. Screenshots: `.qa-artifacts/p10/customer-mobile.png`, `.qa-artifacts/p10/customer-desktop.png`, and `.qa-artifacts/p10-link-fix/schema-outage.png`; redacted network evidence: `.qa-artifacts/p10-link-fix/browser-evidence.json`. All browser requests to other origins were aborted by the harness.
- A separate production-build browser attempt was not stable and is **NOT_RUN to completion**; production Docker runtime is not certified. Expired/revoked tokens/sessions, malformed inputs, foreign order IDs, missing configuration and the missing P17 function repair are proven by BFF/PostgreSQL tests. No source data or mock runtime endpoint was substituted.
- Diagnostic artifacts contain sanitized shapes/codes only, and screenshots use synthetic test orders. No customer token, cookie or credential is included in the report.

## Status

**Reported local bug: FIXED. FIXED_IN_CODE: YES. LOCAL_VERIFIED: YES. DOCKER_VERIFIED: NOT_RUN. VPS_VERIFIED: NO.**

Deployment parity remains **PARTIAL**: `docker compose -f compose.production.yml config --quiet` passed with an explicit test release name, but no new image/Compose runtime was started. The working tree currently contains an unrelated edit commenting `output: 'standalone'` in `apps/admin/next.config.mjs`; `Dockerfile:54` requires `.next/standalone`. That edit is preserved and must be resolved before a release image can be certified. A successful frontend build alone does not verify the Docker packaging contract.

No payment, supplier purchase, refund, or private Telegram delivery was performed by this QA. Production requires applying migration `0028` through the approved production migration process, then verifying the public customer origin and readiness endpoint. The production VPS was not accessed or changed.

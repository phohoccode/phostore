# QA evidence

- `pnpm --filter @sumistore/api exec tsx --test src/revenue-timeline.test.ts` — PASS (PostgreSQL isolated schema: zero fill, ICT boundary, LIVE/TEST/status filtering, missing cost, duplicate payment, auth, EXPLAIN and safe integer).
- `pnpm typecheck` — PASS.
- `pnpm build` — PASS (API and Next.js production build).
- `pnpm --filter @sumistore/admin lint` — PASS.
- `pnpm lint` — PASS; Admin lint was also run separately because the root script excludes it.
- `pnpm --filter @sumistore/api --filter @sumistore/admin --filter @sumistore/admin-server test` — Admin 61/61 and admin-server 11/11 PASS. Initial API run 36/37: existing fulfillment fixture refused inherited PURCHASE_RUNTIME_MODE=live (`P05_FIXTURE_PRODUCTION_FORBIDDEN`). Setting NODE_ENV=test alone did not resolve it.
- `$env:NODE_ENV='test'; $env:PURCHASE_RUNTIME_MODE='test'; pnpm --filter @sumistore/api test` — 37/37 PASS. Overrides apply only to this test process, not .env or running services. No payment/supplier network action was performed.
- `pnpm --filter @sumistore/admin exec tsx --test __tests__/revenue-timeline.test.ts` — PASS.
- After extending coverage, the dedicated PostgreSQL test passed again with explicit one-order, duplicate audit replay and refunded gross-receipt assertions; the Admin timeline file passed 2/2 including real BFF URL selection and no retry on 503. The earlier full Admin run had 61 tests before this additional provider case.
- Browser reproduction: `node tests/browser/revenue-timeline.mjs` against already running local Admin/API; no response interception or runtime mock. Browser result recorded separately below. Do not start the full pnpm dev command solely for this check, since it also starts bot and worker.
- Database checks used only `isolatedTestDatabase()` and `EXPLAIN`; no live operational data was modified.

EXPLAIN successfully planned the parameterized query in the isolated migrated PostgreSQL schema. This establishes SQL validity, not production-scale performance. No production benchmark or operational data export was performed.

## Browser outcome: NOT_VERIFIED
The existing localhost:3000 server did not yield a timeline response during two attempts (response timeout / login wait). This does not establish a working chart on that running server. A fresh production Admin started on port 3100 and API on 3101, but the automatic command approval review blocked restarting the Admin with ADMIN_API_ORIGIN pointing at the fresh API. The tool returned only `blocked by policy`, without a more specific reason. Temporary servers were stopped. No successful screenshot or Network response is claimed. Reproduce against a restarted deployment containing this changeset with `node tests/browser/revenue-timeline.mjs`; QA_ORIGIN may select localhost:3100. The script uses the existing real login harness and no route interception.

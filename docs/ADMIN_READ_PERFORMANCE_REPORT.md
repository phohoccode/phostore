# Admin overview and catalog read performance

Date: 2026-11-20 (Asia/Saigon)

The audit reproduced two sources of delay in the current implementation. The shared catalog projection joined
the one-row CanBoSo/Vuavia control tables to every offer. With stale planner
statistics this produced a huge row estimate and PostgreSQL spent most of the time
compiling JIT code. The product statistics endpoint then fetched every matching
product row and rebuilt the complete DTO in JavaScript even though it returned only
seven counters. The overview page also held its entire skeleton until optional
wallet, health, fulfillment and catalog-stat requests completed.

The fix adds migration `0066_catalog_projection_read_plan.sql`, replacing the
control-table joins with bounded scalar lookups while preserving fail-closed gates.
`CatalogAdminRead.stats()` now performs the existing policy in SQL and returns one
aggregate row, preserving the 10,000-row guard and money validation. The overview
client delivers KPI and order sections independently; slow optional reads update
their own cards and never block the page. Admin navigation disables speculative
prefetch of private pages.

## Local benchmark

The reproducible benchmark uses isolated PostgreSQL, 1,654 products, 176 categories,
20,000 unrelated audit rows, 10 samples after two warmups and one concurrent caller.
The previous implementation is loaded from commit `de08f09`; full plans and exact
JSON row sizes are in [`ADMIN_READ_BENCHMARK.json`](./ADMIN_READ_BENCHMARK.json).

| Operation                | Before p50 | After p50 | Before rows/bytes |  After rows/bytes |
| ------------------------ | ---------: | --------: | ----------------: | ----------------: |
| Product statistics       | 210.566 ms | 12.463 ms |   1,654 / 713,086 |           1 / 131 |
| Default product page     | 892.588 ms | 29.486 ms |       25 / 34,749 |       25 / 34,749 |
| Attention product filter | 661.196 ms | 60.025 ms | 1,654 / 4,257,077 | 1,654 / 4,257,077 |
| Categories               | 267.019 ms |  5.013 ms |      176 / 21,987 |      176 / 21,987 |

These are local measurements, not VPS or Supabase billing measurements. The
statistics response size is reduced because the endpoint only needs counters. List
and filtered-list payloads are intentionally unchanged so the Admin DTO contract
and table behavior remain intact.

The isolated browser check used a real encrypted local Admin session, intercepted
only the Admin API responses and deliberately held `/catalog/products/stats` open.
It passed with KPI visible before stats, refresh preserving existing content, the
product table visible before stats, and no browser runtime errors. It did not call
Supabase, suppliers or a production endpoint.
Its result is in [`ADMIN_READ_UI_VALIDATION.json`](./ADMIN_READ_UI_VALIDATION.json).
This browser run used Next development mode (including Strict Mode's cancelled
duplicate effects); it is a behavior check, not an HTTP latency benchmark. No
authenticated production browser session or production query plans were available.

Reproduce the SQL benchmark from the repository root (PowerShell):

```powershell
$env:APP_ENV='test'; $env:NODE_ENV='test'
$env:PAYMENT_RUNTIME_MODE='disabled'; $env:PURCHASE_RUNTIME_MODE='disabled'
pnpm --filter @sumistore/catalog exec tsx src/admin-read.benchmark.ts --output=../../docs/ADMIN_READ_BENCHMARK.json
```

## Validation and rollout

- Catalog full suite: 72 passed, including stats-policy parity and projection-gate tests.
- Database full suite: 42 passed.
- Focused API read/catalog suites: 22 passed.
- Admin full suite: 264 passed (including the 18 focused data/BFF/sync/dashboard tests).
- Workspace typecheck, changed-file ESLint and Admin Next lint: passed.
- Admin production build: passed.
- Isolated deployment/migration tooling tests: 5 passed.

Migration `0066` must be applied by the reviewed production migration runner before
the new projection plan is used. It does not enable any supplier, purchase mode,
payment mode or live sale. Keep existing production gates unchanged and benchmark
the real VPS with `EXPLAIN`/telemetry after migration; the local numbers do not
prove production latency or egress reduction.

Review the pending migration plan first: do not assume the target already has
`0065`, and do not apply earlier pending financial/supplier migrations blindly.
The view replacement is compatible with the previous app and performs no data
backfill or index build. It retains view permissions, namespaced categories, source
currency checks and disabled sales for sources without an approved purchase path. No environment variables, purchase
POSTs, pool settings, Auth/session cache, scheduler intervals or financial writes
were changed.

After the approved migration, rebuild API/Worker/Admin from the reviewed release
and run readiness checks. Inspect the emitted API timings/query bytes for
`/admin/catalog/products/stats`, `/admin/catalog/products`, `/admin/catalog/categories`
and `/admin/overview`; compare browser TTFB, errors and pool wait under the same
traffic. If overview remains slow, use its request ID to distinguish Auth/BFF waits
from database time before changing security or financial policy.

Rollback can restore the prior application images while keeping the compatible
optimized view. Do not delete migration history or restore the slow joins just to
clear a release mismatch. Existing deployment/security/live-sales gates remain
separate from this performance fix.

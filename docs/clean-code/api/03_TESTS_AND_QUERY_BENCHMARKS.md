# Tests and query benchmarks

## Checks

| Check | Result |
| --- | --- |
| `pnpm --filter @sumistore/api typecheck` | Pass |
| `pnpm --filter @sumistore/api lint` | Pass |
| `pnpm --filter @sumistore/api build` | Pass |
| Focused API performance tests | Pass: overview and resolution page/count barriers both prove concurrent start |
| API admin-read contract tests | Pass: auth, pagination, redaction, owner identity, overview and SQLSTATE-safe diagnostics |
| Workspace isolated test harness | Existing repository harness; direct package test without injected isolated environment is correctly rejected by safety guards |

## Regression evidence

- The barrier test in `admin-read-performance.test.ts` would time out if either independent read returned to sequential scheduling.
- The owner customer-detail assertion fails before the role-forwarding fix because recent orders are mapped with the default admin redaction.
- Existing API tests cover invalid input, `401/403/404/409/422/503`, request IDs, webhook signature/replay/wrong binding, refund races, readiness failures and safe error logs.

## Query and latency evidence

- Existing Fastify traces report `dbQueryCount`, `dbQueryTotalMs`, pool acquire timing and route duration. Typical isolated traces observed during the audit were one query for admin list reads, two for order detail, two for resolution list, and three for fulfillment detail before the independent-read scheduling changes.
- The changes reduce wall-clock scheduling for independent reads; they do not claim fewer SQL statements. Query count and response shape remain stable.
- A statistically meaningful p50/p95 production benchmark is intentionally not claimed. Local isolated PostgreSQL fixtures do not represent production data volume, network latency or pool contention. Any rollout decision still requires an approved read-only staging/production trace with p50/p95, pool wait, payload size and `EXPLAIN` evidence.

## Safety gates

- Fixture tests must run through `pnpm test` / `scripts/test-isolated.mjs` with `NODE_ENV=test`, `APP_ENV=test`, disabled live payment/purchase modes and isolated PostgreSQL.
- No test uses production Supabase, live payOS, supplier purchase POST or customer Telegram delivery.

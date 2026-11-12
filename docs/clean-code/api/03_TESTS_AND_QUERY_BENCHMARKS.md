# Tests and query benchmarks

## Checks run

| Check | Result |
| --- | --- |
| `pnpm --filter @sumistore/api typecheck` | Pass |
| `pnpm --filter @sumistore/api lint` | Pass |
| Focused concurrency test | Pass |
| Isolated admin-read, diagnostics and performance tests | 7 passed |

The isolated admin-read run used a local per-test PostgreSQL schema and completed in about 2.1 seconds on the development machine. It covered authenticated orders/customers/overview/settings reads, pagination and status filtering, unknown payment mode accounting, SQLSTATE-safe diagnostics, and the new concurrency regression.

## Query evidence

The Fastify request trace records `dbQueryCount`, `dbQueryTotalMs` and route duration. Before and after this change, overview intentionally performs two queries: one KPI aggregate and one latest wallet snapshot. The optimization changes scheduling only; it does not remove either query or alter the data contract. The focused test verifies both queries are started before either completes.

The benchmark is representative of the isolated fixture and local PostgreSQL only. It is not a production p95 claim; network latency, pool contention and production data volume require a read-only production trace or an approved staging benchmark.

## Baseline gate

Running `pnpm --filter @sumistore/api test` without the repository's isolated environment variables produces fixture guard failures. Those failures identify unsafe direct execution and are recorded separately from code regressions. The supported repository-wide command is `pnpm test`, which injects the isolated test environment.

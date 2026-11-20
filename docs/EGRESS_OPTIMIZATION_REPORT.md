# Supabase egress optimization report

Date: 2026-11-20 (Asia/Saigon)

The implementation reduces response data returned by several read paths while
preserving payment, checkout, stock, price, supplier approval, queue lease and
delivery behavior. It does not claim a reduction in Supabase's billed egress:
the production target could not be inspected because the local production URL is
`sslmode=require`, while the audit requires verified TLS before a read-only probe.

## Exact changes

| File                                                                       | Change                                                                                                                                                                                                                                                                                      | Safety boundary                                                                    |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `packages/catalog/src/catalog-admin-read.ts`                               | Default Admin catalog list now materializes bounded IDs, SQL-pages those IDs and projects details only for the selected page, with a one-snapshot total and the existing 10,000-row guard. Stats selects only existing policy inputs; status/sort paths retain the prior complete DTO path. | Same DTOs/order/filters and derived policy; no write or cache                      |
| `packages/catalog/src/canboso-read.ts`                                     | Products/orders snapshot pages are sliced in PostgreSQL with `jsonb_array_elements` and ordinality. `data_count` preserves the original total; wallet and malformed-data paths stay unchanged.                                                                                              | Same page/limit/total/error/freshness contract; source refresh and quota unchanged |
| `packages/catalog/src/vuavia-read.ts`                                      | `catalogHealth()` reads only `fetched_at`, `last_attempt_at` and `error_code`; full product JSON is reserved for `snapshot()` callers.                                                                                                                                                      | Same health DTO and stale/configured semantics; no supplier request change         |
| `packages/catalog/src/catalog-operations-read.ts`                          | Wallet and sync-history queries select required columns. Health asks for one latest non-balance run; public history remains capped at 50.                                                                                                                                                   | Same wallet/run/health DTOs; no schedule change                                    |
| `packages/database/src/query-telemetry.ts`                                 | Added bounded numeric query aggregates: hashed query fingerprint, executions, errors, rows, sampled decoded-value bytes, duration and acquisition waits. Emission is one summary per service/pool per minute.                                                                               | No SQL/parameters/rows/PII logged; estimate is not wire/billing bytes              |
| `packages/config/src/performance.ts` and `packages/database/src/pool.ts`   | Active API/Worker traces now include returned rows and estimated decoded bytes. API, Worker, Bot and Admin pools can emit the same bounded summary.                                                                                                                                         | Numbers only; no behavior changes to pool size/timeouts/TLS                        |
| `packages/catalog/src/egress-read-model.test.ts` and `egress.benchmark.ts` | Added isolated fixture parity tests and reproducible before/after benchmark.                                                                                                                                                                                                                | Uses local isolated PostgreSQL; no supplier or production connection               |

No migration, index, environment variable, runtime cadence, payment query,
fulfillment query, supplier POST or production database was changed.

## Release decision for VPS

This commit is **not payment-certified or production-deploy-ready by itself**.
The application read optimizations are low-risk and the supplier integration remains
behind the existing runtime and database gates, but the release gate stays closed
until the VPS operator completes the runbook's verified-TLS preflight, backup and
reviewed forward-migration plan. The local payment command has 30 tests with 25
passing and 5 failing (status-recovery assertion, statement timeout, and three
deadlock cases); the same five cases fail in the historical `05dabc3` harness, so
these results do not establish that this change caused those failures. This remains an unresolved
release limitation. Keep `PAYMENT_RUNTIME_MODE=disabled`,
`PURCHASE_RUNTIME_MODE=disabled`, `BOT_POLLING_ENABLED=false` and
`SALES_MAINTENANCE=true` on first rollout. Do not enable live purchase merely
because `VUAVIA_API_KEY` is present.

The repository Compose contract forwards `VUAVIA_API_KEY` to API and Worker and
the production template declares it, but the private VPS file must contain the
reviewed key without committing or printing it. The database URL must use the
mounted Supabase CA with `sslmode=verify-full`; the local template's
`sslmode=require` is only a placeholder and is not release evidence. Production
egress reduction also remains unverified until comparable 24--72 hour dashboard
and application telemetry is collected.

## Local before/after evidence

The benchmark uses 10 samples after two warmups, one concurrent caller, 250 catalog
rows, 500 supplier snapshot items and 60 sync runs. The baseline implementation is
loaded from commit `05dabc3`; source hashes and full EXPLAIN summaries are in
`docs/EGRESS_BENCHMARK.json`. Bytes below are exact UTF-8 JSON bytes for decoded
row arrays. They are a proxy for application response size, not PostgreSQL wire,
TLS or Supabase billing bytes.

| Operation                  | Before rows / JSON bytes | After rows / JSON bytes |                   Change |            p50 latency |
| -------------------------- | -----------------------: | ----------------------: | -----------------------: | ---------------------: |
| Admin default catalog page |          250 / 2,926,981 |            25 / 293,103 | rows −90.0%, JSON −90.0% | 648.737 ms → 89.242 ms |
| Admin stats                |          250 / 2,926,981 |           250 / 112,874 |              JSON −96.1% |  58.900 ms → 42.056 ms |
| CanBoSo snapshot page      |            1 / 1,382,895 |              1 / 69,232 |              JSON −95.0% |   17.572 ms → 5.761 ms |
| Vuavia catalog health      |            1 / 1,382,895 |                 1 / 106 |             JSON −99.99% |   17.956 ms → 0.628 ms |
| Catalog health             |              51 / 24,149 |                 2 / 440 | rows −96.1%, JSON −98.2% |    1.643 ms → 0.942 ms |

Query counts remain 1 per operation, except catalog health which remains 2.
Default-list p95 was 691.502 → 131.971 ms; stats 64.490 → 44.069 ms;
CanBoSo 20.901 → 6.396 ms; Vuavia 20.494 → 0.850 ms; catalog health
2.072 → 1.183 ms. These ten-sample quantiles are descriptive, not a capacity test.
EXPLAIN showed default-list shared-hit blocks 559 → 125 and stats 3,488 → 754;
no measured plan wrote temp blocks. CanBoSo moves slicing work into PostgreSQL:
its SELECT execution time increased from 0.100 to 3.718 ms while end-to-end
latency and returned bytes fell. No connection-pool contention was deliberately
generated: mean observed acquisitions were below 0.11 ms for these sequential
cases. Production DB load and pool contention remain unmeasured.

Reproduce from the repository root (PowerShell):

```powershell
$env:APP_ENV='test'; $env:NODE_ENV='test'
$env:PAYMENT_RUNTIME_MODE='disabled'; $env:PURCHASE_RUNTIME_MODE='disabled'
pnpm --filter @sumistore/catalog exec tsx src/egress.benchmark.ts --output=../../docs/EGRESS_BENCHMARK.json
```

## Validation

The new parity suite verifies complete DTO equality for default pages, empty and
deep pages, search and supplier scopes, derived statuses, sorting, the 10,000-row
guard, CanBoSo page totals/order/errors, Vuavia stale/error/configured health and
the 50-row history contract.

The query telemetry suite verifies driver values, bounded recursive sampling,
hashed fingerprints, one completion per execution, a 64-fingerprint cap,
acquisition waits, reset behavior and logger failures. Existing database telemetry
tests still pass. Typecheck passed for config, database, catalog, API, Worker, Bot
and Admin during this change.

The focused API/Admin/supplier/fulfillment suites passed, including checkout,
Vuavia, wallet, catalog, supplier operations, Admin reads and Worker tests. The
full payments command was also run. Its existing local PostgreSQL stress cases
reported statement-timeout/deadlock and status-recovery assertion failures; the
same classes reproduce against a baseline harness using commit `05dabc3`, and no
files under `packages/payments`, `packages/fulfillment` or `packages/customer` are
changed in this optimization. The payment stress failures remain an explicit
validation limitation and must be resolved before treating the release as a
payment-certified production artifact.

The machine-readable validation record is [`EGRESS_VALIDATION.json`](./EGRESS_VALIDATION.json).
The exact changed-file manifest for this audit is:

```text
apps/admin/src/lib/server/customer-auth.ts
apps/admin/src/lib/server/customer-orders.ts
apps/admin/src/lib/server/readiness.ts
apps/admin/src/lib/server/session.ts
apps/api/src/index.ts
apps/bot/src/index.ts
apps/worker/src/index.ts
packages/catalog/src/canboso-read.ts
packages/catalog/src/catalog-admin-read.ts
packages/catalog/src/catalog-operations-read.ts
packages/catalog/src/runtime.ts
packages/catalog/src/vuavia-read.ts
packages/config/src/performance.ts
packages/database/src/index.ts
packages/database/src/pool.ts
packages/database/src/query-telemetry.ts
packages/database/src/query-telemetry.test.ts
packages/database/src/telemetry.test.ts
packages/catalog/src/egress-read-model.test.ts
packages/catalog/src/egress-test-fixture.ts
packages/catalog/src/egress.benchmark.ts
docs/EGRESS_AUDIT.md
docs/EGRESS_BENCHMARK.json
docs/EGRESS_OPTIMIZATION_REPORT.md
docs/EGRESS_VALIDATION.json
```

The focused validation counts are config 13, database 41 plus the overlapping
telemetry target 7, catalog 69, Worker 62, API 46, and Admin 28; workspace
typecheck, changed-file formatting and changed backend lint passed. The isolated
deployment harness also passed 5/5 operator tests. A full repository ESLint run
still reports an existing unrelated unused `CatalogTransaction` in
`packages/catalog/src/sync.ts`; this audit did not change that file. `pnpm audit
--prod` reports 3 critical, 15 high, 14 moderate and 2 low advisories, so the
public deployment gate remains blocked until dependency review/patching is done. The benchmark uses local isolated
PostgreSQL and exact JSON byte counts. Runtime telemetry uses bounded decoded-value sampling (at most 512 visited
nodes, depth 8, 8 array samples, 64 object fields and 4,096 characters per
sample), at most 64 query fingerprints plus an overflow bucket, and one numeric
summary per pool per minute. Streaming queries are excluded; fingerprints are
local SHA-256 labels and are not PostgreSQL `queryid` values. These estimates do
not represent wire, TLS or billed egress and no new environment variable was
introduced.

## Remaining risks and deliberately deferred work

- Production `pg_stat_statements`, active connection state, query counters, snapshot
  sizes and actual request/replica counts remain unavailable. No top contributor to
  the 617.632 MB daily dashboard observation is proven.
- Stats still maps the shared DTO model, so its query includes policy inputs needed
  to preserve warning/status semantics. A deeper SQL aggregate rewrite would need
  an EXPLAIN and parity review first.
- Checkout quote, payment reconciliation, purchase evidence, delivery/download,
  queue recovery and signed-token resolution were inspected but left unchanged.
  Fresh stock/price and financial correctness take priority over speculative savings.
- No index migration is proposed. Existing indexes and read plans need target
  database evidence before adding or changing indexes.
- The local benchmark's p95 and database block counts are fixture-specific. They
  cannot be converted into production MB/day.

## Rollback

The application changes are isolated and reversible in one release. Revert the
focused files listed above, rebuild the API/Worker/Admin images from the reviewed
commit, and recreate the affected services. No migration rollback, data rewrite,
pooler switch or environment change is required. If telemetry output is noisy,
remove the `service` argument at each pool construction while retaining the core
pool behavior; do not disable TLS or delete query evidence.

## 24–72 hour production observation plan

1. Deploy only after the target commit, image digests, dependency audit, TLS,
   backup/PITR and migration plan have their own release approval. Keep payment,
   purchase, bot polling and maintenance modes at the approved safe values.
2. For a comparable 24-hour window before and after, collect daily Supabase egress,
   service request counts, active replicas/tabs, API route counts, worker cycles,
   scheduler ticks, and the emitted per-service database summaries. Export only
   numeric aggregates and 16-character fingerprints.
3. If the managed role permits it, read `pg_stat_statements` without reset and
   record counter deltas for the top fingerprints by calls, rows and execution
   time. Pair those with app-estimated returned bytes; label both as separate
   measures.
4. Compare catalog list/stats, supplier health, wallet and sync endpoints for
   freshness/error parity. Verify checkout quote, payment webhook idempotency,
   reconciliation, supplier purchase deduplication, delivery outbox and worker
   leases using the existing staging suite before any live capability change.
5. Continue to 72 hours if traffic is variable. Attribute improvement to this
   release only when comparable traffic and replica counts show lower egress and
   the same correctness/error rates. Otherwise keep the finding as unconfirmed.

The authoritative local benchmark is [EGRESS_BENCHMARK.json](./EGRESS_BENCHMARK.json),
and the Phase A inventory/evidence gap is [EGRESS_AUDIT.md](./EGRESS_AUDIT.md).

# Supabase Shared Pooler egress audit

Audit date: 2026-11-20 (Asia/Saigon). Baseline source: `05dabc3`.

## Evidence and limits

The supplied dashboard observations are 3.22 GB of a 5 GB billing-period allowance,
and approximately 617.632 MB Shared Pooler egress on 2026-11-19 (99.1% of that day's
reported egress). They do not identify a query, request count, connection count,
application instance, or the bytes attributable to this repository.

Phase A inspected source and configuration without modifying application code,
services, database schemas, schedules, or credentials. The working tree initially
contained unrelated untracked `supabase/.temp/`; it is outside this task.

The private local `.env.production` describes a Supabase Session Pooler endpoint on
port 5432, but its TLS mode is `require`, not `verify-full`. The audit's read-only
network probe stopped **before connecting** rather than weaken verification or
silently change the configured URL. This says nothing about the actual VPS's
private environment. Production `pg_stat_statements`, `pg_stat_activity`, snapshot
sizes, request volumes, service replica counts, and query plans are therefore
**UNAVAILABLE**, not zero. No production root cause or MB/day reduction is claimed.

Existing `performance.ts` and database pool instrumentation record query/acquisition
counts, errors, total/max duration within active traces. API request summaries and
Worker handler summaries expose these; idle Worker polling, scheduler work and many
Next server database reads have no active trace. They do not measure returned bytes
or attribute them by query. PostgreSQL `rows`, block reads and execution times do
not directly measure billed egress either.

## Pool and client inventory

All runtime clients use the canonical `DATABASE_URL`; the target depends on each
process's private environment. A repository Compose file alone cannot prove which
host or replica is running. Runtime pools are lazy and module/process scoped, not
normally constructed for every request. Default `createRuntimePool` settings:
max 8, min unspecified (pg default 0), acquire timeout 3 s, idle timeout 30 s,
query/statement timeout 10 s. TLS certificate verification remains enabled.

| Consumer                  | Actual wiring and lifetime                                                                                                                  | Capacity / exception                                                                                         |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| API                       | `apps/api/src/index.ts` → `createCatalogRuntime`; one pool shared by catalog, payment, customer verifier, Admin reads and fulfillment reads | max 8; temporary startup settings pool closed in `finally`                                                   |
| Worker                    | `apps/worker/src/index.ts` → catalog runtime; same pool reused by runner, scheduler, fulfillment and quota                                  | max 8; temporary bootstrap pool closed; transactions release clients                                         |
| Bot                       | `apps/bot/src/index.ts`; startup probe closed, persistent pool only when polling capability enabled                                         | max 8; polling singleton occupies one checked-out session; do not move to transaction pooler                 |
| Next Admin sessions       | `server/session.ts:getDatabasePool` cached module pool                                                                                      | max 5, acquire 2 s                                                                                           |
| Next customer auth        | `server/customer-auth.ts:getRepo` cached module pool                                                                                        | max 5, acquire 2 s; repository wrappers reuse it                                                             |
| Next customer order links | `server/customer-orders.ts:access` cached module pool                                                                                       | max 8, idle 1 s; possible TLS/connection churn, not proof of dominant result bytes                           |
| Next readiness            | `server/readiness.ts:createCheck` cached check and pool                                                                                     | max 8; schema check cache 5 s; Next bundles/processes can multiply these pools                               |
| API factory fallback      | `apps/api/src/server.ts` raw `new Pool` only when no supplied pool/check                                                                    | max 1, idle 1 s; normal API entrypoint supplies the shared pool and bypasses this branch                     |
| Ops CLI                   | `deploy/{preflight,migrate,adopt-supabase-ledger,runtime-db-audit}.mjs`                                                                     | bounded one-shot pools, normally max 1; not scheduled by Compose                                             |
| Other scripts/tests       | explicit runtime pools or local-only `createLocalPool` helpers                                                                              | no evidence these run on VPS; reproduction scripts can write data and were not used for production diagnosis |

Maximum configured pool slots are not simultaneous connections, transferred bytes,
or an explanation of Shared Pooler egress. No pool size/provider/region change is
recommended from current evidence.

## Workload inventory

| Trigger                 | Cadence, concurrency and shape                                                                                                             | Returned-data bound / bytes evidence                                                                                                              |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Worker runner           | `runner.ts`, 1 s sleep after a serial tick; beforeTick, expired lease recovery and atomic SKIP LOCKED claim                                | empty polls return small records; due work bounded per claim; up to 86,400 idle cycles/day/replica, less under work/latency                       |
| Fulfillment beforeTick  | `fulfillment-runtime.ts`, every enabled runner tick: readiness TTL update, recovery, exact-reference supplier polling, notification outbox | supplier poll due IDs LIMIT 5; backoff 30–300 s, cap 20; recovery payload sizes require production measurements; do not slow/skip this for egress |
| Worker observability    | `observability.ts`, default 15 s, single-flight                                                                                            | readiness plus one queue aggregate row; capability renewal; max 5,760 pulses/day                                                                  |
| Catalog scheduler       | `catalog-scheduler.ts`, every 10 s, noOverlap plus DB advisory lock                                                                        | settings and latest/max sync rows; max 8,640 wakeups/day; no interval change proposed                                                             |
| SumiStore catalog       | scheduler default 900 s; configured 0/300/600/900/1800/3600 s; durable job singleton                                                       | bounded upstream pages/batches; upsert counters returned; supplier HTTP is separate from pooler egress                                            |
| CanBoSo products        | scheduler at most once/60 s per active scheduler; quota and refresh lock                                                                   | up to 1,440 full refreshes/day; snapshot read then returned default page 50, but originally fetches whole JSON from DB                            |
| Supplier balances       | balanceSync every 60 s; registered-source locks and quota                                                                                  | small wallet snapshots/counters; max 1,440 cycles/day; no purchase-balance cache introduced                                                       |
| Vuavia products/balance | independent task at most once/60 s; sequential endpoints, refresh lock/cooldown, 120 s products deadline                                   | products can contain up to 100 × 100 upstream offers; full snapshot stored; health originally retrieves it unnecessarily                          |
| API payment maintenance | `index.ts`, every 15 s, single-flight: expiry, webhook drain, pending/cancellation reconciliation                                          | pending recovery LIMIT 20, caller bound <=100; financial correctness takes priority                                                               |
| Bot polling             | `bot-polling.ts`: Telegram long poll timeout 25 s; settings/health each loop/update; paused delay 2 s                                      | single-flight payment maintenance each enabled loop; frequency depends on updates and upstream latency                                            |
| Auth cleanup            | Worker beforeTick every 600 s                                                                                                              | delete/update command results; not changed                                                                                                        |
| Docker health           | API/Admin every 10 s; Worker 15 s; Bot 30 s                                                                                                | Worker/Bot health reads local runtime-health file; API/Admin DB readiness includes ledger rows + privileges/schema checks on 5 s cache miss       |
| Admin Overview          | page load/manual refresh; composes KPI, revenue, orders, badges, health, wallets                                                           | KPI uses SQL aggregates (one row plus one balance row), not raw order histories; badge composition does multiple bounded calls                    |
| Admin wallet page       | 60 s snapshot polling, visible page                                                                                                        | three source reads, no new provider POST; bytes depend on snapshot type                                                                           |
| Customer announcements  | Visible context polls every 90 s and on focus                                                                                              | limit 50; in-flight guard; actual active tabs unknown                                                                                             |
| Admin badges/status     | Route/load refresh with throttle and in-flight deduplication                                                                               | bounded operational reads; request volumes unknown                                                                                                |
| Product sync UI         | run polling 1.5 s, then 3 s after 30 s; bounded 300 s deadline                                                                             | run endpoint reads at most 50 rows even for an exact run ID; latest health originally reads 50 when only one is needed                            |
| Public catalog          | visible products page refresh every 30 s                                                                                                   | SQL pagination default 24, max 100; count sentinel and stock freshness preserved                                                                  |
| Customer orders/payment | legacy detail 3 s, order-link detail 5 s, payment-status default 3 s while enabled                                                         | owner-scoped queries, status/QR freshness, no new cache or schedule change                                                                        |
| Checkout quote          | event driven, 1–20 deduplicated lines, repeatable-read transaction                                                                         | per-line product/hold lookups (N+1); fresh stock/price and ownership must remain; deferred from automatic optimization                            |

These are source defaults, not observed production execution counts. Browser
visibility, active tabs, replicas, DB overrides, errors and runtime gates change
actual frequency.

## Ranked findings and prioritized plan

`B` is measured returned JSON bytes/execution; `R` is observed executions/day.
Without production `R`, `B × R` is an estimate, not a billing measurement.
Reproducible local fixture measurements are recorded in the optimization report.

| Rank | Evidence at baseline                                                                                                                         | Trigger and estimated bytes/day                                                                    | Risk / proposed change / confidence                                                                                                                                       |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | `catalog-admin-read.ts:22–52`: fetch <=10,001 complete products, map/filter/sort then slice; includes long description/instructions/warranty | each list request, even default page 25; `B_all × R_list`; production value unknown                | SQL-page only the no-status/default-sort path, preserve 10,000 breadth guard, stable order and one-snapshot total; medium implementation risk, high confidence over-fetch |
| 2    | `catalog-admin-read.ts:63–68`: stats repeats full DTO projection although only policy/status fields are used                                 | each stats request, often alongside list; `B_all × R_stats`                                        | project only fields consumed by existing policy; do not duplicate policy in SQL; low risk, high confidence                                                                |
| 3    | `vuavia-read.ts:33–53`: catalogHealth calls snapshot('products'), whose query selects entire `data`                                          | each source health read; if read every minute, `B_snapshot × 1,440` per reader/day (scenario only) | metadata-only SQL, identical freshness/config/error behavior; low risk, high confidence                                                                                   |
| 4    | `canboso-read.ts:125–181`: select full snapshot array then JS slice for products/orders                                                      | each snapshot page or refresh return; `B_array × R_read`; refresh path alone up to 1,440/day       | JSON array slice in PostgreSQL, keep order, total, schema errors, wallet path and freshness; low risk, high confidence                                                    |
| 5    | `catalog-operations-read.ts:66–74`: health fetches/maps 50 runs but returns only latest non-balance run                                      | health request; `(B_50 - B_1) × R_health` avoidable                                                | SQL LIMIT 1 for health; explicit run/wallet columns; no cache; low risk, high confidence                                                                                  |
| 6    | readiness ledger + privilege checks, cache 5 s; API/Admin health intervals 10 s, Worker 15 s                                                 | ledger rows each cache miss; `B_readiness × R_checks`, production value unknown                    | instrument before changing correctness/readiness policy; medium confidence workload, unknown egress rank                                                                  |
| 7    | financial `SELECT *`/`RETURNING *`: purchase snapshots, evidence/recovery/download; large bytea and JSON possible                            | purchases, retries, downloads or polls; production value unknown                                   | inventory only; do not modify financial SQL or fencing without focused review; impact unproven                                                                            |
| 8    | signed-token product/category resolution scans IDs up to 10,001 (`customer-catalog.ts`); checkout per-line lookups                           | bot browse/quote events; production value unknown                                                  | measure before replacing token resolution or batching financial reads; auth/freshness risk                                                                                |
| 9    | OFFSET pagination on Admin/customer lists; order-detail event timeline lacks explicit cap                                                    | request-driven; LIMIT usually <=100; detail timeline grows with history                            | OFFSET affects DB work, not automatically returned bytes; keep pagination/history contract; benchmark before changing                                                     |

Broad joins and SELECT * inside a CTE/subquery are not automatically network
over-fetch: PostgreSQL may prune columns before returning the outer SELECT. The
audit distinguishes final result columns from intermediate SQL. Overview/revenue
already aggregate in PostgreSQL; no full-order aggregation rewrite is justified.

Existing indexes include supplier_read_state's (supplier_id,endpoint) key,
`catalog_balance_supplier_idx`, `balance_source_checked_idx`, public catalog search/
sort indexes, payment status due and Vuavia pending-poll indexes. No production
EXPLAIN evidence is available; no index migration is proposed or applied.

## Phase B boundary

Proceed autonomously only with ranks 1–5 and bounded numeric result-size telemetry.
Keep the existing derived-status/sort fallback, public API DTOs, money/stock policy,
authorization, supplier refresh cadence, queue leases, transaction scope, payment
verification and outbox/retry behavior. No presentation cache, migration, env
variable, pool resizing or live configuration change is needed for these fixes.

Benchmark the baseline queries from their recorded commit with an isolated local
PostgreSQL fixture. Compare the same workload afterward and test empty/deep pages,
malformed snapshots, stale/error state, breadth guard and derived status parity.
Any schedule/SLA change, financial refactor, migration or deployment is outside
automatic changes and must be presented separately for approval.

## Production evidence needed

Provide sanitized per-service log aggregates (counts/errors/rows/estimated bytes,
latency and pool waits), replica/active-tab/request counts, snapshot item/byte sizes,
and timestamped dashboard daily exports for comparable windows. With a verified
read-only TLS connection, inspect pg_stat_statements availability, top query IDs by
calls/rows/time, aggregate pg_stat_activity states, and bounded EXPLAIN without
ANALYZE for read-only hotspots. Export numeric aggregates/query IDs only: never SQL
parameters, customer rows, tokens, connection URLs or delivery content. Never reset
pg_stat_statements to create a baseline; compare counter deltas and reset timestamps.

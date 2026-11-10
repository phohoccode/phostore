# Database query audit (in progress)

| Priority | Source / observation                                                                                                                      | Evidence needed / action                                                                                                                                                           |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P0       | `CustomerRepository.checkoutSnapshot`: full safe catalog ID scan followed by one locked current projection; historical version/supplier lookups were removed | Current benchmark verifies two queries/action; keep the opaque-token scan bounded and preserve both row locks and policy rechecks.                                                             |
| P0       | Customer catalog/title/description and catalog Admin DTO approval gates query `audit_logs` by aggregate/action/JSON fields                | Migration 0029 adds a partial aggregate index on audit_logs. Capture the production read-only plan and build/lock timing before applying it to a large table.                   |
| P0       | FULL CatalogSync already bulk-upserts via jsonb_to_recordset in bounded chunks                                                            | Fresh exact 527-product/111-category replay and 26-test catalog regression pass. The benchmark wraps reused clients only to count calls and does not claim a production latency measurement. |
| P1       | Customer detail resolves HMAC via full projected catalog; category token resolves all IDs                                                 | Measure rows/bytes and alternatives preserving opaque IDs, visibility and >10,000 catalog bound. No long-lived stale financial/catalog cache.                                      |
| P1       | API catalog stats/list map full bounded catalog separately                                                                                | Measure before choosing SQL-derived gates; ensure integer margin semantics remain exact.                                                                                           |
| P1       | API/Next auth lookup and readiness; middleware duplicate queries                                                                          | Audit separate scopes, acquire/query/lock time, no caching sensitive sessions to bypass revocation.                                                                                |
| P1       | Catalog queue deadlines, retry/lease/advisory cleanup                                                                                     | Existing tests cover many cases; inspect remaining-deadline enforcement and ambiguous-commit behavior before claiming recovered jobs.                                              |
| P2       | Deep OFFSET and optional search filters in admin/customer order queries                                                                   | Current data scale unknown; require EXPLAIN at representative distribution before new indexes.                                                                                     |

SQL timings include protocol/server time. Pool acquisition is measured separately in local benchmarks. Production pool max defaults to 8/process; API, Bot, Worker and Next can therefore approach 32 connections, plus operator/other deployment processes. Actual Supabase Session Pooler quotas and saturation must be measured, not guessed. No production EXPLAIN ANALYZE writes or migration execution is authorized.

## Evidence and disposition

### Static call-site inventory â€” 2026-11-10

`node tests/performance/sql-inventory.mjs` scanned 176 non-test TypeScript files
and found 436 syntactic `.query` sites plus 21 `.connect` sites across 38 files.
The report is `evidence/sql-call-sites.json`. Three lexical loop hints occur in
catalog sync, two in queue code and 24 in fulfillment; these are review hints,
not proof of N+1 behavior because some loops are bounded state transitions or
fixture/tooling paths. The inventory includes runtime wrappers and migration/
testing helpers, so it is not a production query count. Dynamic SQL and queries
issued through delegated repositories still require runtime instrumentation.

#### Review of lexical loop hints

The remaining loop hints were reviewed against their callers and transaction
boundaries:

| Group | Disposition |
| --- | --- |
| `CatalogSync.persist` | The two loops split categories and products into the configured batch size. Each iteration issues one set-based `jsonb_to_recordset` statement, so the write path is O(chunks), not O(products). The exact 527-product replay measures 41 calls. |
| `CustomerOrderAccess.issueLinks` | Link issuance is explicitly capped at 10 order codes and each row needs a fresh random token plus revoke/insert semantics in one transaction. This is an infrequent customer-access operation, not a catalog or polling path. |
| Queue recovery (`recoverExpiredJobs`) | Recovery is capped at 100 jobs and performs conditional state transitions while holding each job row's lock. Combining these writes would weaken the per-aggregate guards; the worker queue tests cover lease recovery and idempotency. |
| Payment expiry, inbox drain and notifications | Each pass is bounded (100 events/rows) and locks the selected payment before applying idempotent financial transitions and audit/notice records. These queries must remain ordered and transactional; no safe bulk rewrite is justified without production distribution and lock measurements. |
| Fulfillment purchase/reconciliation | Loops cover entitlement claims and delivery parts whose uniqueness, encryption and delivery state are per-item invariants. They are bounded by the supplier response and are outside the catalog sync hot path; live fulfillment latency remains unmeasured. |
| Migration/test tooling | Calls in migration and isolated-test helpers are setup/teardown work and are not runtime request paths. |

No remaining lexical-loop hint is evidence of an unaddressed catalog N+1. Any
future optimization in payment or fulfillment should be driven by production
lock/latency samples and preserve the existing idempotency and ownership gates.

| Priority | Finding                                                      | Current disposition                                                                                                                                                                                                                                                                                                                                                              |
| -------- | ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P0       | Checkout snapshot four sequential queries                    | Changed to two, IDs-only resolution plus current locked projection. Local p95 42.34 â†’ 3.42 ms; both supplier/store locks and policy rechecks tested on PostgreSQL.                                                                                                                                                                                                               |
| P0       | Missing approval lookup index                                | New forward migration 0029. Before plans scan 10,527 audit rows and filter 10,000; after uses `audit_logs_store_product_approval_idx`. Some EXISTS plans are hashed once, not executed as N table scans; after may use 527 cheap index probes.                                                                                                                                   |
| P0       | Historic per-product sync writes                             | Already bulk before this goal; fresh exact historical replay now measured 1,711 calls / 1,278 ms vs current 41 calls / 182 ms. At 10 ms/query artificial delay: 26,650 ms vs 754 ms. Same 527/111 fixture and migrations; no VPS claim.                                                                                                                                          |
| P1       | Admin stops polling after ~60s                               | Replaced count limit with bounded elapsed tracking and read backoff. Six unit tests cover serial reads, abort, >40 reads, tracking budget, transient and auth errors.                                                                                                                                                                                                            |
| P1       | Bot maintenance serially precedes getUpdates                 | Confirmed with a held-maintenance test: original polling delivered no `/start` within the one-second observation window. Now one maintenance pass runs alongside polling; the regression verifies responsiveness, single-flight behavior and shutdown holding the consumer lock until the pass finishes. |
| P1       | Bot detail/list/category full public projections             | Still bounded at 10,001 rows; no new cache. Detail RTT-injected p95 essentially unchanged, so further optimization needs targeted measurement.                                                                                                                                                                                                                                   |
| P1       | Catalog fixed transaction timeout versus decreasing deadline | Replaced with a remaining-budget check and transaction-local timeout settings before every statement, including finalization/commit. New DB tests verify settings decrease, do not leak, and failed rollback/unlock destroys the session before recovery. FAILED writes are conditional on RUNNING, preserving an ambiguously committed SUCCEEDED run even if status read fails. |
| P1       | API/Next auth + readiness DB overhead                        | No auth bypass/cache change. API auth/session/ownership regression run in isolated mode; BFF/browser waterfalls still need measurement.                                                                                                                                                                                                                                          |
| P2       | Deep OFFSET / optional search / counts                       | No production row distribution; no speculative indexes added.                                                                                                                                                                                                                                                                                                                    |
| P2       | Total pool quota/event-loop/resource pressure                | Local benchmark records pool acquisition and event-loop delay; production saturation/CPU/OOM not observed from this checkout.                                                                                                                                                                                                                                                    |

The partial index stores only aggregate ID, avoiding JSON payload bloat. It adds
write cost to approval audit entries. On a large production table, build the
identical index CONCURRENTLY in an approved window, verify definition and
`indisvalid`, then apply migration 0029. No applied historical migration changed.

The isolated write-cost benchmark (`evidence/approval-index-cost.json`) used
10,527 audit rows and 30 warm 100-row transactional inserts. Local p95 was
2.26 ms without the index and 2.58 ms with it; the 5.66 ms local build and
40,960-byte index are illustrative only. Every measured write was rolled back
and no production connection was used. This does not predict Session Pooler
latency or justify a production migration window.



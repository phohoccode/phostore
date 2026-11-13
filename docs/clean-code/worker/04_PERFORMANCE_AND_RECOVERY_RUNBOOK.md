# Performance and recovery runbook

## Measured changes

Before this batch, every runner tick called `recoverExpiredJobs`, including a disabled runner with no registered handlers. That path opens a PostgreSQL transaction even though no job can be claimed. The new regression test observes zero pool access for that case. This is a cycle/query reduction for disabled capability processes; it does not change recovery cadence for enabled workers.

The Worker telemetry already records `dbQueryCount`, `dbAcquireCount`, supplier HTTP timing, job outcome and duration. Existing isolated traces show purchase and delivery outcomes as `completion_not_applied` when external side effects are ambiguous; this is expected safety behavior, not success.

Expired purchase recovery previously performed `1 + 2N` queue-table updates for N expired purchase jobs. It now performs one lease-release UPDATE plus at most one batch UPDATE for supplier purchases and one for orders. The regression fixture recovers two purchases in one transaction and verifies both reach `RECONCILING`. Heartbeats are serialized per job, so a slow renewal cannot overlap with the next timer tick.

No production p95 or throughput claim is made. A staging measurement should compare idle DB query rate, claim latency, lease expiry age and job completion p95 with the same lease/poll settings and fixture workload.

## Recovery rules

- `PURCHASE` lease expiry or handler uncertainty: inspect supplier evidence and reconcile; never blind retry.
- `DELIVERY` send timeout or missing positive message ID: keep the part uncertain; retry only through the owner recovery path after evidence.
- `CATALOG_SYNC` failure: inspect the run error, then allow the bounded queue retry.
- A worker marked `NOT_READY` or `DEGRADED` must be fixed at the database/runtime boundary before enabling live purchase or delivery.
- Verify migration/schema readiness and keyring compatibility before diagnosing SQLSTATE `42703`/`42883` or decryption failures. Do not add a fallback database path or apply a production migration from the worker.

The local fixtures establish query shape and invariant evidence only. They do not establish production p95, throughput, CPU, or lock-wait targets; collect those from a staging trace with the same lease and poll settings before changing cadence.

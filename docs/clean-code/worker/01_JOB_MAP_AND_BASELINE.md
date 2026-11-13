# Worker job map and baseline

## Scope and HEAD

- Audited commit before this batch: `82da7f9` on `main`; the Worker changes are committed separately after validation.
- Runtime entrypoint: `apps/worker/src/index.ts`.
- Queue runner: `apps/worker/src/runner.ts`; scheduler: `apps/worker/src/catalog-scheduler.ts`.
- Fulfillment composition: `apps/worker/src/fulfillment-runtime.ts`.
- Durable queue primitives: `packages/database/src/queue.ts`.
- Purchase/delivery invariants and adapters remain in `packages/fulfillment`; supplier transport remains in `packages/sumistore`.

## Job sources and ownership

| Job | Source | Claim/processor | Durable outcome |
| --- | --- | --- | --- |
| `PURCHASE` | payment flow enqueues a deduplicated job | `FulfillmentEngine.claimPurchase` → `processPurchase` | `PURCHASED`, `RECONCILING` or safe failure; ambiguous supplier POST is never blindly retried |
| `DELIVERY` | confirmed purchase creates delivery work | `claimDelivery` → `processDelivery` | per-part positive ACK state; `DELIVERED` only after all parts are confirmed |
| `RECONCILIATION` | recovery/manual workflow | queue claim and fulfillment reconciliation | explicit review/reconciliation state |
| `CATALOG_SYNC` | catalog scheduler and admin trigger | `catalogJobHandler` → `CatalogSync.executeQueued` | run status is authoritative; failed run fails the queue job |

`worker_jobs` is the queue source of truth. `dedupe_key`, `FOR UPDATE SKIP LOCKED`, `lease_token`, `locked_by`, `lease_expires_at` and CAS updates fence competing workers. Purchase jobs recover to `RECONCILING`; ordinary catalog jobs can be retried with bounded backoff.

## Lifecycle

1. `index.ts` validates the single runtime database target and live capability configuration without external calls.
2. `createWorkerRunner` runs `beforeTick`, recovers expired leases, claims one job, starts a heartbeat timer, and executes the registered handler with an `AbortSignal`.
3. Completion/failure is applied only with the current lease token. Supplier ambiguity and delivery uncertainty stay visible for recovery.
4. SIGINT/SIGTERM abort claiming, stop the catalog scheduler, await runner work and close observability/runtime pools.

## Baseline evidence

The Worker suite contains 52 tests covering competing claims, stale leases, crash-after-provider-commit, Telegram `SEND_UNKNOWN`, multipart delivery, key rotation, recovery notifications and shutdown/heartbeat behavior. The Database suite contains 20 tests, including batched expired-lease recovery. Tests run against isolated local PostgreSQL and intercepted transports.

The Fulfillment package discovers 47 tests; 35 live-fixture tests fail closed with `ISOLATED_TEST_REQUIRED` when the isolated harness is not enabled. They are not counted as passing production evidence in a plain package invocation.

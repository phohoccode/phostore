# Worker refactor and safety fixes

## Implemented in this batch

`createWorkerRunner.tick()` now checks the shutdown signal before running readiness or recovery hooks. A stopped worker therefore performs no new database work and cannot begin another claim cycle. It also checks whether any job handler is registered before calling `recoverExpiredJobs`, so a disabled capability process no longer opens a recovery transaction on every poll.

`recoverExpiredJobs()` now collects distinct expired purchase order IDs and updates `supplier_purchases` and `orders` in one statement per table inside the existing transaction. The old path issued two UPDATE statements per expired purchase (N+1 recovery work); the new path is bounded to the queue release plus two batch updates while preserving purchase reconciliation and lease fencing.

The runner heartbeat timer now allows only one renewal query in flight. Slow database responses cannot cause overlapping heartbeat requests or unbounded renewal pressure.

Added a regression test in `apps/worker/src/runner.test.ts` with a pool that throws if touched. The test proves a disabled runner returns no work and performs zero database recovery calls.

## Invariants preserved

- Claim, completion and lease fencing semantics are unchanged. Recovery still transitions purchases to `RECONCILING` transactionally.
- No queue state, payment state, purchase state, delivery state or public contract changed.
- Ambiguous supplier POST remains `RECONCILING`; Telegram lost ACK remains `SEND_UNKNOWN`/uncertain and is not resent automatically.
- No supplier POST, Telegram send, payOS operation or production database write is introduced by the test.

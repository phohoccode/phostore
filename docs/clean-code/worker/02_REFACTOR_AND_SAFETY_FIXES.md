# Worker refactor and safety fixes

## Implemented in this batch

`createWorkerRunner.tick()` now checks whether any job handler is registered before calling `recoverExpiredJobs`. A worker started with no handlers is a disabled capability process; it still runs its existing `beforeTick` lifecycle hook, but it no longer opens a recovery transaction on every poll. Enabled workers keep the original recovery-before-claim order and lease behavior.

Added a regression test in `apps/worker/src/runner.test.ts` with a pool that throws if touched. The test proves a disabled runner returns no work and performs zero database recovery calls.

## Invariants preserved

- Claim, heartbeat, completion and recovery SQL are unchanged.
- No queue state, payment state, purchase state, delivery state or public contract changed.
- Ambiguous supplier POST remains `RECONCILING`; Telegram lost ACK remains `SEND_UNKNOWN`/uncertain and is not resent automatically.
- No supplier POST, Telegram send, payOS operation or production database write is introduced by the test.

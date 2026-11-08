# P09 concurrency root cause and fix

## Reproduction

The historical symptom was supplier POST=1 and Telegram sends=0. A new opt-in stress loop (`P17D_STRESS_RUNS`, bounded 1–100) records only redacted state: order states, job state/attempts/error, dispatch marker, encrypted-evidence presence, delivery part state/attempts/ACK. Before the fix, run 12 produced:

```text
PURCHASED / NOT_READY; DELIVERY job SUCCEEDED; parts PRODUCT_INFO_MESSAGE=PENDING, CREDENTIAL_ZIP_DOCUMENT=PENDING; posts=12, sends=22, documents=11
```

The job had been claimed by the runner, but `FulfillmentEngine.claimDelivery(job)` selected the already leased job with `FOR UPDATE SKIP LOCKED`, returned no row under transient contention, and the runner treated the no-op handler as successful with `completeJob()`. The same race existed for purchase.

## Fix

`packages/fulfillment/src/index.ts` now emits `SKIP LOCKED` only for standalone scans. When an explicit runner lease is passed, the query waits for the row and rechecks the exact lease. This preserves commit-before-HTTP, dispatch CAS, fencing and no-blind-resend rules.

## Evidence after fix

- 100 ten-worker runs: 100 supplier POSTs, 200 intercepted Telegram sends, 100 ZIP documents, all orders `PURCHASED/DELIVERED`, all parts `SENT` with message IDs, no lock probe errors or handler errors.
- Deterministic row-lock barrier: purchase and both delivery parts waited; none returned while the row was locked; one POST and two sends.
- Crash/unknown matrix: timeout, lease and commit faults each kept one POST and two sends and ended `DELIVERY_UNCERTAIN`; partial supplier payload kept one POST, zero sends and `RECONCILING`.

Evidence logs: `evidence/p09-stress-100.txt`, `evidence/p09-crash-matrix.txt`. The test suite remains safe: all provider I/O is intercepted and no live Telegram or supplier call occurred.

The temporary fixture pagination change is test-only (`packages/fulfillment/src/testing.ts`); it prevents a 100-run stress loop from failing because a newly-created product falls beyond page one as the isolated catalog grows.

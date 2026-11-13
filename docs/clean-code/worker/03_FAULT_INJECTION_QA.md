# Fault injection and QA

## Checks run for this batch

| Check | Result |
| --- | --- |
| `pnpm --filter @sumistore/worker typecheck` | Pass |
| `pnpm --filter @sumistore/worker lint` | Pass |
| `pnpm --filter @sumistore/database typecheck` | Pass |
| `pnpm --filter @sumistore/database lint` | Pass |
| Worker suite in isolated local mode | 52 passed, 0 failed |
| Database suite in isolated local mode | 20 passed, 0 failed |
| Fulfillment package plain invocation | 12 passed, 35 fail-closed (`ISOLATED_TEST_REQUIRED`) |

## Existing reliability coverage

The Worker and fulfillment suites exercise:

- competing workers and lease-token fencing;
- expired lease recovery and crash after supplier commit before DB commit;
- supplier timeout/invalid or partial payloads without a second purchase;
- escrow before packaging, canonical JSON/account formats and retained encryption keys;
- Telegram timeout, invalid ACK, 429/403, multipart last-part failure and `SEND_UNKNOWN`;
- restart/key rotation and recovery notification deduplication;
- shutdown during long jobs with heartbeat and runtime health reporting.

All external transports in these tests are interceptors or explicit fakes. No live supplier POST, Telegram send or payOS mutation is permitted.

New regression coverage proves a pre-stopped runner does not invoke `beforeTick`, and two expired purchase leases update both related state tables successfully through the batched recovery path.

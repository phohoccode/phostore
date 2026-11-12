# Fault injection and QA

## Checks run for this batch

| Check | Result |
| --- | --- |
| `pnpm --filter @sumistore/worker typecheck` | Pass |
| `pnpm --filter @sumistore/worker lint` | Pass |
| Runner focused tests | 3 passed |
| Full Worker suite in isolated local mode | 50 passed, 0 failed |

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

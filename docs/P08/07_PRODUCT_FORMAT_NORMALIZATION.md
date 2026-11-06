# Product-format normalization follow-up — 2026-11-07

The owner reported that order `SS8371C79EC9C53143` remained paid/pending even though the supplier had completed its API purchase. Read-only DB inspection confirmed PAID/RECONCILING/NOT_READY, HTTP 200 ORDER_COMPLETED, one supplier attempt and zero delivery attempts. The encrypted response contains `items[].email/password/two_factor/raw`; there is no `key`. Mandatory `key` validation was the remaining defect after the previous JSON fix.

The supplier legitimately returns different product representations. Purchase identity, SKU, quantity, VND amount and owner bindings remain strict. Product contents are normalized independently:

| Representation | Handling |
|---|---|
| `raw` only | Preserve exact nonempty product text |
| `key` only | Preserve exact key text |
| Email/password, optional 2FA | Validate complete fields and form the documented pipe-separated account |
| Redundant raw/key/account fields | Require nonempty representations to agree; reject contradictions and partial structured accounts |
| Empty/null optional metadata | Treat as absent, never require key/account fields for every product |
| JSON object/array text | Preserve exact bytes in a protected `.json` document |
| Long or multiline product text | Preserve exact bytes and line endings in a protected `.txt` document |
| Short single-line product text | Send in protected private messages with no parse mode |

Recognized `data.items` and legacy `order.accounts/account_items` envelopes use the same item normalizer under HTTP 200/201. Missing/empty product contents, wrong purchase bindings, conflicts, duplicate units, unsafe contents and unsupported URL/binary contracts still stop for review. Unknown supplier metadata is not copied to delivery. This does not assume every possible supplier schema is supported.

The delivery planner keeps each unit intact and uses one item per part when an order contains documents. JSON/TXT files are built in memory; there is no disk copy or remote fetch. Existing encryption, ownership, outbox, positive private-chat acknowledgement, blocked/rate-limit/unknown handling and no-repurchase guarantees remain active.

Verification completed: supplier 24/24, worker 27/27, fulfillment 16/16, workspace typecheck/lint, changed-file formatting and supplier/fulfillment/worker builds. New fixtures prove normal signed-payment-to-delivery without manual recovery for account quantities 1/2/3/5/10 and a mixed five-item order (key, account, JSON, multiline TXT, raw text). Both JSON and account evidence recovery are tested separately. A read-only process check confirms the active worker child started after the rebuilt parser and delivery modules; the worker heartbeat is current.

Two pre-existing RECONCILING orders had valid previews, with network disabled in the diagnostic process. The owner subsequently explicitly approved “Đồng ý giao cả hai đơn”. Recovery used actor `owner:approved-two-order-delivery:2026-11-07`, with network disabled in the recovery process; the active worker sent each account to its original recipient:

| Order | Quantity | Parts | Attachments | New supplier POSTs | Confirmed message |
|---|---|---|---|---|---|
| `SS8371C79EC9C53143` | 1 | 1 | 0 | 0 | 132 |
| `SS8654586C1CBFBB8B` | 1 | 1 | 0 | 0 | 133 |

Both orders are now PAID/PURCHASED/DELIVERED with one SENT delivery part/attempt each; purchase and delivery jobs SUCCEEDED and reconciliation cases RESOLVED. Each retains exactly one original supplier attempt. Read-only in-memory validation confirms that each encrypted fulfillment exactly matches the normalized original supplier evidence, all original recipient snapshots match, and the approved actor has one audit record per order. No raw credential was printed or copied to a diagnostic file. No supplier purchase was retried and no payment was changed. These confirmed deliveries must not be replayed.

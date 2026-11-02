# P04 payment state machine

The payment intent states are:

| State | Meaning | Allowed next states |
|---|---|---|
| `CREATE_PENDING` | Reserved compatibility state | `CREATE_UNKNOWN`, `PENDING`, `PAID`, `EXPIRED`, `CANCELED`, `PAYMENT_REVIEW`, `FAILED` |
| `CREATE_UNKNOWN` | Create request may have reached provider; do not POST again | `PENDING`, `PAID`, `EXPIRED`, `CANCELED`, `PAYMENT_REVIEW`, `FAILED` |
| `PENDING` | Verified link exists and is awaiting payment | `PAID`, `EXPIRED`, `CANCELED`, `PAYMENT_REVIEW` |
| `PAID` | One matching verified payment captured | terminal for normal flow |
| `EXPIRED` | Local/provider expiry with no capture | `PAYMENT_REVIEW` for a later event |
| `CANCELED` | Provider cancellation with no capture | `PAYMENT_REVIEW` for a later payment |
| `PAYMENT_REVIEW` | Manual review required | terminal until an operator decision outside P04 |
| `FAILED` | Reserved definitive failure state | `PAYMENT_REVIEW` |

The database trigger rejects illegal transitions and identity changes. `orders.payment_state` is updated to `PAID` only with the same transaction that updates the intent, payment record, audit event, notification outbox and one deduplicated P05-blocked job. A second matching event is an audit-only additional payment and never demotes `PAID`. Expiry, cancellation and late or mismatched payments cannot overwrite a captured order.

The inbox deduplicates by unique event key; its processing metadata is mutable. The separate audit log rejects updates/deletes. A provider event is inserted before draining; if the transaction fails, the unprocessed inbox row remains for replay. The webhook endpoint acknowledges only after the event is durably processed. A bounded backlog returns `503` so the provider can retry.

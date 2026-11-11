# payOS logging event reference

All events are JSON lines. The existing service logger/stream is used; there is no second environment or secret logger. `requestId` is the performance trace correlation ID when the call runs inside API/Bot trace context. Provider and customer identifiers are never logged raw.

## Event names

| Event                                                 | Meaning                                                         | Typical level                                                       |
| ----------------------------------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------- |
| `payos.create.started`                                | A durable intent is about to issue the single create call       | info                                                                |
| `payos.create.response_received`                      | A link passed the adapter and state was persisted               | info                                                                |
| `payos.create.failed`                                 | A known failure with no safe retry decision                     | warn for provider rejection, error otherwise                        |
| `payos.create.outcome_unknown`                        | Create may have reached payOS but final response is unavailable | error                                                               |
| `payos.lookup.completed`                              | A read-only lookup returned a validated remote state            | info                                                                |
| `payos.lookup.failed`                                 | Lookup failed or returned a provider business result            | warn for a definitive rejection, error for transport/shape failures |
| `payos.reconcile.started` / `.resolved` / `.deferred` | Reconciliation lifecycle                                        | info / error when deferred                                          |
| `bot.checkout.started` / `.completed` / `.failed`     | Telegram checkout boundary                                      | info / warn                                                         |

## Safe fields

Events may contain `event`, `service`, `provider`, `operation`, `environment`, `requestId`, `durationMs`, `sdkVersion`, `httpMethod`, `endpointTemplate`, `phase`, `orderCodeMasked`, `failureCategory`, `providerCode`, `providerDescSafe`, `httpStatus`, `networkCauseCode`, `outcome`, `reconciliationNeeded`, `isOutcomeAmbiguous`, and bounded performance aggregates. Missing values are omitted or `null`; they are never invented.

`providerDescSafe` is control-character stripped, length limited, and redacts URLs, bearer tokens, emails, and long numeric strings. `providerCode` is a bounded allowlisted code. Internal `PaymentError.code` and provider `providerCode` remain separate fields.

## Synthetic examples

Business rejection (synthetic):

```json
{
  "event": "payos.create.failed",
  "service": "payments",
  "provider": "payos",
  "operation": "create_payment_link",
  "environment": "live",
  "requestId": "trace-abc123",
  "orderCodeMasked": "***0001",
  "phase": "request",
  "providerCode": "101",
  "providerDescSafe": "Mã thanh toán không tồn tại [redacted-url]",
  "httpStatus": 200,
  "failureCategory": "PROVIDER_BUSINESS_REJECTED",
  "networkCauseCode": null,
  "outcome": "rejected",
  "reconciliationNeeded": false,
  "isOutcomeAmbiguous": false
}
```

Timeout/unknown (synthetic):

```json
{
  "event": "payos.create.outcome_unknown",
  "service": "payments",
  "provider": "payos",
  "operation": "create_payment_link",
  "environment": "live",
  "requestId": "trace-abc123",
  "orderCodeMasked": "***0001",
  "phase": "request",
  "providerCode": null,
  "providerDescSafe": null,
  "httpStatus": null,
  "failureCategory": "PROVIDER_TIMEOUT",
  "networkCauseCode": "ETIMEDOUT",
  "outcome": "unknown",
  "reconciliationNeeded": true,
  "isOutcomeAmbiguous": true
}
```

These are examples only. Never paste a production raw response, full payment URL, account number, header, body, or secret into a log or ticket.

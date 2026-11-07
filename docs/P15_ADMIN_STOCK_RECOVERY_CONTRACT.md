# Admin stock and recovery contract (Gemini handoff)

Existing routes remain the source of truth:

- `GET /admin/catalog/products` returns `stockStatus` (`IN_STOCK`, `OUT_OF_STOCK`, `UNKNOWN`), `availableStock`, `lastSyncedAt`, `effectiveSellable` and warning codes. `GET /admin/catalog/health` returns sync health.
- `GET /admin/fulfillment?status=RECONCILING` and `GET /admin/fulfillment/reconciliation` return paid cases, safe reason codes, freshness through the detail timeline, and redacted supplier references.
- `GET /admin/fulfillment/:id` returns payment/purchase/delivery states, event timeline and `secretsRedacted:true`.
- Owner-only `POST /admin/fulfillment/:id/manual-review` accepts `{}` and records actor/audit. Owner-only `POST /admin/fulfillment/:id/retry-delivery` accepts `{}` only and is safe only for a purchased fulfillment.

Responses use `{data,requestId}` or `{error:{code},requestId}`. Admin authentication and CSRF remain mandatory. Loading is pending request state; errors preserve the API code; empty lists are valid zero-count results. Concurrent actions are fenced by row/job locks and leases; a second action returns a conflict. No endpoint exposes keys, signatures, credentials, partner tokens, raw evidence or buyer PII.

Example: `{ "data": { "orderId":"…", "paymentStatus":"PAID", "purchaseStatus":"RECONCILING", "safeReasonCode":"TRANSPORT_UNKNOWN", "needsAttention":true, "secretsRedacted":true }, "requestId":"…" }` (illustrative only).

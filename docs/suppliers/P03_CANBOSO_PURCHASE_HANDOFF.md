# P03 handoff — CanBoSo purchase

P02 is NO-GO for live purchase. The read-only adapter and mock-only contract are ready; no runtime path can POST to /api/v2/telegram-buyer/purchase.

Before P03 can enable purchase, operators must provide a newly rotated server-side buyer key and approve a separate rollout. P03 must still verify:

- live idempotency retention and conflict behavior for the same key/payload;
- durable supplier_id, idempotency_key and request_fingerprint binding under concurrent workers;
- exact 400/409/429/503 semantics and Retry-After;
- completed versus paid/manual fulfillment and a safe reconciliation lookup;
- provider-specific customer inputs and a separate encrypted fulfillment parser;
- a kill switch and alerting for unknown outcomes.

P02 migration reserves immutable idempotency identity fields, but does not activate or call them. P03 must add a dedicated purchase provider and explicit runtime gate; it must not reuse the read-only adapter or infer delivery from HTTP 200.

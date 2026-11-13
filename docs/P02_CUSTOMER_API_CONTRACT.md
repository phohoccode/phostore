# P02 Customer API contract

Status: implemented in Fastify API V1. Private responses use `Cache-Control: no-store`.

All routes below require the verified Supabase bearer session accepted by `createCustomerVerifier`. The server resolves the bearer subject to `customer_identities` and then to the canonical `customers.id`; no client supplied customer or Telegram ID is accepted. The current Customer BFF may call these routes server-side. Provider tokens never go to the browser.

## Routes

| Method | Route | Result |
|---|---|---|
| GET | `/customer/me` | Profile, `customerId` (opaque business identifier), email, creation time and linked-provider booleans. `subject` is the verified Supabase subject. |
| GET | `/customer/overview` | Counts for all owned orders and the amount of paid orders in VND. |
| GET | `/customer/orders` | Owned order list, stable newest-first ordering, bounded page/limit and filters. |
| GET | `/customer/orders/:id` | Detail for an owned order. `:id` accepts public code; a UUID is accepted only as an ownership-scoped lookup. |
| GET | `/customer/orders/:id/delivery` | Delivery state and safe ZIP eligibility metadata. It never returns ciphertext, credentials, supplier data or Telegram message data. |
| GET | `/customer/connections` | Provider connection state. Linking is not advertised as available until a two-sided verified flow is enabled. |

`/customer/orders` parameters:

- `page` defaults to `1`, maximum `100000`.
- `limit` defaults to `20`, maximum `100`.
- `channel` is `TELEGRAM_QR` or `WEBSITE`.
- `status` accepts a canonical display state (`PENDING_PAYMENT`, `CANCELING`, `CANCELED`, `PAID`, `PROCESSING`, `DELIVERED`, `EXPIRED`, `ATTENTION`) or a raw persisted payment/purchase/fulfillment state.
- `from` and `to` are ISO dates; `to` is exclusive.

Response envelope is `{ data, requestId }`. List data is `{ items, page, limit, total, hasNext }`. Order items contain public code, product snapshot title, quantity, VND amount, channel, created time, canonical display state/label and the three persisted state fields. Raw order UUIDs, owner snapshots and supplier fields are excluded.

Missing ownership returns `404 CUSTOMER_ORDER_NOT_FOUND` without revealing whether another customer owns the reference. Missing/invalid authentication returns `401`; unavailable auth or database returns `503`; invalid query parameters return `400` with a stable `error.code`.

Delivery access is only `AVAILABLE` when payment is PAID, purchase is PURCHASED, fulfillment is DELIVERED, refund state is NONE, the format is `ZIP_V1`, and every required credential ZIP part is durably acknowledged as sent. Otherwise it is `UNAVAILABLE` with a generic reason. Actual ZIP bytes remain behind the existing `POST /api/customer/orders/:publicCode/download` Customer BFF action, which now accepts either the canonical authenticated Customer session or the legacy one-time Telegram link session; both paths require same-origin CSRF and re-check ownership/escrow at download time.

Example shapes in this document describe the contract only; they are not runtime fixtures or seed data.

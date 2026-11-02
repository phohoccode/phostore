# P05 purchase and fulfillment flow

P05 turns a cryptographically verified **synthetic TEST PAID** order into a durable, encrypted, intercepted delivery. It does not enable commercial Telegram QR sales, supplier POSTs, bank activity or real Telegram sends. The P04 QR design and `PLATFORM_COMPLIANCE_BLOCKED` policy remain unchanged.

## Sequence

1. P04 verifies a payOS SDK signature and durably inserts the minimal inbox receipt with `signature_verified=true`. A separate drain transaction locks the receipt/intent/order/payment, applies matching `PAID` states, audit and one `PURCHASE` job, and marks the inbox processed atomically. An interrupted drain leaves the receipt for replay.
2. The isolated test harness explicitly inserts `synthetic_purchase_authorizations(fixture_tag=P05_SYNTHETIC_V1)`. This is a database fixture authorization, not an environment switch or admin button.
3. A P05 claim transaction locks the job and order, checks the signed receipt, immutable product/supplier/price/quantity/owner snapshots, current catalog guards, refund state and absence of previous purchase. It inserts one stable `partner_ref`, one purchase attempt, a lease/fence token and `PURCHASING` state. It then commits before external I/O.
4. The Partner provider is called once outside SQL. A confirmed 201 response must match product, partner reference, quantity, unit cost and total and contain exactly the expected account item count. The allowlist rejects supplier URL/ID/cost/balance/source metadata and unsafe credential/control/bidi content.
5. Confirmed items are encrypted with AES-256-GCM, fresh 12-byte nonce, key version and AAD binding `orderId:telegramOwner`. The purchase, order and attempt become `PURCHASED`; one `DELIVERY` job is inserted. No plaintext is logged or returned.
6. Delivery claims a separate job, decrypts only inside the backend, formats literal plain text without Telegram parse mode, and sends only to the immutable private owner. Success becomes `DELIVERED`. 403/missing-user is `DELIVERY_FAILED`; rate limiting retries only before a send and within a bounded attempt count; a timeout/crash after a possible send becomes `DELIVERY_UNCERTAIN` and requires review.

## Supplier outcomes

`CONFIRMED` is the only outcome that stores an entitlement. Definitive 401/403, insufficient balance or out-of-stock become `PURCHASE_FAILED`. Timeout, socket hangup after a simulated commit, 5xx, malformed/partial/mismatched response and process crash become `RECONCILING`; the stable reference is retained and POST is never retried automatically. Partner history lookup is `NOT_SUPPORTED` until its exact semantics are verified.

The existing PostgreSQL queue uses short claim/lease transactions and `FOR UPDATE SKIP LOCKED`. P05 recovery handles only jobs tagged `P05_TEST`; the generic foundation recovery deliberately leaves them for P05 fencing. A stale lease changes purchase to reconciliation or delivery to uncertainty, so a late worker cannot complete it.

## Local deterministic demo

```powershell
pnpm -r --filter '!@sumistore/admin' build
docker compose up -d postgres
$env:LOCAL_DATABASE_URL='postgresql://sumistore:sumistore_dev_only@127.0.0.1:54329/sumistore'
pnpm db:migrate
pnpm demo:p05 -- --synthetic
```

The command uses an isolated schema, SDK-signed P04 fixture, fake Partner provider, ephemeral AES key and intercepted Telegram transport. It prints only counts, encrypted byte sizes and redacted DTOs. It does not read `.env`, load a supplier key, use the persistent DB, contact a supplier, contact Telegram or consume source stock.

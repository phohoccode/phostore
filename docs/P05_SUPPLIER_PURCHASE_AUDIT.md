# P05 supplier purchase audit

Audit before implementation, 2026-11-02. Decision: **NO_GO for real purchase**. P05 may process only deliberately authorized synthetic paid fixtures in isolated loopback test schemas. No supplier POST, historical account import or real Telegram send is authorized.

## P04 boundary inspected

`PaymentEngine.webhook()` verifies with `QrPayosPort.verify()` before ingestion. The final P05 implementation calls private `ingestTrusted(fact,'WEBHOOK',true)`; public `ingest()` always uses `signature_verified=false`. Ingestion commits a minimal `payment_event_inbox` projection before `drain()`. `drain()` locks the inbox with SKIP LOCKED, then intent/order/payment rows and an advisory transaction-reference lock. A matching payment sets payment/intent/order PAID, inserts one `worker_jobs(kind=PURCHASE, aggregate_id=order.id, dedupe_key=purchase:<id>)`, notification and audit, and marks the inbox processed in the same SQL transaction. Unique provider transaction/link/order code indexes and job kind/order indexes prevent duplicate capture/jobs. No HTTP call is inside that transaction.

The producer payload remains P05_BLOCKED/livePurchaseEnabled=false. `PaymentView` has only opaque token, public code, title/quantity/amount/expiry/status/mode/policy. It is not authorization for fulfillment. Existing `supplier_purchases`, `purchase_attempts`, `fulfillments`, `delivery_attempts` and `worker_jobs` are sufficient domain foundations; extend them rather than create duplicate intent/item models. Legacy order state guards require PAID before QUEUED/PURCHASING and PURCHASED before DELIVERING. P04 snapshots are immutable.

P04 TEST mode alone is insufficient for P05. P05 will require an isolated schema, a deliberately tagged test authorization, a signature-verified P04 event receipt, matching payment/order identity and amounts, no review/refund, current product/cost/stock guards and no prior sent/confirmed purchase. The P04 signed webhook path will add explicit TEST signature provenance; direct synthetic fact ingestion will not count as signature proof.

## Official Partner documentation

Public GET of https://sumistore.me/api/tele-guide returned HTTP 200 on 2026-11-02. Partner section documents POST `/api/partner/v1/orders` with `X-Partner-API-Key`, JSON `product_id`, `quantity`, `partner_ref`; GET of the same path is described only as partner order history. Tele HMAC/async/idempotency sections describe different `/api/tele-*` endpoints and must not be imported into Partner assumptions.

Rechecked by public GET on 2026-11-03: HTTP 200, same Partner endpoint/header/request and 201 `ORDER_COMPLETED` example with accounts/account_items and remaining_balance. This is documentation evidence, not an observed purchase. The HTML page obfuscates example email addresses; no real credential or authenticated history was fetched.

| Item | Classification | Evidence / implication |
|---|---|---|
| POST 201 completion | DOCUMENTED, not observed purchase | Envelope success=true/code=ORDER_COMPLETED; order.status=completed |
| order_code, partner_ref, product.product_id, quantity | DOCUMENTED | Validate against request; private provider identity |
| unit_price, total_amount | DOCUMENTED | Integer VND estimate and multiplication must match; changed totals require review |
| accounts + account_items | DOCUMENTED | Example has duplicate raw representations; deliver once and reject conflicting lists |
| account_items email/password/two_factor/raw | DOCUMENTED | Optional representation must be validated; final customer allowlist still required |
| remaining_balance | DOCUMENTED | Private wallet field; discard, never deliver or persist in diagnostics |
| server idempotency for partner_ref | UNVERIFIED | No duplicate/timeout contract; never blindly retry a sent POST |
| exact lookup by partner_ref | UNVERIFIED | No supported query parameter proven; adapter returns NOT_SUPPORTED |
| history pagination, completeness, retention | UNVERIFIED | Do not invent filters/page semantics or treat absence as non-purchase |
| asynchronous Partner 202 | UNVERIFIED | Tele async documentation is not Partner evidence; unexpected 202 is AMBIGUOUS |
| failure bodies/no-debit guarantees | UNVERIFIED | Synthetic deterministic failures are test evidence only; live adapter remains blocked |
| resale/license rights, white-label guarantee | UNVERIFIED | Require vendor/legal/commercial verification before live sales |

P02 observed live catalog/balance GET shapes, not purchase responses. P05 does not call authenticated order history: it may contain real credentials, and completeness is unknown. Source text sanitation is not a security guarantee. The final delivery formatter rejects source markers, URLs, HTML/control/bidi data without rewriting credential bytes.

## Risk and integration decision

Persist a stable partner_ref before the external boundary. Once a request might have been sent, timeout, socket hangup, 5xx, unexpected schema, missing/partial credentials or mismatching identity becomes RECONCILING. Lease loss and a crash after send also require manual verification. No env flag alone, admin action or mock fallback may activate live purchase. Vendor guarantees, platform policy, settlement reconciliation and separate real-transaction authorization remain release gates.

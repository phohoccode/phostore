# P15 source audit (before implementation)

Date: 2026-11-07. Baseline: clean `main`. No authenticated supplier requests, payment creation, refunds or customer messages were used for this audit.

## Call graph and findings

| Boundary | Source | Baseline behavior / gap |
| --- | --- | --- |
| CATALOG_SYNC | apps/worker/src/catalog-scheduler.ts; packages/catalog/src/sync.ts (`persist`) | Bounded catalog/detail GET; transaction persists stock/status/cost/synced_at. Owner sellable is preserved. Sync freshness can be much longer than a checkout. |
| Supplier read | packages/sumistore/src/index.ts:213 (`product`); schema.ts (`LiveCatalogSource.product`) | GET /api/partner/v1/products/{id}; validates identity, integer stock and VND. Shared timeout/throttle/circuit breaker. |
| Publish/read | packages/catalog/src/repository.ts:85 (`dto`); packages/customer/src/index.ts:142 (`can`) | Owner sellable, supplier activity, numeric stock, price/margin/review/freshness are distinct gates. Null stock is unknown. |
| Draft | packages/customer/src/shopping.ts; apps/bot/src/bot.ts:380 | Owner/chat/token/revision/quantity snapshots; confirmation invokes checkout. |
| Checkout | packages/customer/src/index.ts:262; packages/payments/src/index.ts:195 | Locks and revalidates persisted catalog and draft, then creates payOS link outside SQL transaction. No fresh supplier detail check. Both WEBSITE and TELEGRAM_QR share engine. |
| Paid | packages/payments/src/index.ts:507 (`webhook`), `drain` | Signature first, durable inbox, PAID and unique PURCHASE job in transaction. Late and duplicate receipts handled. |
| Purchase | packages/fulfillment/src/index.ts:166 (`canStartPurchase`), :420 (`processPurchase`) | P08 cutover, verified receipt, immutable owner/price/SKU, lease fencing, durable dispatch marker before single POST. Live does not revalidate catalog after payment. |
| Supplier POST | packages/sumistore/src/purchase.ts (`normalizePurchase`, `LivePartnerPurchaseProvider`) | POST /api/partner/v1/orders. Validates exact identity/count/cost/items. Non-success responses ambiguous in live. |
| Recovery | packages/fulfillment/src/index.ts:154 (`review`), `recover`, `reconcileStoredEvidence` | Case exists; encrypted live evidence; no blind purchase retry. No durable customer recovery notification. |
| Delivery | packages/fulfillment/src/index.ts:616; delivery.ts; zip-delivery.ts | Owner-bound encryption and actual delivery acknowledgements; ZIP and send-unknown fencing retained. |
| Admin | apps/api/src/catalog-routes.ts; fulfillment-routes.ts; admin-auth.ts | Existing stock DTO, sync endpoint, cases, counts, owner manual-review/retry-delivery; no purchase retry. Authentication/CSRF enforced by enclosing admin plugin. |

## Supplier evidence and unknowns

Repository evidence: docs/P02_API_SCHEMA_AUDIT.md records successful detail GET and observed stock integer/is_available/price on 2026-11-02. docs/P05_SUPPLIER_PURCHASE_AUDIT.md records public Partner documentation rechecked 2026-11-03. This audit uses that evidence, not a new live probe.

Proven read contract: product_id, currency=VND, price integer, stock integer and is_available boolean. Missing/null stock is UNKNOWN; boolean/string stock is invalid. `is_available` does not imply stock. Detail GET is a recent observation, never a reservation. max_purchase_quantity and wholesale_pricing appear in observed shape but semantics remain unverified; local quantity 1..100 is not a supplier guarantee.

POST request product_id/quantity/partner_ref and completed order examples are documented. No verified no-debit guarantee for OOS, insufficient quantity or balance failure. No proven partner_ref idempotency, exact lookup, reservation or safe refund primitive. Never infer those from Tele API documentation. Live error responses must remain RECONCILING, even when their business code indicates an inventory/balance problem. Synthetic definitive failures are only test-provider guarantees.

## Design constraints from audit

- Add detail preflight outside checkout transaction, then compare identity/cost/freshness inside transaction; preserve owner controls and existing payment/idempotency guards.
- Persist safe observations separately from owner intent; short TTL cannot guarantee availability after a QR is issued.
- Do not proactively cancel pending QR links: cancellation cannot reserve inventory, and late PAID must still be accepted by the existing inbox.
- Add durable recovery notice for PAID cases and expose it via existing admin detail; never claim delivery or automatic refund.
- Keep P08 cutover/backlog, TLS, signature checks, encryption, channel policy, maintenance and P09 ZIP unchanged.

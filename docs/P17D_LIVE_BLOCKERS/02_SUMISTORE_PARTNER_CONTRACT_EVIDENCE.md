# SumiStore Partner contract evidence

Primary source: [SumiStore Partner API v1 guide](https://sumistore.me/api/tele-guide), retrieved 2026-11-08.

Verified from the Partner section (lines 16–68 in the retrieved page):

- Authentication is `X-Partner-API-Key` or Bearer.
- Read-only endpoints are `GET /api/partner/v1/products`, `/products/{id}`, `/categories`, and `/balance`.
- `POST /api/partner/v1/orders` accepts `product_id`, `quantity`, and `partner_ref`; documented success is HTTP 201 with `success:true`, `code:ORDER_COMPLETED`, completed order, quantity, unit/total amount, accounts/items and remaining balance.
- `GET /api/partner/v1/orders` is described only as partner order history.

The same page has a separate Tele API section. Its HMAC, async `status_url`, `X-Idempotency-Key`, and `/api/tele-purchases/{job_id}` semantics are **not Partner evidence** and were not imported.

Unverified and therefore deliberately unsupported:

- exact authenticated Partner order-status path/query and state model;
- history retention, completeness, correlation guarantees, or `partner_ref` idempotency;
- no-debit guarantees for 4xx/429/5xx and cancellation/reversal/refund behavior;
- reservation semantics of product `is_available`/stock.

Current code is safe for this evidence level: `SumistoreClient.purchaseOnce()` performs one bounded POST, `normalizePurchase()` requires identity/quantity/cost match, and `LivePartnerPurchaseProvider.findHistoricalPurchase()` returns `NOT_SUPPORTED`. No authenticated supplier GET was made because it would require handling private credentials and does not resolve the missing documented semantics.

Operational consequence: an ambiguous purchase remains `RECONCILING`; operators must request a redacted supplier history record tied to SKU, quantity, partner reference and supplier order code, record it in the reconciliation case, and never trigger a blind second POST. `SUPPLIER_LOOKUP_UNSUPPORTED` must remain visible to Admin/Bot.

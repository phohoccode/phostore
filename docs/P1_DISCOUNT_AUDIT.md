# P1 discount audit

## Verified integration map

- Fastify V1: `apps/api/src/checkout-routes.ts`, `server-shared.ts`, `admin-routes.ts`.
- Catalog: `packages/customer/src/customer-catalog.ts` resolves actual store product IDs and supplier bindings. Checkout supports one product with quantity; multi-line quotes are informational only.
- Pricing: `packages/payments/src/payment-quote.ts` signs a 30-second HMAC quote. `payment-intent.ts` revalidates price, stock, supplier inputs and creates order/payment/intent in one transaction. Provider HTTP occurs after commit.
- Canonical captured amount: `orders.total_snapshot_vnd`, copied to `payments.amount_vnd`; `payment-provider.ts` sends this amount to payOS and verifies its response. Webhook validates the same snapshot before enqueueing purchase.
- Idempotency: customer advisory lock, checkout_request_keys, active-order reuse, durable CREATE_UNKNOWN and reconciliation. Keep these fences; differing coupons must conflict rather than create another charge.
- Customer identity: website routes require verified customer auth and resolve customers.id server-side. No guest coupon checkout or user-provided customer identifier.
- BFF: customer checkout proxy already enforces session/CSRF and private no-store. Admin proxy uses session, Origin/CSRF policy, allowlisted dispatch and server SDK.
- Fulfillment: payment-webhook.ts queues purchase once; worker purchase/delivery retries must never release redeemed coupons.
- Tests: node:test/tsx, isolatedTestDatabase creates a random schema on a validated local PostgreSQL target. No production orders or provider calls permitted for this task.

## Design decisions

- Add discount_codes with validated rules and typed scope FKs; reservations attach to orders (which own replaceable payment attempts). Store immutable code/type/value/amount snapshot in orders.discount_snapshot; keep sale_price_snapshot_vnd as undiscounted unit price.
- Integer VND arithmetic via BigInt; percentage floors once on total subtotal. Clamp fixed discount to subtotal; reject zero payable and below configured provider minimum.
- Existing cost and margin policy are real: CustomerPricingPolicy uses max(store_products.margin_floor_bps, customer.minMarginBps ?? 1000). Enforce that same policy after discount. No invented supplier cost.
- Adapter validates positive integer amounts but repo has no verified merchant minimum. Require DB setting discount_payment_policy.minimumPaymentVnd before coupons can be used; no-code checkout remains unchanged. Operator must verify merchant minimum before configuring it.
- Coupon row lock serializes quota reservations. Quote consumes no quota. RESERVED and REDEEMED count; RELEASED does not. Rules become immutable after first reservation, except activation/visibility; old quote revision is revalidated.
- EXPIRED/FAILED terminal active attempts release; UNKNOWN/REVIEW retain. Customer cancellation can still accept an on-time verified receipt: retain canceled reservations until payment_expires_at, then release during subsequent allocation/maintenance. PAID redeems exactly once. Fulfillment failure/refund does not grant a new coupon use.
- Product/category scopes use existing store_products/categories UUIDs. Restrict deletion of scoped objects; reassess current category at checkout. Native offers without a legacy category cannot match category scopes; product scopes still work.
- Additive migration replaces only the exact subtotal equality constraint; preserve all other order invariants and existing immutable snapshot trigger. Roll back application by disabling codes, retain schema and historical snapshots.

## Risks / deployment gates

- Delayed paid receipts already enter payment review after expiry; do not alter this payment policy to accommodate coupons.
- A canceled payment may legitimately win the cancellation race before expiry; do not immediately release its coupon slot.
- DB migration must precede application deployment; configure verified merchant minimum through existing settings storage before enabling discounts.
- UI implementation is a separate Gemini handoff; this task supplies backend contracts/BFF, not a large UI rewrite.

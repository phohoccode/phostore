# Bot risks and operational handoff

## Known limits

- Live Telegram behavior, real polling, payOS production behavior, supplier behavior and production database latency are **NOT VERIFIED** by this change. Tests intentionally use local fixtures and intercepted transports.
- The optional `ordersWindow` interface is implemented by the concrete Customer repository. Adapters that omit it keep the compatibility fallback and therefore retain the second pagination read until they implement the method.
- The batch link write assumes the existing `customer_order_links` UUID/text column contracts; schema drift must fail at readiness/migration checks rather than be hidden by a fallback.
- The measured timings are development-machine observations. Re-measure p50/p95 with an approved staging fixture before making a capacity or SLO claim.

## Safe rollout checks

1. Build the Customer package before starting the bot so workspace consumers do not load stale `packages/customer/dist` declarations or JavaScript.
2. Confirm the single canonical `DATABASE_URL`, migration/schema readiness, callback secret and bot mode locally. Do not apply migrations or change webhook/polling state as part of this handoff.
3. Run one isolated bot suite and inspect structured traces for `claimUpdate`, `ordersWindow`, `telegram.ack`, `navigation.*`, and payment outcomes.
4. For any live rollout, verify that only one polling consumer owns the token; a second process is expected to hit the PostgreSQL consumer lock or Telegram 409 conflict. Never test with a customer-facing token.

## Escalation boundaries

- SQLSTATE, schema drift, payment-provider uncertainty, supplier delivery uncertainty, webhook signature issues and fulfillment recovery belong to the owning database/payment/worker service. Do not add handler fallbacks for those failures.
- A QR send timeout remains uncertain: inspect the chat and reuse the same payment intent through the explicit resend action. Do not create another checkout.
- If an order link is rejected by Telegram, the bot uses its existing copyable-link fallback and records a redacted operational code; it does not expose raw URLs, SQL or provider errors.

## Handoff status

Code and isolated QA are complete for this batch; the change is ready to commit on `main`. No push, deploy, migration, production write, supplier request or real Telegram message was performed.

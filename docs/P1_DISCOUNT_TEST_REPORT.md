# P1 discount test report

Validated on the local isolated PostgreSQL container with `TEST_DATABASE_URL` set to the repository's test database.

- PASS: `pnpm --filter @sumistore/payments exec tsx --test src/discounts.test.ts src/discounts.integration.test.ts` (14 tests).
- PASS: `pnpm --filter @sumistore/payments exec tsx --test src/checkout-safety.test.ts` (6 tests).
- PASS: `pnpm --filter @sumistore/api exec tsx --test src/discount-routes.test.ts src/website-checkout-auth.test.ts` (4 tests).
- PASS: full payments suite (83 tests), Bot suite (88 tests), Worker suite (60 tests), and API suite with `APP_ENV=test NODE_ENV=test` (111 tests).
- PASS: `pnpm --filter @sumistore/payments typecheck`.
- PASS: `pnpm --filter @sumistore/api typecheck`.
- PASS: `pnpm --filter @sumistore/admin typecheck`.
- PASS: `pnpm typecheck`.

The suites cover normalization, percentage/fixed arithmetic, cap/minimum/margin, UTC boundaries, product/category scope, private listing, admin authorization, rule locking, concurrent quota, per-customer limits, reservation/release/redeem idempotency, stale quotes, double-clicks, UNKNOWN payment state, duplicate webhooks, cancellation/expiry and fulfillment failure retention.

The repository-wide lint command remains red on pre-existing findings outside the P1 files; the changed P1 files pass targeted ESLint. No live payOS or production order was used. The merchant minimum is intentionally configuration-gated through `settings.discount_payment_policy.minimumPaymentVnd`.

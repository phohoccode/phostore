# P04.1 Checkout E2E QA

## Scope

The test harness uses an isolated PostgreSQL schema, an injected payOS QR
transport, and an injected CanBoSo transport. It never calls the live supplier
POST endpoint, creates a live payment, or sends a real delivery.

## Executed matrix

Command:

```text
pnpm --filter @sumistore/api exec tsx --test src/canboso-checkout-e2e.test.ts
```

Result: **7/7 pass**.

| Scenario | Evidence |
| --- | --- |
| Slot with email | strict API → encrypted snapshot → verified PAID → one purchase; adapter receives `customer_email` exactly once |
| Upgrade account | N accounts are quantity-matched, deduplicated, encrypted, and reused after catalog metadata changes |
| Business slot | missing verified month-price contract returns `CANBOSO_VARIANT_PRICE_UNVERIFIED`; no order or QR |
| Contract failures | unknown fields, oversized input, invalid email, missing input, unknown type, stock failure, and tampered quote fail before payment |
| Pending/unknown supplier outcomes | paid/manual, missing deliverable, timeout, 409, 503, and malformed responses stay `RECONCILING`; no ZIP and no POST retry |
| Quote binding | customer, exact inputs, expiry, price, source terms, and currency are checked before payment |
| Transaction rollback | injected database failure leaves no order, payment, intent, stock hold, job, QR, or supplier request |

Additional executed checks:

```text
pnpm typecheck                          # pass, all workspace projects
pnpm --filter @sumistore/customer test  # 15/15 pass
pnpm --filter @sumistore/admin lint     # no ESLint warnings or errors
pnpm --filter @sumistore/payments build # pass
pnpm --filter @sumistore/payments exec tsx --test src/purchase-inputs.test.ts # 4/4 pass
pnpm --filter @sumistore/sumistore exec vitest run src/canboso/canboso.purchase.test.ts # pass
pnpm --filter @sumistore/admin exec tsx --tsconfig tsconfig.json --test src/lib/checkout-bff-inputs.test.ts # 1/1 pass
pnpm --filter @sumistore/api test      # 100/100 pass
pnpm --filter @sumistore/worker test  # 55/55 pass
```

The initial repository-wide run exposed one API response-shape regression and
one legacy-product query-count regression. Both were corrected; the focused API,
Customer, and Worker suites above then passed. The repository-wide lint command
still reports unrelated existing issues in `packages/admin-server` and several
browser verification scripts; no secret or provider credential is printed by
these failures. All P04.1-touched package lint commands pass.

## Safety assertions

- Replayed payOS webhook: one PURCHASE job only.
- Concurrent checkout: one payment token and one supplier POST only.
- Same idempotency key with changed inputs: `CHECKOUT_CONFLICT`.
- Encrypted snapshot and evidence contain no plaintext input in public payment
  response, order JSON serialization, or logs.
- Website delivery creates no Telegram call and does not mark an order ready
  without a durable supplier deliverable.

## Not run

No browser session, staging migration, live CanBoSo request, live payOS
payment, deployment, or remote database migration was run.

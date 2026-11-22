# Supplier Balance Preflight Audit

## Scope

The production-facing Fastify API V1 is wired through `apps/api/src/index.ts` and
`apps/api/src/checkout-routes.ts`. The NestJS API V2 tree is not changed.

## Existing control points

- `POST /checkout/quote` authenticates the website customer and calls
  `PaymentEngine.websiteQuote`. It reads authoritative product snapshots, validates
  stock, price and purchase inputs, then returns the existing quote envelope.
- `POST /checkout` calls `PaymentEngine.websiteCheckout` or `PaymentEngine.checkout`.
  `payment-intent.ts` resolves the product again, validates the current snapshot and
  creates the durable local payment intent before `payment-provider.ts` calls payOS.
- `SupplierAvailabilityService` remains the stock and supplier-price preflight. Its
  short-lived cache is not used as balance evidence.
- The same funding rule is called for quote lines, immediately before local payment
  intent creation, and immediately before payOS link creation. Existing QR reuse and
  webhook, paid-order and worker state machines remain intact.
- No customer-wallet debit path exists in the Fastify V1 checkout routes. The live
  payment path found in this audit is payOS QR, so no wallet ledger code was changed.

## Supplier contract findings

- SumiStore `getBalance()` parses a verified VND integer from the partner balance
  response.
- CanBoSo `getBalance()` accepts only a verified integer VND wallet amount. Its
  authentication and forbidden failures remain `SUPPLIER_BALANCE_UNAVAILABLE`.
- Vuavia `getBalance()` currently reports an invalid/unverified schema. It is treated
  as unavailable and no value from `getWallet()` is substituted.
- Product supplier, external product and cost are resolved from the server-side
  checkout snapshot. Client-supplied supplier IDs, prices and costs are ignored.

## Rollout and compatibility

`SUPPLIER_BALANCE_PREFLIGHT_ENABLED` defaults to `false` in environment examples and
Compose. When enabled, every supplier group must return a bounded, non-negative VND
balance. A verified balance below the grouped supplier cost returns
`SUPPLIER_BALANCE_INSUFFICIENT` with HTTP 409. A missing adapter, timeout, auth error,
malformed response or unverified currency returns `SUPPLIER_BALANCE_UNAVAILABLE` with
HTTP 503. Neither response includes balance, cost, credentials or routing details.

This check is an instantaneous preflight and does not reserve supplier funds. A
balance can change after the check, so the existing post-payment supplier recovery and
reconciliation paths remain authoritative.

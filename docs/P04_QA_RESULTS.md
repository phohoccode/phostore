# P04 QA results — Cart & Website Checkout

Date: 2026-11-14. Test database: isolated local PostgreSQL schema from `isolatedTestDatabase()` with the repository migrations. Payment/provider tests use signed in-process fixtures only. No live payOS transfer, supplier purchase, production Supabase session or production migration was performed.

## Results

| Check | Result |
| --- | --- |
| Server-derived VND quote, quantity/stock validation, duplicate line dedupe and overflow guards | PASS |
| Single SKU checkout, immutable totals and idempotency retry | PASS |
| Authenticated customer binding and cross-customer status isolation at API route | PASS |
| Invalid client totals/supplier metadata rejected or ignored | PASS |
| Invalid/duplicate signed payOS webhook, redirect-only status and exactly-once PURCHASE job | PASS |
| Existing Telegram checkout and notification regression | PASS |
| Customer ownership/history and P03 catalog regression | PASS (existing focused suites) |
| Fulfillment `WEBSITE` PAID eligibility and owner hash handoff | PASS by code/integration path |
| Website supplier delivery, encrypted download, retention and browser UI | NOT RUN / P05 scope |
| Live payOS create/reconcile/231 smoke | NOT RUN |
| Live supplier purchase | NOT RUN |
| Production Supabase bearer/JWKS integration | NOT RUN; isolated route verifier contract tested |
| Browser E2E/mobile responsive journey | NOT RUN |

Commands:

    pnpm typecheck
    pnpm lint
    pnpm --filter @sumistore/payments exec tsx --test src/index.test.ts
    pnpm --filter @sumistore/api exec tsx --test src/quantity-checkout.test.ts src/website-checkout-auth.test.ts
    pnpm test
    git diff --check

`pnpm typecheck`, `pnpm lint`, `git diff --check`, the focused payment suite (23/23), the focused API checkout tests, and the isolated API route verifier test passed. The full `pnpm test` regression reached the API/worker suites but exited non-zero on pre-existing parallel-test instability: `customer-dashboard.test.ts` assumes equal-timestamp insertion order, and several P05 fixture tests observed the repository's production-mode guard when the full workspace ran concurrently. Rerunning `customer-dashboard.test.ts` alone passed; no P04 test failed. Baseline Prettier warnings are expected in this repository and are not used as a release gate.

## Release decision

**CONDITIONAL GO.** P04 backend cart/quote/checkout, ownership, provider webhook reuse and exactly-once worker handoff are implemented and tested in isolation. Production Website enablement remains blocked until P05 website delivery/download is complete and a live provider/browser smoke is approved and executed.


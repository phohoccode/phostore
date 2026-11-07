# P15 go-live verdict

**NO-GO for live selling until owner gates below are complete.**

P0: verify the real Partner contract for no-debit OOS/insufficient/balance failures, partner_ref lookup/idempotency, and refund procedure; run an approved isolated production-readiness probe; apply migration `0024_supplier_stock_recovery.sql` through the guarded migration process.

P1: wire a production recovery-notification consumer and owner dashboard rendering; add isolated integration fixtures for stock 0, insufficient quantity, GET timeout/429/null, price change, late PAID and concurrent workers; confirm Telegram private chat delivery and outbox retry behavior.

P2: tune 45-second TTL/rate limits from supplier quota evidence and document operational alert thresholds.

Changed files: `packages/sumistore/src/availability.ts`, `packages/sumistore/src/index.ts`, `packages/customer/src/index.ts`, `packages/payments/src/index.ts`, `packages/payments/package.json`, `packages/payments/tsconfig.json`, `packages/fulfillment/src/index.ts`, `apps/bot/src/bot.ts`, migration `0024_supplier_stock_recovery.sql`, and the six P15 documents. Existing P08/P09/P10 payment, encryption, delivery and cutover controls remain in force.

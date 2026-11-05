# Final regression and gates

Status remains IN_PROGRESS. Browser evidence exists for Auth, Overview, Products, Orders, Payments, Fulfillment, Customers, Wallet and Settings. Sequential real-runtime smoke passed for Auth, Overview and the operational routes; populated Orders/Products and isolated operational data runs are explicitly TEST_ONLY.

Passing checks include `pnpm --filter @sumistore/admin test` (32), `pnpm --filter @sumistore/api test` (29), `pnpm --filter @sumistore/payments test` (12), Admin/API typechecks, the Orders API sort regression, payment server-search regression, `tests/browser/orders-isolated.mjs`, `tests/browser/operational-routes-isolated.mjs`, and `tests/browser/operational-routes-real.mjs`. Outstanding gates are auth refresh rotation and live Telegram/payOS/supplier verification.

`pnpm config:check` reports the local `BOT_QR_CHECKOUT_ENABLED` safety boundary; the configured Telegram route remains TEST-only and no live transaction was initiated. Supplier read-only consent was exercised separately with redacted provider summaries. The configured development session key also uses the documented fallback warning.

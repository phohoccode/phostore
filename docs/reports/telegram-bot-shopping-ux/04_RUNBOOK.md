# Runbook

1. Set `DATABASE_URL`, `BOT_CALLBACK_SECRET` and the existing Telegram settings in `.env`.
2. Run migrations with `pnpm db:migrate` and verify the database target with `pnpm db:where`.
   The Bot now fails fast with `DB_SCHEMA_OUTDATED` if `bot_quantity_drafts` is missing instead of returning a generic error screen for every command.
3. Run the automated checks with `pnpm --filter @sumistore/customer test`, `pnpm --filter @sumistore/payments test`, `pnpm --filter @sumistore/bot test`, `pnpm typecheck`, `pnpm lint` and `pnpm build`.
4. Start the existing services with `pnpm dev:api`, `pnpm dev:bot` and `pnpm dev:worker` only in an approved local environment.
5. In a private Bot chat use `/start` → `🛍 Sản phẩm` → product → `🛒 Mua ngay` → quantity preset or `Số khác` → confirmation. A command, product change or expired draft clears the pending quantity. If Stars is not configured, the confirmation remains informative and does not expose a dead payment button.
6. If payment is unavailable, show the user the current product/quantity confirmation and support path. Do not scan test QR data or claim a paid order.
7. If the Bot opens but the catalog is empty, check `SUPPLIER_DATA_MAX_AGE_SECONDS` and run the catalog worker/sync; stale supplier rows are intentionally excluded from customer products.

# QA Matrix

| Area | Result | Evidence |
| --- | --- | --- |
| Full workspace typecheck | PASS | `pnpm typecheck` |
| Customer typecheck | PASS | `pnpm --filter @sumistore/customer typecheck` |
| Payments typecheck | PASS | `pnpm --filter @sumistore/payments typecheck` |
| Bot typecheck | PASS | `pnpm --filter @sumistore/bot typecheck` |
| API/customer/payments/bot build | PASS | `pnpm --filter @sumistore/api --filter @sumistore/customer --filter @sumistore/payments --filter @sumistore/bot build` |
| Targeted ESLint | PASS | `pnpm exec eslint apps/api/src/server.ts apps/bot/src packages/contracts/src/customer.ts packages/customer/src packages/payments/src` |
| Customer tests | PASS | 9 tests on isolated PostgreSQL |
| Payments tests | PASS | 15 tests on isolated PostgreSQL, including quantity snapshots and draft revalidation |
| Bot regression tests | PASS | 32 tests, including command registration, custom quantities, stale drafts, unavailable-payment UX and payment safety |
| Shopping UI unit tests | PASS | `shopping-ux.test.ts` covers blockquote, quantity buttons and callback size |
| Live Telegram client E2E | BLOCKED | No external Bot authorization/transcript was used |
| Live payOS transaction | NOT_RUN | No real funds or provider side effect was authorized |
| Telegram Stars transaction | BLOCKED | Stars adapter and XTR price configuration are absent |
| Supplier purchase/delivery | NOT_RUN | Existing fulfillment gate remains in force |
| Runtime schema/catalog audit | PASS / ACTION REQUIRED | `0015_bot_quantity_drafts.sql` is applied; current local catalog has 1 published row but it is stale under the configured 60-second freshness window |

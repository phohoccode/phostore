# Security and regression evidence

Passed:

- `pnpm typecheck` — workspace pass.
- `pnpm lint` — workspace pass.
- `pnpm build` with `ADMIN_BUILD_DIR=.next-p16c` — pass.
- `pnpm test` with `NODE_ENV=test`, `PURCHASE_RUNTIME_MODE=test`, `PAYMENT_RUNTIME_MODE=disabled` — all reported suites pass: admin 17, admin-server 13, catalog 14, fulfillment 36, API 45, Bot 40, Worker 40, plus database/payments/config/security suites.
- `pnpm --filter @sumistore/admin test` — 17 passed.
- `pnpm --filter @sumistore/admin-server test` — 13 passed.
- Browser isolated QA — 18 actions passed.

Security checks covered authenticated BFF session, same-origin/CSRF, Owner-only mutations, strict empty body, malformed IDs/body, 409 conflicts, 401/403/503 handling, safe response envelopes and no secrets/credentials/Telegram IDs in rendered DTOs or logs. Test data used per-run PostgreSQL schemas and intercepted providers only.

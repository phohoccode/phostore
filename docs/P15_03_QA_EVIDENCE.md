# P15 QA evidence

- `pnpm typecheck` PASS (all workspace projects).
- `pnpm lint` PASS.
- `pnpm --filter @sumistore/sumistore test` PASS (25 tests).
- `NODE_ENV=test PURCHASE_RUNTIME_MODE=test pnpm test` PASS across the workspace, including isolated DB, P08/P09 worker, Bot and Admin suites. The unscoped command is intentionally refused by the production fixture guard.
- No live supplier POST, payment link POST, refund, real Telegram message, or production database migration was executed.
- Browser/live E2E: NOT_RUN. Local PostgreSQL integration suites: PASS using per-test isolated schemas; no production database was touched.

Existing isolated tests cover signed duplicate/late webhook ingestion, purchase lease fencing, ambiguous supplier transport, encrypted evidence, delivery retry, ZIP delivery, and owner authorization. New P15 fixtures cover unavailable/unknown preflight, outbox send failure, owner binding and notification dedupe. Dedicated live supplier contract probes remain a follow-up before production enablement.

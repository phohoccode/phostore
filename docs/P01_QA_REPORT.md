# P01 QA report

## Environment

- Node 22.13.1, npm 10.9.2, pnpm 10.34.5.
- Docker Compose PostgreSQL 16 on loopback port 54329.
- No values of `.env` or credentials were printed.

## Commands and evidence

- `docker compose up -d postgres`: PASS; local container running.
- `LOCAL_DATABASE_URL=postgresql://...@127.0.0.1:54329/sumistore pnpm --filter @sumistore/database migrate:local`: PASS; migrations `0001_foundation.sql` through `0003_cross_state_constraints.sql` applied with checksum tracking.
- `pnpm --filter @sumistore/database typecheck`: PASS.
- `pnpm --filter @sumistore/database build`: PASS.
- `pnpm --filter @sumistore/database test`: PASS; 6 real Postgres/unit tests: local database safety, retry backoff, concurrent claim/dedupe, expired purchase reconciliation, lease fencing, duplicate identity/money/transition/RLS constraints.
- `pnpm --filter @sumistore/worker typecheck`: PASS.
- `pnpm -r typecheck`: PASS across 11 workspace projects, including untouched `apps/admin/**`.
- `pnpm lint`: PASS.
- `pnpm -r --filter '!@sumistore/admin' typecheck`: PASS.
- `pnpm -r --filter '!@sumistore/admin' build`: PASS.
- `LOCAL_DATABASE_URL=... pnpm -r --filter '!@sumistore/admin' test`: PASS; API 7, Bot 5, Worker 2, Database 6, Config 4, Security 3, Supplier 7, payOS 3.
- `pnpm --filter @sumistore/admin typecheck`: PASS; `pnpm --filter @sumistore/admin lint`: PASS. Admin source remains Gemini-owned; Codex did not edit it.
- Live read-only SumiStore diagnostic with explicit consent: four documented GET endpoints returned `status=ok`; output contained only endpoint/status/elapsed/count.
- Synthetic seed via `tsx src/migrate.ts --seed`: PASS; no real account/customer data.
- Runtime factory checks: supplier requires consent/key and propagates HTTP failure without mock fallback; payOS factory returns the disabled adapter. Mocks are explicitly instantiated by tests.
- Final `pnpm lint`, `pnpm format:check`, and `git diff --check`: PASS.
- Final `pnpm test:smoke`: PASS; real local HTTP `/health` 200, `/ready` 200 and `/admin/status` 401.
- Final live GET recheck: products/categories/balance/orders `status=ok`; counts remain `null` pending P02 envelope validation. This proves connectivity and JSON responses, not full integration acceptance.

The database test command intentionally exits blocked when neither `TEST_DATABASE_URL` nor `LOCAL_DATABASE_URL` is set; it never reports a false PASS. P01 made no live payment, supplier purchase, cancel, refund, Telegram webhook registration or production write.

## Remaining gates

P02 must verify live GET response contracts with explicit `LIVE_READ_ONLY_CONSENT=true`. P04/P05 require separate approval before any payOS write or supplier POST. The local migration runner refuses `DATABASE_URL`, remote hosts and production writes.

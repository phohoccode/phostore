# P07 QA report

Date: 2026-11-03. This report records implemented backend work and separates local tests from live/browser evidence.

## Implemented

- Added PostgreSQL-backed admin read model and routes for orders, customers, overview and safe settings.
- Added shared typed DTOs and `AdminServerClient` methods for all P07 reads.
- Added persisted `admin_sessions` migration and server-only opaque-cookie session manager with AES-256-GCM token sealing, TTL, revocation, rotation and CSRF/origin checks.
- Added P07 inventory, reality audit, contract, auth/BFF, operator, E2E and runbook documents.
- Audited Gemini's Admin tree without editing `apps/admin/**`; actionable findings are in `P07_GEMINI_SECURITY_FIX_REQUEST.md` and `P07_RUNTIME_MOCK_AUDIT.md`.

## Verified commands

| Command | Result |
|---|---|
| `pnpm install --ignore-scripts` | PASS |
| `pnpm --filter @sumistore/contracts typecheck` | PASS |
| `pnpm --filter @sumistore/config typecheck` + tests | PASS |
| `pnpm --filter @sumistore/api typecheck` + lint | PASS |
| `node --env-file=.env node_modules/tsx/dist/cli.mjs --test apps/api/src/*.test.ts` | PASS; 18 tests |
| `node --env-file=.env node_modules/tsx/dist/cli.mjs --test packages/admin-server/src/*.test.ts` | PASS; 9 tests |
| `pnpm -r --filter '!@sumistore/admin' typecheck` + build | PASS |
| `pnpm lint` + `pnpm format:check` | PASS |
| `node --env-file=.env tests/smoke.mjs` | PASS |
| `node --env-file=.env tests/p03-local.mjs` | PASS; real local read model, 505 rows, zero writes/upstream calls |
| `pnpm live:read-only -- --live-read-only` with temporary consent | PASS; four Partner GET endpoints returned `ok`, no payload logged |
| `node --env-file=.env tests/p02-live.mjs --live-read-only` with temporary consent | PASS; 6 pages / 501 products, local total 509; product detail and balance checks passed |
| `pnpm --filter @sumistore/admin build` + typecheck | PASS after build generated `.next/types` |
| `pnpm --filter @sumistore/admin test` | FAIL; 7 pass, 3 fail because current UI login tests expect the synthetic auth path |
| `git diff --check` | PASS |

The API tests use isolated loopback PostgreSQL and prove authenticated pagination, DTO mapping, null/unknown semantics, redaction, invalid input and 404/503 behavior. Session tests use a persisted-store interface fake for cryptographic/TTL/CSRF invariants; the migration is additive and applied by the database test harness.

## Not run / blocked

- Browser E2E, Next SSR cookie exchange, Supabase PKCE/password login and real BFF are **BLOCKED** pending Gemini changes in `apps/admin/**`.
- Admin source audit found a CRITICAL password/token fallback and membership fail-open path in `apps/admin/src/lib/server/session.ts`; this remains a production blocker even though the server session library passes unit tests.
- Runtime audit found a synthetic sync-run response, simulated order/payment/fulfillment actions and fabricated bot health defaults in `apps/admin/src/**`; see `P07_RUNTIME_MOCK_AUDIT.md`.
- Partner live GET, payOS live payment, supplier purchase, Telegram secret delivery and remote migration/deployment were **NOT RUN/NO_GO**. TEST provider/transport results are not live evidence.
- Docker production readiness remains **BLOCKED**: the new `Dockerfile`/`compose.production.yml`/nginx scaffold builds and interpolates, but complete runtime smoke, real secret injection, backup/rollback evidence and deployment sign-off are still missing.

P07 is not a go-live approval. It is a backend contract/read-model handoff with explicit blockers.

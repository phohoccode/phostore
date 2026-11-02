# P04 QA report

Date: 2026-11-02. Workspace: `E:\phohoccodeshop_bot`. Database tests used isolated schemas on loopback PostgreSQL (`127.0.0.1:54329`). Admin files were not edited, formatted, built or included in Codex verification.

## Results

| Check | Result | Evidence |
|---|---|---|
| Install | PASS (0) | `pnpm install --frozen-lockfile` |
| Migration | PASS (0) | `pnpm db:migrate`; migration `0006_payment_foundation.sql` applied to loopback DB |
| Typecheck | PASS (0) | `pnpm -r --filter '!@sumistore/admin' typecheck` |
| Codex build | PASS (0) | `pnpm -r --filter '!@sumistore/admin' build` |
| Lint | PASS (0) | `pnpm lint` |
| Format | PASS (0) | `pnpm format:check` |
| Unit/integration regression | PASS (0) | `pnpm -r --filter '!@sumistore/admin' test`; 106 tests reported across the changed suites and existing suites |
| API smoke | PASS (0) | `pnpm test:smoke` |
| P03 local read model | PASS (0) | `pnpm test:p03:local`; 505 catalog rows, 0 published, 0 upstream calls, 0 writes |
| Diff whitespace | PASS (0) | `git diff --check` |

The P04-specific assertions cover preview-to-QR PNG, QR payload decoding, double-click idempotency, owner isolation, expiry, late/amount/currency/link/reference mismatch, signed webhook rejection, 20 duplicate signed webhooks, cancellation races, create timeout without retry, durable inbox replay after a job insert failure, SDK create/get/cancel signatures, ambiguous provider transactions, admin auth/DTO redaction and webhook rate limiting.

Suite counts: config 7, security 3, database 6, supplier 14, catalog 11, customer 8, payments 12, payOS 7, API 14, bot 22, worker 2 = 106. Contracts/shared currently have no test files and are not counted as tests. Full console output is retained locally in ignored `p04-regression.log`; no provider credentials or live payloads are included. The first format check exited 1 for `apps/bot/src/p03.test.ts`; that Codex-owned file was formatted, and the follow-up format check exited 0. Dependency installation reports ignored esbuild install scripts and Node emits a dependency `punycode` deprecation warning; the actual tests/build completed successfully without changing package approval policy.

The SDK and API targeted follow-up commands also exited 0: `pnpm --filter @sumistore/payos test` (7) and `pnpm --filter @sumistore/api test` (14). The latter verifies that a durable but unprocessed event receives 503, not a false 200.

After clarifying TEST preview/help copy, `pnpm --filter @sumistore/bot test` exited 0 (22 tests, 0 failures; local `p04-bot-final.log`). The Codex build, lint and format checks were rerun and exited 0 after that final code edit.

Persistent local schema inspection confirmed RLS enabled on all four P04 tables, with zero payment intents/inbox/audit rows in the persistent database after isolated tests. A second `pnpm db:migrate` exited 0 with migration 0006 `already_applied` and matching checksum. No persistent test checkout was left behind.

## Required test matrix

| ID | Result | Evidence or limitation |
|---|---|---|
| T01 | PASS | Existing bot `/start`/catalog regression suite |
| T02 | PASS | Bot preview → checkout integration test |
| T03 | PASS | PNG decode test proves distinct TEST payload and safe caption |
| T04 | PASS | 20 concurrent clicks reserve one order and one provider create |
| T05 | PASS | Owner SQL check rejects a second Telegram ID |
| T06 | PASS | Expiry, late payment and amount mismatch enter safe states |
| T07 | PASS | Bad SDK signature returns 400 and no paid write |
| T08 | PASS | 20 duplicate signed webhook deliveries yield one PAID/job |
| T09 | PASS | Paid versus cancel race preserves PAID |
| T10 | PASS | Create timeout remains CREATE_UNKNOWN; no second POST |
| T11 | PASS | Bounded GET reconciliation repairs a missed webhook |
| T12 | PASS | Job insert failure leaves durable inbox for restart replay |
| T13 | PASS | Null/unknown stock, stale, unapproved, margin/cost guards block checkout |
| T14 | PASS | Worker purchase handler is rejected and P05 job is explicitly blocked |
| T15 | PASS | DTO, caption, logger and projection redaction assertions |
| T16 | PASS | Typecheck, build, lint, format, smoke and P01–P03 regression |
| T17 | PASS | All live flags OFF; injected transports reject production network |
| T18 | PASS | Config/engine/health retain `PLATFORM_COMPLIANCE_BLOCKED` |

## Not run by design

No real Telegram send, production payOS create/get/cancel/refund, webhook registration, supplier POST, delivery, remote migration, deployment or commercial checkout was run. These are blocked by the P04 policy and P05 boundary. The Admin UI's own QA belongs to Gemini and is not evidence of a live backend transaction.

Tests use actual PostgreSQL schemas/locks/constraints with synthetic products, SDK-signed fixtures and intercepted HTTP/Telegram transport. T12 is failure injection before enqueue commit followed by a new engine instance, not a real OS process kill or provider failover drill. T14 proves the P04 code/worker boundary with test adapters, not a live supplier purchase. The QR PNG is decodable TEST data and is not a bank VietQR or transfer instruction. A separate live merchant/ops QA and the platform compliance decision are still prerequisites for any future release.

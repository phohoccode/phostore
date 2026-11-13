
# P06 Admin production QA results

Executed 2026-11-14 on Windows, repository main, local isolated PostgreSQL harness. No staging or production target was accessed.

## Commands

| Command | Result | Evidence |
|---|---|---|
| pnpm --filter @sumistore/contracts typecheck | PASS | contracts compile |
| pnpm --filter @sumistore/admin-server typecheck | PASS | SDK query types compile |
| pnpm --filter @sumistore/api typecheck | PASS | API/repository compile |
| pnpm --filter @sumistore/admin typecheck | PASS | Next app compile |
| pnpm --filter @sumistore/admin-server test | PASS 16/16 | session, CSRF, retries, paths, redaction |
| pnpm --filter @sumistore/api exec tsx --test src/admin-read.test.ts | PASS 6/6 | auth, pagination, redaction, UNKNOWN channel and paidAt/dateField |
| pnpm --filter @sumistore/api test | PARTIAL/FAIL 63 pass, 19 fail | full parallel suite hit existing P05_FIXTURE_PRODUCTION_FORBIDDEN and ISOLATED_TEST_REQUIRED guards plus one shared-DB order assertion; no P06 targeted test failed |

The full suite is not reported as production PASS. It must be rerun with the repository's isolated test runner and dedicated database before release evidence is accepted.

## Security/E2E matrix

| Scenario | Isolated | Staging | Production |
|---|---|---|---|
| invalid/missing Admin bearer | API 401 tests PASS | NOT RUN | NOT RUN |
| inactive/non-admin membership | verifier 403 tests PASS | NOT RUN | NOT RUN |
| Customer session on Admin | BFF/server contracts PASS | NOT RUN | NOT RUN |
| browser Authorization spoof | BFF test PASS | NOT RUN | NOT RUN |
| CSRF/origin mutation | SDK/BFF tests PASS | NOT RUN | NOT RUN |
| IDOR order/customer | exact UUID/ownership tests PASS | NOT RUN | NOT RUN |
| channel/date pagination | new API test 6/6 PASS | NOT RUN | NOT RUN |
| duplicate payOS webhook | existing payment tests PASS | NOT RUN | NOT RUN |
| supplier timeout/delivery unknown | existing state tests; full run gated | NOT RUN | NOT RUN |
| refund evidence transitions | existing resolution tests; full run gated | NOT RUN | NOT RUN |
| browser desktop/mobile/network | NOT RUN; approved account absent | NOT RUN | NOT RUN |
| live payOS/supplier/refund/Telegram | intentionally not executed | NOT RUN | NOT RUN |

## Gates and blockers

CODE_READY: PASS for the bounded API/contract change and targeted tests.
STAGING_READY: NO-GO until staging DB fingerprint/checksum, isolated full suite and browser/network captures exist.
PRODUCTION_READY: NO-GO until backup/restore, migration review, secret/role validation, health/readiness, rollback and monitoring evidence exist.
LIVE_COMMERCE_READY: NO-GO. No live payment, supplier purchase, refund or Telegram delivery was performed or approved.

Evidence was treated as redacted; this report contains no credentials, DATABASE_URL, ciphertext, raw provider payload or customer Telegram identifier.

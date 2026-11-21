# Phase 8 — Test report

Environment: local PostgreSQL isolated schemas/roles, Node 22 workspace, Docker local image. No production DSN, provider POST, PayOS QR, Telegram message or supplier purchase was used.

| Command                                                     | Result           | Evidence                                                                                       |
| ----------------------------------------------------------- | ---------------- | ---------------------------------------------------------------------------------------------- |
| `pnpm --filter @sumistore/api-v2 test`                      | **PASS 28/28**   | V2 Phase1–7 suite, `--test-concurrency=1` between files; concurrency cases remain inside tests |
| `pnpm --filter @sumistore/api test` with test runtime flags | **PASS 133/133** | V1 regression                                                                                  |
| `node tests/smoke.mjs`                                      | **PASS 11/11**   | V1 health/ready/auth smoke                                                                     |
| `pnpm typecheck`                                            | **PASS**         | Workspace projects including V2                                                                |
| `pnpm --filter @sumistore/api-v2 lint`                      | **PASS**         | V2 source/tests                                                                                |
| `pnpm --filter @sumistore/api-v2 verify:v1`                 | **PASS**         | 17 protected paths, V1 scripts and lock graph                                                  |
| Prettier check + `git diff --check`                         | **PASS**         | Phase 8 changed files                                                                          |
| Docker build `phostore-api-v2:phase07-final`                | **PASS**         | Reproducible pinned Node/PNPM build                                                            |
| Docker smoke UID100/read-only/cap-drop/no-new-privileges    | **PASS**         | health 200; V2 writes/evidence disabled boundaries return expected 405/503                     |

## Phase 8-specific checks

- Parity audit: route/controller and owner inventory completed; rows are PASS/PARTIAL/MISSING/INTENTIONAL_DIFFERENCE. No 100% parity claim.
- Security: unauthenticated/forbidden/IDOR/oversize/malformed/signature mismatch/secret redaction covered by V2 tests.
- Concurrency: checkout idempotency, duplicate webhook/evidence, duplicate purchase intent and delivery dedupe covered by Phase5–7 tests.
- Fulfillment delivery: customer ownership, AES-GCM decrypt with AAD, bounded STORE ZIP, ZIP CRC header, delivery status, Owner-only retry dedupe and deterministic sandbox Telegram path covered by `fulfillment.test.mjs`.
- Fault injection: DB constraint/audit/outbox failures roll back state; evidence remains pending for reconciliation; unknown supplier/payment outcomes never auto-POST.
- Performance: no production load test. Existing V1 performance/telemetry tests are not a V2 parity claim; status is **NOT_RUN** for comparative V1/V2 benchmark.
- Browser Network/UI: **NOT_RUN** in Phase8; no UI/BFF consumer was changed or cut over.

## Unresolved

Live provider/purchase/Telegram cutover, production migration, VPS routing, metrics exporter/alerts, UI browser parity and end-to-end V1↔V2 production contract remain blocked by ownership/approval requirements.

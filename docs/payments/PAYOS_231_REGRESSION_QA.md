# payOS 231 regression QA

Run date: 2026-11-11. All provider calls in this report are injected offline fakes or the locked `@payos/node` 2.0.5 SDK with an injected transport. No live POST, cancel, webhook, supplier purchase, refund, or delivery was performed.

| Required case | Offline evidence | Result |
|---|---|---|
| Two independent instances, 100 concurrent allocations | `packages/payments/src/payos-231.test.ts`: two engines and independent pools in one Node process against one isolated schema, 100 LIVE-mode checkouts, exact intent/payment/order binding; additional existing 100-request TEST-mode test | PASS (instances, not OS processes) |
| Same callback race | Same file: two engines blocked at the provider call; one intent and one POST | PASS |
| 231 with no local link | `packages/payments/src/index.test.ts` and `payos-231.test.ts`: one POST, bounded GET, review, no replacement code/job | PASS |
| POST succeeded but response was lost | `payos-231.test.ts`: fixture simulates durable trusted link metadata from the prior success before returning 231; persisted QR/URL recovers; absent material becomes review; POST count remains one. An entirely lost response with no persisted link fails closed | PASS (offline storage/transport simulation) |
| Ownership/amount/link/merchant/currency mismatch | `payos-231.test.ts`: all variants become `PAYMENT_REVIEW` and cannot create or fulfill | PASS |
| GET 101, timeout, 429, 401/403, malformed response | `payos-231.test.ts`: durable lease/backoff and three-attempt cap across restarted engines; 401/403 is terminal. `packages/payos/src/p04.test.ts` injects actual malformed JSON/unsigned/invalid-signature/HTTP/timeout responses through SDK transport and verifies no hidden retry | PASS |
| Remote PAID/PROCESSING/canceled/expired without proof | `payos-231.test.ts`: status is review; GET alone never enqueues purchase | PASS |
| Webhook before create response and repeated webhook | `payos-231.test.ts`: signed description binding is required; duplicate events capture once | PASS |
| Old rows and sequence boundaries | `packages/database/src/payos-231-migration.test.ts`: migration 0032 applied after legitimate pre-0032 data; ahead/behind and max-safe cases | PASS (isolated local PostgreSQL) |
| Stage logs and redaction | `payos-231.test.ts`, `p04.test.ts`, bot phase tests: stage outcomes are distinct and QR/token/URL/exception data is absent | PASS |
| Telegram QR success path | Existing bot P03 signed LIVE fixture pipeline for quantities 1/2/3/5/10, decoded persisted QR, explicit resend, failed-photo recovery; P04 adds no-QR/no-transfer/cancel controls during reconciliation while retaining check | PASS |

## Commands

| Command | Exit | Evidence |
|---|---:|---|
| `pnpm --filter @sumistore/payos test` | 0 | 18 tests passed |
| `pnpm --filter @sumistore/payments test` | 0 | 34 passed before the last status matrix; final full run passed 35, including all 11 tests in `payos-231.test.ts` |
| `pnpm --filter @sumistore/payments exec tsx --test src/payos-231.test.ts` | 0 | 10 passed at that revision; final full run also covers the added 11th test |
| `pnpm --filter @sumistore/database exec tsx --test src/payos-231-migration.test.ts` | 0 | 3 tests passed |
| `pnpm --filter @sumistore/bot test` | 0 on final rerun | 69 passed; see failed attempts below |
| `pnpm typecheck` | 0 | all 16 participating workspace projects; final code checked |
| `pnpm lint` | 0 | final code passed ESLint |
| `pnpm build` | 0 | full workspace, including Next Admin; existing warning about `outputFileTracingIgnores` configuration remains |
| `pnpm db:migrate` | 0 | migration 0032 applied to local Docker PostgreSQL only |
| `pnpm test` | 0 | 412 passed, 0 failed across 14 packages/apps with tests; contracts/shared have no tests and exit 0 |

Full-suite component counts: config 12, security 5, payOS 18, supplier 28, admin-server 16, database 15, catalog 26, customer 12, payments 35, fulfillment 45, Bot 69, Admin 17, API 66, Worker 48. The final bot presentation adjustment was additionally rerun in the standalone Bot suite (69/69), full build, and typecheck/lint; no allocator or payment state code changed afterward.

An additional read-only assertion over `.release-test-final.log` compared `payment.checkout` with `bot.checkout.completed` by correlation ID: **62 pairs matched**, with `PAYOS_LINK_CREATED` / `PAYOS_LINK_REUSED` outcomes and no unconditional `succeeded` label. The separate collision test asserts `PAYOS_ALREADY_EXISTS` followed by `RECONCILE_REQUIRED`, with no QR/token/URL in diagnostics.

## Failed attempts and limits

- Earlier `pnpm test` exited 1 at the LIVE bot pipeline: a bound paid GET changed local PENDING to REVIEW and broke the expected later webhook path. Resolved by retaining PENDING/UNKNOWN, suppressing payment instructions, and waiting for the verified webhook. Final Bot/full-suite runs pass.
- An earlier standalone Bot run exited 1 on `checkout/QR phases...` because new local events lacked `durationMs`. Added finite durations and removed misleading payOS HTTP method/endpoint fields from local-only events. Rerun passed.
- A standalone Bot run while another full suite was executing timed out in unchanged `polling-runtime.test.ts` (`payment maintenance cannot block incoming updates...`, 10000 ms). That run exited 1 with 68 passed and one timed-out/cancelled case; a subsequent standalone run passed 69/69. No timeout or assertion was relaxed. Treat this as a timing sensitivity under concurrent load, not an unreported PASS.
- PayOS `Number.MAX_SAFE_INTEGER` acceptance is tested against a fake signed response and real PostgreSQL, not the live provider. Public docs did not expose an upper numeric limit; no live boundary POST was performed.

Local execution logs are gitignored: `.release-test-final.log`, `.final-test.log`, `.bot-final3.log`, `.release-typecheck.log`, `.release-lint.log`, `.release-build-final.log`; earlier attempts remain in `.payos-full-test.log`, `.bot-test.log`, `.bot-final2.log`. Counts above are also preserved here so review does not depend on these local files.

`isolatedTestDatabase()` creates a random schema on the local loopback PostgreSQL container, applies the checked-in migrations, and drops the schema. It does not use Supabase. The live incident audit is read-only and separate: [scripts/payos-231-read-only.mts](../../scripts/payos-231-read-only.mts).

## Production limits

These tests prove the allocator, state machine, ownership checks, and redaction against isolated PostgreSQL and fakes. They do not prove the current VPS image, live merchant state, network behavior, or production migration outcome. Those require the runbook's read-only checks and an approved deployment window.

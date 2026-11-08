# P17D executive verdict

Date: 2026-11-08. Environment: local Docker PostgreSQL, isolated schemas, intercepted payOS/SumiStore/Telegram transports. No live mutation was attempted.

| Gate | Verdict | Evidence |
|---|---|---|
| SumiStore Partner status contract | **BLOCKED / SUPPLIER_LOOKUP_UNSUPPORTED** | Official Partner guide documents product, balance, purchase, and partner order history, but no exact status lookup semantics, retention, idempotency guarantee, no-debit guarantee, or reversal contract. `LivePartnerPurchaseProvider.findHistoricalPurchase()` remains `NOT_SUPPORTED`. |
| Refund verification | **BLOCKED / fail closed** | Default `apps/api/src/index.ts` constructs `OrderResolutionService` without a verifier. `REFUNDED` therefore returns `REFUND_NOT_VERIFIED`. A second signed-capture read under the final row lock was added and tested. payOS payout docs prove a separate payout API exists, not that this merchant has a bound, independently trusted refund record. |
| P09 ten-worker concurrency | **PASS after targeted fix** | Failure reproduced at stress run 12 before fix: DELIVERY job `SUCCEEDED`, parts `PENDING`, sends `0`. Root cause was `SKIP LOCKED` in an already leased handler claim. After fix: 100/100 stress runs, 100 supplier POSTs, 200 intercepted sends, 100 ZIPs, zero duplicate/unknown handler errors; barrier and crash matrix pass. |

Production status remains **NO-GO**. Isolated backend QA is complete for the exercised scope; it is not evidence of a real supplier purchase, bank refund, private Telegram delivery, or platform-compliant launch.

Final stable worktree: `pnpm test` **349 PASS / 0 FAIL**, `pnpm typecheck`, `pnpm lint`, `pnpm build` and `git diff --check` all exit 0. See report 05 for intermediate failures, final commands and explicit coverage gaps.

## Code changes

- `packages/fulfillment/src/index.ts`: only standalone queue scans use `SKIP LOCKED`; a handler re-claiming its own lease waits for transient row contention.
- `apps/api/src/order-resolution.ts`: final locked transaction revalidates signed payment capture, amount, currency, evidence reference/hash before `REFUNDED`.
- Regression coverage in `apps/worker/src/zip-delivery.test.ts` and `apps/api/src/order-resolution.test.ts`.
- `packages/fulfillment/src/testing.ts`: isolated fixture searches all catalog pages and fails explicitly if its product is not visible.
- `apps/worker/src/runner.test.ts`: moved the runner regression from a temporary public-schema job into `isolatedTestDatabase()`; final runner tests do not write shared application tables.

No Admin styling or provider mutation was added.

Customer refund request: **YES in isolated owned/signed-capture tests**; request is not reimbursement. Live truthful REFUNDED: **NO** without an independently trusted verifier. Actual supplier status: **NO**, local durable state only. External money/supplier/private Telegram side effects from this QA: **NO**. Browser UI exercise: **NOT_RUN in P17D**; P17C remains a separate acceptance matrix and earlier partial browser evidence is not expanded by this report.

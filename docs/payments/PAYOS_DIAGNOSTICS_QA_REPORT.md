# payOS diagnostics QA report

## Changes verified

- `packages/payos/src/p04.ts`: typed failure taxonomy, allowlisted SDK error extraction, safe provider description, live create/lookup/cancel mapping, and preserved public error stages.
- `packages/payos/src/p04.test.ts`: offline SDK business rejection, timeout, HTTP error, malformed/tampered response, webhook signature, URL/QR, and no-secret assertions.
- `packages/payments/src/index.ts`: structured create/lookup/reconcile events, masked order codes, monotonic duration, lookup `101` handling, and durable ambiguous-create behavior.
- `apps/bot/src/bot.ts`: checkout boundary events with existing correlation context and provider-neutral UI handling.
- `packages/payments/package.json` / `tsconfig.json`: explicit config telemetry workspace reference.

## Commands actually run

The following passed in this workspace:

```text
pnpm --filter @sumistore/payos test       (14 tests)
pnpm --filter @sumistore/payos typecheck
pnpm --filter @sumistore/payments test    (22 tests)
pnpm --filter @sumistore/payments typecheck
pnpm --filter @sumistore/bot test         (68 tests)
pnpm --filter @sumistore/bot typecheck
pnpm typecheck
pnpm exec eslint apps/api apps/bot apps/worker packages tests --no-error-on-unmatched-pattern
pnpm build
pnpm test                                  (workspace regression; all package suites passed)
git diff --check
pnpm exec prettier --check packages/payos/src/p04.ts packages/payos/src/p04.test.ts packages/payments/src/index.ts packages/payments/src/index.test.ts apps/bot/src/bot.ts docs/payments/*.md
```

The broader legacy `pnpm format:check` still reports pre-existing workspace-wide formatting warnings outside this change; no unrelated files were reformatted.

The payment tests use the repository's local PostgreSQL fixture and test-only provider transports. No live payOS POST, live lookup, merchant transaction, refund, cancel, or order `1000000001` probe was run.

## Privacy and idempotency evidence

The adapter never serializes the SDK exception or nested cause. Tests assert that a synthetic provider URL/token does not appear in a serialized `PayosCreateError`. Events contain masked order codes and safe descriptions only. Existing intent uniqueness, advisory locks, signed webhook verification, inbox dedupe, state guards, and `purchase:<order-id>` job dedupe remain in place; the existing timeout/reconciliation regression continues to pass.

## Remaining risk

Production HTTP/TLS behavior, merchant/environment alignment, and the exact remote state of any failed order remain unverified until an approved operator performs a read-only lookup for the recorded order. A release must review the bounded VPS log workflow and use the same merchant credentials; never enable a blind create retry or disable TLS verification.

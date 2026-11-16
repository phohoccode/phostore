# P03 CanBoSo Purchase Fulfillment QA

Provider tests use injected fake HTTP and test-only credentials. Disabled mode asserts zero requests. Tests cover request mapping/idempotency, completed delivery, paid pending, conflict handling and validation.

Existing fulfillment integration tests cover payment replay, concurrent claims, crash/lease fencing, encryption, ownership, delivery-only retry and unknown outcome safety. Migration tests use isolated local PostgreSQL schemas and apply the real migration set.

Validation results:

- `pnpm test`: PASS (all workspace suites; 0 failures).
- `pnpm typecheck`: PASS (all workspace packages/apps).
- `pnpm build`: PASS.
- `pnpm --filter @sumistore/sumistore test`: PASS (118 tests, including 21 CanBoSo provider cases).
- `pnpm --filter @sumistore/database exec tsx --test src/canboso-read-migration.test.ts`: PASS (3 tests, including 0050 control/input guards and pre-payment input rejection).
- `pnpm --filter @sumistore/worker test -- --test-name-pattern "P01 source binding"`: PASS.
- `pnpm lint`: FAIL on pre-existing repository lint findings in `packages/fulfillment/src/delivery.ts` and browser test scripts; no P03 file is among the reported findings.
- ESLint on all changed TypeScript files: PASS.

The initial full test run found one obsolete assertion that the worker registry contained SumiStore only. It was updated to assert both registered suppliers and retain the forged-claim/no-fallback safety checks. The subsequent complete run passed. Running the fulfillment package directly without the isolated runner's test environment correctly rejects synthetic fixtures; use `pnpm test` for those suites.

No real CanBoSo POST, payOS payment, production migration, deployment or push is authorized by P03.

Known limitations: idempotency retention, exact history correlation, callbacks and delayed fulfillment lookup are unverified. Manual review remains necessary. Products requiring new UI inputs remain blocked. Live purchase is NO-GO until the separate checklist is approved.

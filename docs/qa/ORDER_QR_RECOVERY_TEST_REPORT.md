# P04 order QR recovery – QA report

## Automated evidence

| Check | Result | Evidence |
| --- | --- | --- |
| Contracts typecheck/build | PASS | `pnpm --filter @sumistore/contracts build` |
| PaymentEngine typecheck | PASS | `pnpm --filter @sumistore/payments typecheck` |
| Customer package typecheck | PASS | `pnpm --filter @sumistore/customer typecheck` |
| API typecheck | PASS | `pnpm --filter @sumistore/api typecheck` |
| Admin typecheck | PASS | `pnpm --filter @sumistore/admin typecheck` |
| Customer dashboard ownership/auth tests | PASS | subtests 31–34 in `apps/api/src/customer-dashboard.test.ts` |
| Full API test command | CONDITIONAL | customer subtests passed; unrelated P05/P17 fixtures failed with `P05_FIXTURE_PRODUCTION_FORBIDDEN` |

An isolated rerun of `customer-dashboard.test.ts` also hit the existing fixture
ordering assertion where three rows share the same timestamp and the test's
expected first code is not deterministic. This is unrelated to the payment
projection and should be fixed by making the fixture timestamp/order explicit.

## Required scenario matrix

The implementation covers E1 pending QR, E2 paid, E3 expired order, E5
reconciling/unknown, E6 ownership/IDOR, E7 no-store/error envelopes, E8
redaction, and E9 refresh/polling without creation. E4 is policy N/A in this
release: expired attempts/orders are terminal (`ORDER_EXPIRED`) and
`canCreateNewAttempt=false`; no implicit renewal is performed by GET.

## Safety notes

All fixtures are synthetic. No production database migration, live environment
change, payOS create/cancel request, credential, QR, or bank payload was used.


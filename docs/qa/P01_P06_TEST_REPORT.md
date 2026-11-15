# P01–P06 test report

## Commands and results

| Command | Result | Evidence |
|---|---|---|
| `pnpm --filter @sumistore/admin typecheck` | PASS | Exit 0 after fix |
| `pnpm --filter @sumistore/admin test` | PASS | 95 tests, 0 failed |
| `pnpm --filter @sumistore/admin lint` | PASS | No ESLint warnings or errors |
| `pnpm lint` | PASS | Exit 0 |
| `pnpm build` | PASS | 37 Next routes generated; all workspace builds completed |
| `pnpm typecheck` after build | PASS | Exit 0 when run serially |
| `pnpm test` | FAIL | API worker reported 18 isolation/environment failures; do not call full suite green |
| `GET http://127.0.0.1:3000/api/ready` | PASS | 200, admin ready, P10 ZIP configured |
| `GET http://127.0.0.1:3001/health` | PASS | 200, API ok |
| Browser/CUA E2E | BLOCKED | Browser access host unavailable; no DOM/network/console screenshots |
| Production DB migration/readiness drift | NOT TESTED | No production target or migration command used |

The first baseline typecheck was also run concurrently with build and failed on missing generated `.next/types` files. A serial rerun after build passed; this race remains documented in F-004.

## Existing regression coverage observed

Repository tests cover identity linking/merge review, customer ownership/IDOR, payment idempotency and webhook replay, supplier unknown outcomes, delivery uncertainty/no resend, ZIP entitlement, admin RBAC and query validation. No live payOS, supplier purchase, production database write or Telegram delivery was performed.


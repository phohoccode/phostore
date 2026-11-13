# Admin browser QA and performance

## Automated checks

| Check | Result |
| --- | --- |
| `pnpm --filter @sumistore/admin typecheck` | Pass |
| `pnpm --filter @sumistore/admin lint` | Pass; Next.js config deprecation warning only |
| `pnpm --filter @sumistore/admin test` | 36 passed, 0 failed |
| `pnpm --filter @sumistore/admin build` | Pass; 17 routes generated |
| `git diff --check` | Pass |

The Admin suite covers BFF badge aggregation, partial/upstream failures, auth, semantic UI mappings, filter/pagination transformations, serial sync polling, backoff, unmount abort, refund/action gating and safe error mapping. Existing polling tests verify one request at a time and cancellation; the dashboard fix applies the same cancellation and stale-response boundary to order details.

## Browser matrix

| Route group | Desktop | Mobile | Network/console | Status |
| --- | --- | --- | --- | --- |
| Login and private shell | NOT VERIFIED | NOT VERIFIED | NOT VERIFIED | Browser host unavailable |
| Dashboard/orders/drawers | NOT VERIFIED | NOT VERIFIED | NOT VERIFIED | Browser host unavailable |
| Payments/fulfillment | NOT VERIFIED | NOT VERIFIED | NOT VERIFIED | Browser host unavailable |
| Products/wallet/settings | NOT VERIFIED | NOT VERIFIED | NOT VERIFIED | Browser host unavailable |

The local Admin process was already occupying port 3000 (`EADDRINUSE`), and the computer-use browser provider reported that its browser access host was unavailable. No login credentials, production endpoint, or real mutation was attempted. The existing Chrome Admin window was observed in inventory only; it was not used to claim a passing browser QA result.

## Performance evidence

The codebase provides bounded request behavior: memoized provider identity, abort-on-dependency-change, serial sync polling, badge in-flight dedupe and a 60-second wallet snapshot interval. No production p50/p95 or request-count claim is made from this isolated run. Live network counts remain **NOT VERIFIED**.

The wallet read gate adds another bound: a background snapshot cannot start while an initial/retry snapshot is in flight, and stale completions are ignored. The SHA-256 evidence control is now a shared component for both resolution forms, reducing drawer-owned code without adding requests. These changes are covered by isolated tests; browser network counts remain **NOT VERIFIED**.

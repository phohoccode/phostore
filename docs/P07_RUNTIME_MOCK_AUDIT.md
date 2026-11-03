# P07 Runtime Mock Audit

Date: 2026-11-03

## Verdict

The Codex backend runtime has no fixture catalog fallback. The Admin source tree passes its narrow test that no `mock-dashboard` import exists, but the wider source audit finds runtime simulation and fabricated operational state. Therefore “zero runtime mocks” is **not proven**.

## Findings

| Severity | File / lines | Finding | Required disposition |
|---|---|---|---|
| Critical | `apps/admin/src/lib/server/session.ts:173-180` | Caller-supplied token and any non-empty password create deterministic bearer/refresh values when Supabase is unavailable | Remove; authentication must fail closed |
| High | `apps/admin/src/lib/server/session.ts:81-86` | A configured database failure falls back to an in-memory session store | Remove for production; a session store outage must be an auth error |
| High | `apps/admin/src/lib/server/session.ts:168-169,186-208` | Missing refresh token is replaced with `rt_fallback`; membership/network failure can still establish a local role | Reject malformed provider response and fail closed |
| High | `apps/admin/src/app/api/admin/[...path]/route.ts:130-132` | `GET /catalog/sync-runs` returns a synthetic empty array instead of calling the API | Remove route or implement the real list contract |
| High | `apps/admin/src/components/AdminSidebar.tsx:33-36,193-200` | Default badges, `ONLINE` bot health and fixed `20:15` sync time are fabricated; text says Demo P01 | Bind to a real health/heartbeat DTO or show `UNKNOWN` |
| Medium | `apps/admin/src/components/WalletBalanceCard.tsx:28,64-177` | Fresh/stale/error buttons mutate local state and claim simulated Partner refresh | Remove from production view or isolate behind an explicit test-only route |
| Medium | `apps/admin/src/components/OrderDetailDrawer.tsx:34,182-227` | Simulated delivery/refund/status buttons show success without an API mutation | Disable/remove; no success toast without a durable mutation response |
| Medium | `apps/admin/src/components/PaymentDetailDrawer.tsx:40,196-206` | Simulated reconciliation button claims an action while API has no mutation | Disable/remove and show read-only TEST state |
| Medium | `apps/admin/src/components/FulfillmentDetailDrawer.tsx:50,215-272,484` | Simulated reconcile/retry controls and “Mock Fulfillment Operations” label remain in runtime | Disable/remove; no blind supplier or secret-delivery retry |
| Low | `apps/admin/src/lib/formatters.ts:264` | UNKNOWN health label includes “Demo” | Rename to truthful `Chưa xác định` |

## Test-only fixtures

`apps/admin/__tests__/fixtures/mock-dashboard.ts` contains the former `INITIAL_*` data and mock providers. The current source-import test shows no import from `apps/admin/src/**`; this is acceptable as a test fixture location. It does not excuse the independent runtime simulations above.

The following backend fixtures/adapters are test boundaries and were not observed in production imports: `packages/fulfillment/src/testing.ts`, `packages/sumistore/src/p05-demo.ts` usage, and the explicit TEST payOS adapter. Their tests require isolated local schemas or intercepted transport and preserve the live-operation gates.

## Bundle conclusion

`pnpm --filter @sumistore/admin build` completed and the source import test passed, but no generated-bundle grep or browser inspection can prove that simulated UI handlers are unreachable. Until the listed handlers are removed or isolated, the acceptance criterion remains FAIL.

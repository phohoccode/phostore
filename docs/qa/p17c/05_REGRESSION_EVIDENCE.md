# Regression evidence

## Commands and results

| Command | Result | Evidence |
|---|---|---|
| `NODE_ENV=test APP_ENV=test PAYMENT_RUNTIME_MODE=disabled PURCHASE_RUNTIME_MODE=disabled pnpm test` | **PASS** (exit 0) | Isolated workspace runner; Admin 32/32, API 56/56, Bot 45 tests plus Fulfillment 40/40, Worker 40/40 and package suites. |
| `pnpm --filter @sumistore/api exec tsx --test src/order-resolution.test.ts` with isolated flags | **PASS 8/8** | P17 install/migration, ownership, verifier, CAS, race, stock and reconciliation cases. |
| `pnpm --filter @sumistore/admin test` | **PASS 32/32** | BFF CSRF/origin/session, UI DTO rendering, null capture, provider paths and existing Admin regressions. |
| `pnpm typecheck` | **PASS** | Re-run sequentially after build so generated `.next/types` existed. |
| `pnpm lint` | **PASS** | ESLint configured source scope. |
| `pnpm build` | **PASS** | Workspace builds and Next production build completed. |
| `node --import tsx apps/admin/__tests__/p17-browser.mjs` | **PASS 4/4 actions** | Real browser; 1440px + 390px; evidence JSON/PNGs under `.qa-artifacts/sequential-route-qa/p17-admin-order-resolution/`; zero console errors. |
| `git diff --check` | **PASS** | No whitespace errors. |

The first parallel typecheck invocation raced with Next build and reported missing generated `.next/types`; this was an invocation race only. The sequential rerun passed. An earlier unconfigured focused API invocation was correctly blocked by the fixture guards; the rerun used the required isolated environment and passed.

## Database and network boundaries

Fixtures were created through the existing isolated PostgreSQL harness and legal payment/fulfillment paths. Provider adapters were intercepted at external I/O boundaries. Browser network evidence shows authenticated `/api/admin/auth/session`, `/api/admin/order-resolutions`, and related order reads; the harness recorded no console error. No live payment, supplier, refund or Telegram request was made.

## Known regression/risk

A prior run of the ten-worker P09 ZIP test intermittently observed `purchase POST=1, sends=0`, while focused reruns can pass. The latest full isolated run passed the P09 worker cases, but this historical intermittent behavior is retained as a separate delivery risk and is not certified as a production fix. It contributes to the live NO-GO decision.

## Gaps

Browser cases requiring role changes, fault injection, aged timestamps, idle timing, real provider verification, official supplier lookup, private Telegram delivery and production migration remain NOT_RUN or UNVERIFIED. Passing isolated tests do not convert those gaps into live evidence.

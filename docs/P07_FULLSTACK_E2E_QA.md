# P07 full-stack E2E QA

Audit date: 2026-11-04. This report distinguishes checks that ran from checks blocked by external approval or browser access.

| Check | Command/evidence | Result |
|---|---|---|
| Config safety | `pnpm config:check` | PASS: no secret values printed; DB/Auth/provider/gates classified |
| TypeScript | `pnpm typecheck` | PASS for workspace source |
| Workspace tests | `pnpm test` | PASS: all workspace test projects, including Admin 25/25 |
| Backend build | `pnpm --filter '!@sumistore/admin' -r --if-present build` | PASS |
| Full workspace build | `pnpm build` | PASS: all workspace packages and Admin Next prerender completed successfully |
| Lint/format | `pnpm lint`, `pnpm format:check` | PASS |
| Local DB target | `pnpm db:where` | PASS: loopback Docker Postgres and local migrations identified |
| API health | `GET http://127.0.0.1:3001/health` | PASS, HTTP 200 |
| API readiness | `GET http://127.0.0.1:3001/ready` | PASS, HTTP 200/database available |
| Anonymous API protection | unauthenticated GETs for orders/settings/catalog/wallet/sync | PASS: HTTP 401 |
| Admin contract regression | `pnpm --filter @sumistore/admin test` | PASS: 25 tests, including payment `CANCELED`, fulfillment `READY_TO_DELIVER`, and summary/metrics error propagation |
| Sync safety gate | POST sync without an approved provider operation | PASS: safety contract is 503 `SUPPLIER_CONFIG_OR_CONSENT_MISSING` when sync is unavailable; no fake 200 |
| Admin dev/BFF smoke | restart `pnpm dev:admin`; `GET /login`, `GET /api/admin/auth/session`, `GET /api/admin/orders` | PASS: login 200, session 200 unauthenticated, protected route 401; stale `./192.js` bundle disappeared after clean restart |
| Authenticated Admin browser flow | real Supabase session through Next BFF | BLOCKED/NOT_RUN: browser access host unavailable in this session |
| Supplier read-only GET diagnostic | `pnpm live:read-only -- --live-read-only` | PASS: products/categories/balance/orders returned provider `ok` (counts were unavailable in the observed envelope); no payload/key was printed |
| PayOS live, purchase, delivery, refund, Telegram live | external side effects | BLOCKED by policy; not attempted |

The local backend, database, Admin build, BFF smoke and supplier read-only diagnostic gates are green. Full browser authenticated E2E remains unverified because browser access was unavailable; purchase/payment/delivery/broadcast side effects were not attempted. No synthetic rows, fake health, token bypass or remote migration was used to improve the result.

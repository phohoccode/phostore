# Performance QA — incomplete audit

Environment: Windows, Node 22.13.1, pnpm 10.34.5, real Docker PostgreSQL with a new
isolated schema per integration test. Runtime provider requests are disabled for
benchmarks; test transports/fixtures never create live payments or purchases.

| Command                                                                                                  | Observed result                                                                                                                                                                                 |
| -------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm --filter @sumistore/customer test`                                                                 | 12/12 PASS (checkout/lock/privacy regressions, previous audit step).                                                                                                                            |
| `pnpm --filter @sumistore/catalog test`                                                                  | 26/26 PASS, including shutdown during a real PostgreSQL row-lock wait, per-page progress lock timeout, rollback transport failure, advisory cleanup, decreasing deadlines, ambiguous commit, missing/shrink and PRODUCT/BALANCE. |
| `pnpm --filter @sumistore/bot test`                                                                      | 60/60 PASS, including real polling loop + PostgreSQL, payment-maintenance concurrency/shutdown/failure isolation, fixture QR/idempotency/ownership, correlated checkout/QR/render/photo phases and Telegram failure behavior. |
| `pnpm --filter @sumistore/worker test`                                                                   | 47/47 PASS, including scheduler, durable catalog jobs, heartbeat, fulfillment/recovery/ZIP regression.                                                                                          |
| `pnpm --filter @sumistore/admin test`                                                                    | 6/6 PASS (new polling helper).                                                                                                                                                                  |
| `pnpm --filter @sumistore/api test` without isolated ENV                                                 | 13 tests fail closed with `ISOLATED_TEST_REQUIRED`; this is a harness precondition, not a production result.                                                                                    |
| API tests with `NODE_ENV=test APP_ENV=test PURCHASE_RUNTIME_MODE=disabled PAYMENT_RUNTIME_MODE=disabled` | 61/61 PASS, including request duration/correlation/redaction test.                                                                                                                              |
| `pnpm typecheck`                                                                                         | PASS across workspace after current changes.                                                                                                                                                    |
| `pnpm lint`                                                                                              | PASS after current changes.                                                                                                                                                                     |
| `pnpm --filter @sumistore/admin exec tsc --noEmit`                                                       | PASS.                                                                                                                                                                                           |
| `pnpm exec prettier --write` on added/changed audit source                                               | PASS; the initial benchmark formatting warning was corrected.                                                                                                                                   |
| Local representative read benchmark `--samples=30 --rtt=0/10`                                            | PASS; raw before/final-after evidence in this directory. See BASELINE for scope.                                                                                                                |
| Fresh legacy/current catalog benchmark `CATALOG_BENCHMARK_RTT_MS=0/10`                                   | 4/4 SUCCEEDED, exact 527 inserts / 111 categories / six pages. Legacy: 1,711 SQL calls, 1,278 ms local / 26,650 ms with 10 ms/query. Current: 41 calls, 182 ms local / 754 ms with 10 ms/query. |
| `docker build --target api -t sumistore-performance-api:local .`                                         | PASS; local image ID recorded, no service started.                                                                                                                                              |
| `docker build --target bot -t sumistore-performance-bot:local .`                                         | PASS after payment-maintenance scheduling changes; manifest `8e763dd9d30c402f5a4c6d8dca06453728ad9a1c2dacdb8dc80368de3c3c8c54`, no service started. |
| Current production targets `docker build --target {api,admin,bot,worker}`                                               | PASS; current images built from this worktree and `node deploy/inspect-images.mjs --release=current --prefix=sumistore-performance` verified non-root `app` user, Node entrypoints and migrations for all four images. No image was started with application networking. |
| `pnpm test`                                                                                              | PASS after waiting for the local PostgreSQL healthcheck; the isolated run includes database 12, supplier 28, payOS 12, Admin-server 16, Bot 60, API 61, Worker 47, Catalog 26, Customer 12 and Admin polling 6 tests, plus security/config/payment/fulfillment packages. |
| `node tests/performance/benchmark.mjs --label=bot-current --samples=30 --rtt=0/10 --bot=true`            | PASS; real grammY handlers with isolated Telegram transport. No-delay `/start` first-send p95 4.9 ms; +10 ms DB-call delay/+25 ms Telegram-call delay yielded 33.8 ms. Callback ACK p95 stayed 31.6–32.0 ms before catalog reads. |
| `node tests/performance/sql-inventory.mjs`                                                                | PASS; scanned 176 non-test TypeScript files, 436 `.query` sites and 21 `.connect` sites across 38 files. Lexical loop hints are review metadata, not runtime N+1 proof. |
| Historical Bot benchmark on clean `a160235` with the same fixture (`bot-legacy-a160235-rtt0/rtt10`)       | PASS; current versus legacy first-send p95 improved `/start` 10.87→4.94 ms, categories 88.05→17.55 ms, products 82.80→16.20 ms and pagination 103.57→16.02 ms. Under synthetic +10 ms DB/+25 ms Telegram delay, catalog callbacks were 125.4–125.9 ms current versus 155.5–188.8 ms legacy. Raw JSON is in `docs/performance/evidence/`. |
| `node tests/performance/index-benchmark.mjs`                                                              | PASS on isolated local PostgreSQL: 10,527 audit rows / 527 qualifying; 100-row write p95 2.26 ms without index vs 2.58 ms with index, 5.66 ms local index build. This is not a production migration estimate. |

Remaining before final acceptance: production/VPS/Supabase/Telegram latency,
private shared-proxy merge, migration apply/rollback and live smoke checks.
Local correlation, DB/upstream/send metrics, browser polling/auth checks and
regression/build verification are recorded below. Local passes do not prove
production region/network performance.

The first workspace rerun during the deadline follow-up failed in the new budget
test because its SQL function delimiter had been corrupted while restoring file
formatting. The delimiter was corrected; the catalog suite then passed 26/26 and
the subsequent `pnpm test` completed with exit code 0. This was a test fixture
failure, not a production observation. See `ACCEPTANCE.md` for the remaining
requirement-by-requirement gaps.

After the Bot phase telemetry changes, `pnpm test`, `pnpm typecheck`, and
`pnpm lint` were rerun and all completed with exit code 0. Bot now has 57 passing
tests, including concurrent correlation isolation and ACK-before-slow-read.
`docker build --target bot -t sumistore-performance-bot:local .` also completed
with exit code 0; the updated API image build passed earlier in this follow-up.
These local images were not deployed or started against live providers.

The payment-phase follow-up adds isolated regression tests and was run
separately with `pnpm --filter @sumistore/bot typecheck`, `pnpm --filter
@sumistore/bot lint`, and `pnpm --filter @sumistore/bot test`: all passed. The
Bot suite now reports 60/60. The tests exercise checkout, QR retrieval, QR PNG
rendering, failed photo delivery with the existing safe fallback, explicit QR
resend, status and cancellation callbacks. It verifies shared correlation IDs,
failed/successful send outcomes, no duplicate provider checkout, and redacted
logs. Workspace `pnpm typecheck` and `pnpm lint` were then rerun and both passed.
The earlier Docker build was tied to that source state. A subsequent fresh Bot
image build after the maintenance scheduling fix passed; its manifest is recorded
in the command table above. No image was deployed or started against providers.

The dedicated `ADMIN_BUILD_DIR=.next-performance` production Admin build passed.
The standalone server was then started directly from its isolated artifact and
`tests/performance/admin-browser.mjs` passed all three fixture scenarios:
serial polling (`maxPollInFlight=1`), terminal stop, unmount abort, one session
request for each auth scenario, and no login loop. Google Fonts were intercepted
with an empty test response. The fixtures are test-only and do not establish
live BFF/Auth/Supabase latency.

The new PostgreSQL shutdown test first observes a real blocked backend via
`pg_blocking_pids`, then requests shutdown. The run finishes FAILED with
`DB_LOCK_TIMEOUT`, preserves the previous committed category, writes no product,
and releases the catalog advisory lock while the independent blocker is still
alive. This proves finite cleanup under the configured one-second test deadline;
it does not establish instantaneous query cancellation on shutdown.

The Bot polling loop now starts at most one payment-maintenance pass alongside
`getUpdates`; a blocked expiry/notification pass no longer delays customer
updates. Shutdown waits for that pass before releasing the advisory consumer
lock. The isolated polling test confirms `/start` delivery during a held
maintenance call and safe lock reacquisition. This changes scheduling only;
maintenance writes, notification ordering and payment idempotency remain
unchanged.

Before the scheduling fix, the targeted held-maintenance regression failed with
no `/start` delivery in its one-second observation window. After the fix it
passed, and the complete Bot suite passed 60/60. A second test confirms repeated
maintenance failures are logged with only `PAYMENT_MAINTENANCE_FAILED`, never the
raw error, while five Telegram polling turns continue. Bot typecheck/lint also
passed after the scheduling change. The earlier successful workspace run includes
the preceding 58-test Bot state; it must not be described as testing these two
new cases. No real Telegram/payOS requests were sent.

## Latest telemetry and Compose checks

- `node tests/deploy/env-runtime.mjs`: PASS, 3 isolated Compose renders and 291 assertions; all 71 interpolation variables are represented in `.env.production.example`, required supplier/payOS/catalog mappings reach their consumers, and the four Supabase CA mounts remain read-only. No container or provider was started.
- `pnpm --filter @sumistore/database exec tsx --test src/telemetry.test.ts`: 3/3 PASS on isolated PostgreSQL, including callback errors, streaming bypass, concurrent traces, pool wait, acquire timeout and statement timeout.
- `pnpm --filter @sumistore/sumistore test`: 28/28 PASS; `pnpm --filter @sumistore/payos test`: 12/12 PASS; `pnpm --filter @sumistore/admin-server test`: 16/16 PASS. Supplier/payOS/BFF phase tests use isolated transports and redacted summaries.

The final workspace rerun after shared telemetry and the Compose audit completed with exit code 0: `pnpm typecheck`, `pnpm lint`, and `pnpm test`. The full isolated run included 12 database tests (including 3 telemetry tests), 28 supplier tests, 12 payOS tests, 16 Admin-server tests, 60 Bot tests, 61 API tests, 47 Worker tests, 26 Catalog tests and 6 Admin polling tests. Production Docker builds for API, Bot and Worker also completed successfully; no image was started.
For the latest full rerun, the local `compose.yml` PostgreSQL service was started,
waited until its Docker healthcheck reported `healthy`, and stopped in a `finally`
block after the run. This avoids treating PostgreSQL startup state `57P03` as a
code failure. No production database or provider was contacted.
- `node tests/performance/admin-browser.mjs` against the built standalone Next server: PASS; three rendered scenarios, one session request per scenario, serial catalog polling (`maxPollInFlight=1`), terminal stop and unmount abort. Google Fonts were intercepted with an empty fixture response; no external request was allowed.

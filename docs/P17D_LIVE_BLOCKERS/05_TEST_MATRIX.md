# P17D test matrix

| Area | Result | Command / evidence |
|---|---|---|
| SumiStore normalization, bounded GETs and no unsafe retry | PASS (isolated) | `pnpm --filter @sumistore/sumistore test`: 27/27 |
| P17 API/refund ownership, CAS, DB guards | PASS (isolated) | API full suite 58/58; focused P17 suite 8/8 plus P17D verifier/race regressions |
| P08/P09 worker and ZIP suite | PASS (isolated) | `pnpm --filter @sumistore/worker test`: 42/42 |
| P09 ten-worker stress | PASS (isolated) | `P17D_STRESS_RUNS=100`; 100/100, 1 POST and 2 sends per fixture |
| Lock contention regression | PASS (isolated) | `P17D already leased...`; purchase + two delivery claims waited |
| Crash/lease/partial matrix | PASS (isolated) | `P17D ten-worker ZIP crash/unknown...`; see evidence |
| Real SumiStore status lookup | NOT_RUN / UNVERIFIED | No exact documented Partner endpoint/semantics; no guessed GET |
| Real bank/provider refund | NOT_RUN / BLOCKED | No configured verifier or approved payout call |
| Real Telegram customer delivery | NOT_RUN | Intercepted transport only |
| Browser/Admin visual E2E | NOT_RUN in P17D | Owned by separate P17C/Gemini browser scope; no UI redesign here |
| Production DB/config/deploy | NOT_RUN | Prohibited by task safety gates |

Repository-wide checks: `pnpm lint` PASS. Backend `pnpm typecheck` (API/worker/fulfillment) PASS. Root `pnpm test` reached 43 Admin passes but 5 new Antigravity drawer-skeleton tests failed; root `pnpm typecheck` has the same concurrent Admin fixture type mismatch. The first root build overlapped the active UI work and failed while Next could not collect customer API pages; a sequential isolated build with `ADMIN_BUILD_DIR=.next-p17d-qa` passed and emitted all customer/Admin routes. These are recorded in `evidence/pnpm-test.txt`, `evidence/typecheck.txt`, `evidence/build.txt`, and `evidence/build-isolated-output.txt`.

Those failures are **historical intermediate results**. After Antigravity's completed/success signal, the final `pnpm test` exited 0 with **349 pass, 0 fail, 0 skipped**, and final `pnpm typecheck` / `pnpm lint` exited 0. No Admin source/test repair was made by P17D. The first build's ENOENT mechanism was not traced, so no specific application defect is inferred from it. Final command results supersede only the acceptance verdict, never erase the failed logs.

Final root `pnpm build` and `git diff --check` also exited 0. The final build used the normal output configuration after the UI run completed; the separate output-directory build was only an intermediate diagnostic. Exit codes are in `evidence/final-command-exits.json` (the test exit is recorded below and in its terminal completion; that JSON covers the subsequent sequential checks).

| Final package suite | Pass |
|---|---:|
| config / security | 10 / 3 |
| admin-server / database / payOS / SumiStore | 15 / 8 / 10 / 27 |
| catalog / customer / payments / fulfillment | 14 / 10 / 19 / 40 |
| Bot / Admin / API / Worker | 45 / 48 / 58 / 42 |
| Total | **349** |

Contracts/shared report no test files (exit 0), not invented test passes.

## Scenario coverage and limitations

| Scenario | Result | Actual evidence / limit |
|---|---|---|
| Signed webhook replay, wrong amount/currency/link/reference, 20 racing captures | PASS_ISOLATED | `packages/payments/src/index.test.ts`; one capture/job; no supplier side effect |
| Purchase success 201 + observed 200 shapes, wrong ref/SKU/qty/cost, malformed/partial/oversized responses | PASS_ISOLATED | SumiStore suite + `apps/worker/src/fulfillment-runtime.test.ts` and ZIP suite; ambiguous results never re-POST |
| Product GET 401/403/429/5xx/timeout/schema/redirect/size limits | PASS_ISOLATED | `packages/sumistore/src/schema.test.ts`, `index.test.ts`; read-only contract, no order-status claim |
| Exact order-status GET 404/401/429/5xx and no-debit definitive purchase failures | BLOCKED | No verified Partner lookup/no-debit semantics; fake TEST provider definitive-failure cases are not LIVE contract proof |
| Crash after supplier side effect before fulfillment commit | PASS_ISOLATED | Existing P08 worker test retains encrypted evidence, restart does not POST; ten-worker combined DB-insert-failure case not separately run |
| Ten-worker success and dispatch row contention | PASS_ISOLATED | 100-run stress + deterministic lock barrier; before state in `before-fix-observations.json` |
| ZIP partial packaging / immutable metadata / migration / restart | PASS_ISOLATED | Full worker + fulfillment suites; malformed supplier result never sends a partial ZIP |
| ZIP 429/403/400 / timeout / wrong/missing ACK / lease loss / DB failure after ACK | PASS_ISOLATED | ZIP suite; ten-worker timeout/lease/commit/partial matrix; no unknown resend |
| Refund-first vs delivery-first and late ZIP ACK | PASS_ISOLATED | P17D API test holds actual transport ACK; pending fence blocks purchase; active/late delivery cannot coexist with accepted pending refund |
| Null or false verification, amount/currency/reference/hash/actor/date mismatch, lost capture during verification | PASS_ISOLATED | `refund-verifier-regression` and final API suite; no verified audit/state mutation on mismatch |
| Concurrent final Owner actions and replay | PASS_ISOLATED | P17D refund/delivery test; one final revision and one verified audit event |
| Wrong customer order, unsigned capture, malicious body, admin/anonymous action | PASS_ISOLATED | P17/customer/Bot/API + Admin BFF/CSRF tests; runtime authority is server-owned |
| Actual payout wrong-account/order/reuse/expired settlement validation | BLOCKED | No real verifier; interface gaps documented in report 03; default runtime always refuses REFUNDED |
| P16 stock freshness/zero/quantity/unknown, P16B notices and restart | PASS_ISOLATED | Availability/payments/recovery suites; 45-second cache is not reservation |
| 24h overdue exclusion for delivered/refunded | PASS_ISOLATED | Aged fixtures inserted before processing; immutable paid timestamps never rewritten |
| P10/Bot live private send, production browser, bank/supplier E2E | NOT_RUN | Explicit live side-effect prohibition; no mock result claimed as provider proof |

## Exact command envelope

```powershell
$env:NODE_ENV='test'
$env:APP_ENV='test'
$env:PAYMENT_RUNTIME_MODE='disabled'
$env:PURCHASE_RUNTIME_MODE='disabled'
pnpm test
pnpm typecheck
pnpm lint
pnpm build
git diff --check
```

Commands are local, with no root `pnpm dev` / Bot / Worker startup. LIVE-path fixtures temporarily select LIVE **inside their isolated test process** only after installing intercepted transports; unknown outbound destinations throw. Earlier existing `runner.test.ts` used a temporary public-schema synthetic job; P17D migrated it to an isolated schema before the final regression.

Focused suites use `NODE_ENV=test`, `APP_ENV=test`, disabled payment/purchase runtime flags, isolated PostgreSQL schemas, and intercepted external transports. No fixture is imported by production entry points.

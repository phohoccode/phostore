# P05 QA report

Date: 2026-11-03 (Asia/Saigon). P05 TEST implementation and P01-P04 backend regression verified. No supplier POST, real monetary action or real Telegram fulfillment was run. Codex did not edit, format, generate, lint-fix or build `apps/admin/**`; existing Gemini changes remain in the worktree. `.env` was not modified.

## Final command evidence

Commands ran from `E:\phohoccodeshop_bot`, Node 22 / pnpm 10.34.5, with explicit Compose loopback `LOCAL_DATABASE_URL` on port 54329. No remote migration was run. Database tests create/drop random isolated schemas and do not load `.env`.

| Check | Result / exit | Command/evidence |
|---|---|---|
| Frozen install | PASS (0) | `pnpm install --frozen-lockfile --ignore-scripts`; lockfile up to date, no lifecycle scripts run |
| Partner documentation | PASS (HTTP 200) | Public GET `https://sumistore.me/api/tele-guide`; Partner header/body and documented 201 shape rechecked, no purchase |
| Local migration | PASS (0) | `pnpm db:migrate`; 0001-0007 already applied with matching checksums; isolated schemas apply all migrations from scratch |
| Backend typecheck | PASS (0) | `pnpm -r --filter '!@sumistore/admin' typecheck` |
| Backend build | PASS (0) | `pnpm -r --filter '!@sumistore/admin' build` |
| Lint | PASS (0) | `pnpm lint` |
| Format | PASS (0) | `pnpm format:check` |
| Full regression | PASS (0) | `pnpm -r --filter '!@sumistore/admin' test`; **128 passed, 0 failed** |
| API HTTP smoke | PASS (0) | `pnpm test:smoke`; seven checks: health/ready=200, five anonymous admin paths=401 |
| Persistent customer read model | PASS (0) | `pnpm test:p03:local`; 505 products, 0 published/customer-visible, 0 upstream calls, 0 writes |
| P05 local demo | PASS (0) | `pnpm demo:p05 -- --synthetic`; one fake purchase, one intercepted delivery, zero provider HTTP attempts, encrypted=true, nonce/tag=12/16 bytes, DELIVERED/TEST safe DTO |
| Persistent DB inspection | PASS (0) | Local psql: orders, supplier_purchases, fulfillments, synthetic authorizations and reconciliation cases all zero; RLS enabled on seven purchase/fulfillment/attempt/audit/case tables |
| Whitespace | PASS (0) | `git diff --check` |

Full output is retained locally in ignored `p05-regression.log`; final demo output is in ignored `p05-demo.log`. Counts: config 7, security 3, database 6, supplier 19, catalog 11, customer 8, payments 12, payOS 7, fulfillment 16, API 15, bot 22, worker 2 = **128**. Contracts/shared report no test files and are excluded. The existing dependency punycode warning does not fail the commands.

Initial verification found an assertion incorrectly requiring a successful purchase in the attention queue. It now proves success is absent and rejected payments are present. Health counters now count actual queued jobs, with a regression for permanently failed delivery. Partner normalization additionally rejects contradictory/partial raw versus structured credentials. A build/format invocation raced the frozen install rewriting Windows command shims; both commands were rerun after installation and exited 0. Final full regression followed the last code changes.

## P05 acceptance matrix

All PASS results below are local/synthetic evidence, as required by P05; they do not claim a live provider sandbox, supplier debit or Telegram delivery.

| ID | Result | Authoritative coverage |
|---|---|---|
| T01 | PASS | SDK-verified receipt, explicit fixture row, durable PAID and catalog guards; PENDING/REVIEW/EXPIRED/unverified receipts yield no provider call |
| T02 | PASS | Twenty signed webhook replays preserve one PURCHASE job, one purchase row and one provider call; P04 payment replay suite also passes |
| T03 | PASS | Ten concurrent claimers, one winner; concurrent dispatch CAS calls provider once; expired token rejects stale completion |
| T04 | PASS | Matching 201 creates owner-bound AES-GCM ciphertext with 12-byte nonce/16-byte tag; READY_TO_DELIVER before dispatch |
| T05 | PASS | Malformed, missing/partial items, wrong ref/product/quantity/cost, conflicting representations and unsafe content enter review without entitlement/delivery |
| T06 | PASS | Commit-then-socket-loss/timeout/5xx produce RECONCILING and one call; further ticks never POST again; history lookup explicitly NOT_SUPPORTED |
| T07 | PASS | Deterministic fake 401/403/429/insufficient-balance/out-of-stock become PURCHASE_FAILED, no delivery; live failure guarantees remain unverified |
| T08 | PASS | Trigger-injected failure after fake external commit rolls back entitlement; restart/lease recovery fences prior attempt without another provider call |
| T09 | PASS | Separate intercepted private delivery reaches DELIVERED; repeat ticks create no second send; owner sees DELIVERED |
| T10 | PASS | Blocked/missing user fail; 429 known-non-delivery retry has bounded Retry-After/attempts; timeout/crash become UNCERTAIN; generic recovery cannot requeue a P05 secret send |
| T11 | PASS | Owner/AAD and forged-claim checks; customer A/B isolation; bot regression enforces from.id, HMAC callbacks, group privacy and rate limits |
| T12 | PASS | List/detail/health/metrics/customer DTO sentinel checks, literal-text formatter and supplier metadata stripping; API log/body/header redaction and bot callback regression |
| T13 | PASS | Anonymous/forged-header denial, inherited Supabase verifier + active DB OWNER/ADMIN regression; absent mutation/stale-version attempts return 404; version/price/cost/stock/refund guards deny purchase |
| T14 | PASS | AES-GCM roundtrip, fresh IV, wrong-owner/tampered tag/version rejection and re-encryption under new key-version metadata |
| T15 | PASS | Fetch spy sees zero calls through full test flow; real adapter rejects before dispatch; explicit fake/intercepted class checks and production/live flags cannot activate workflow |
| T16 | PASS | Production/live env combinations fail with PLATFORM_COMPLIANCE_BLOCKED; no single flag opens purchase; config/payment policy regression remains green |
| T17 | PASS | 0001-0007 applied in isolated loopback schemas; persistent schema rejected by fixture/engine; local checksum migration, HTTP smoke and demo pass |

Sources: `packages/fulfillment/src/index.test.ts`, `packages/sumistore/src/purchase.test.ts`, `apps/api/src/fulfillment.test.ts`, plus existing database/security/config/payment/payOS/customer/bot/API suites. RLS is tested as metadata and with an explicitly granted non-backend role seeing zero rows.

## Requirement and artifact audit

| Requirement | Evidence / final state |
|---|---|
| Preserve P00-P04 and ownership | Additive migration, unchanged QR architecture, prior suites pass; no admin edits/build or P06 work by Codex |
| P04 and supplier audit | `P05_SUPPLIER_PURCHASE_AUDIT.md`: exact producer/transaction/locks/DTO and documented versus unverified Partner semantics; live NO_GO |
| Durable domain/queue/constraints | Migration 0007 extends existing tables; unique order/ref/attempt/job constraints reused; snapshot/state/RLS/audit guards; short transactions and lease/CAS recovery |
| Audited eligibility gate | `TestFulfillmentEngine.canStartPurchase`: signed inbox + matching payment/order/owner/currency/amount, no refund/review/prior purchase, current immutable catalog guards, isolated authorization and runtime policy |
| Real adapter and deterministic fake | `packages/sumistore/src/purchase.ts`: allowlisted Partner header/body, redirect denial, timeout/body/schema bounds, no retry; unconditional gate/private dispatch; deterministic failure scenarios |
| Safe normalized/encrypted fulfillment | Final allowlist, raw/structured consistency, no credential repair, AES-GCM/AAD/key version; no plaintext in API/audit; retention/key/backup limitations documented |
| Independent private delivery | Separate DELIVERY job/attempt, immutable owner, dispatch CAS, retry only after known non-delivery, uncertain-send recovery; no secret redisplay/redelivery endpoint |
| Admin contract | Shared types and five authenticated GET endpoints, exact enums/nullability/errors/pagination/P04 mapping; no mutation/decrypt/force-paid/refund endpoint |
| Deliverables | Migration 0007, fulfillment/provider/worker/API/contracts/tests, safe `.env.example`, seven P05 documents, updated `docs/PLAN.md` and `docs/TASKS.md` |
| Local demo and workspace changes | `P05_HANDOFF.md`: PowerShell setup/demo/expected output, manifest/project-reference/root lockfile changes for Gemini rebase |

## Not run and live release gates

Real SumiStore POST/history credential import, payment/settlement, Telegram secret delivery, refunds, remote Supabase migration, deployment and production polling were NOT RUN. Reseller rights, supplier idempotency/exact lookup/history completeness, commercial policy and settlement guarantees remain explicit future release gates outside the P05 TEST definition of done. Normal worker startup has no live purchase handler. Commercial sales remain NO_GO.

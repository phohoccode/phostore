# Bot purchase QA results — 2026-11-12

## Safety boundary

All automated checks used isolated PostgreSQL schemas. Supplier, payOS and Telegram transports were intercepted in tests. The combined evidence file [`evidence/purchase-e2e.json`](evidence/purchase-e2e.json) contains only counts, timings and booleans; it contains no credentials or product payloads. No real payment, supplier purchase, customer message, persistent DB write, deployment or secret change was performed.

## Final commands

| Command                                                                            | Result                                                                                                                                                                                         |
| ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm typecheck`                                                                   | PASS — all 16 applicable workspace projects                                                                                                                                                    |
| `pnpm lint`                                                                        | PASS                                                                                                                                                                                           |
| `pnpm test`                                                                        | PASS — config 12, security 5, admin-server 16, payOS 18, supplier 31, database 19, catalog 26, customer 12, payments 59, fulfillment 45, bot 71, admin 18, API 68, worker 49 (449 tests total) |
| `pnpm --filter @sumistore/sumistore test`                                          | PASS 31/31                                                                                                                                                                                     |
| `pnpm --filter @sumistore/payments test`                                           | PASS 59/59, including injected allocator `42883` diagnostics                                                                                                                                   |
| `pnpm --filter @sumistore/worker test`                                             | PASS 49/49                                                                                                                                                                                     |
| `node tests/audits/purchase-e2e.mjs`                                               | PASS 12 cases (6 shapes × 2 repeats); external network calls 0                                                                                                                                 |
| `node tests/performance/benchmark.mjs --label=purchase-audit --samples=30 --rtt=0` | PASS local isolated benchmark; providers not contacted                                                                                                                                         |
| `pnpm exec tsx scripts/purchase-audit-read-only.mts`                               | PASS read-only probe against configured local `.env` target                                                                                                                                    |
| Production read-only probe with `.env.production` + repository CA                  | TLS PASS; schema findings below; no write                                                                                                                                                      |
| `node deploy/runtime-db-audit.mjs --service=configured-reference`                  | PASS read-only; native Supabase ledger found, application ledger absent, native SQL evidence requires review                                                                                   |
| `node --test tests/deploy/native-ledger.test.mjs tests/deploy/operator.test.mjs`   | PASS 17/17; native-ledger refusal, exact applied-prefix adoption, locked revalidation, rollback and migration planner safety                                                                   |

`pnpm test` runs through `scripts/test-isolated.mjs`, which sets `NODE_ENV=test`, `APP_ENV=test`, `PURCHASE_RUNTIME_MODE=disabled` and `PAYMENT_RUNTIME_MODE=disabled` for package suites. The combined audit intentionally sets only its isolated process to LIVE adapter contracts while intercepting every external request.

For repeatable standalone audit/benchmark commands in PowerShell, first run `pnpm typecheck` to build referenced packages, then set `$env:NODE_ENV='test'; $env:APP_ENV='test'`. Database test helpers reject non-local targets and create/drop only their own isolated schemas. The combined probe additionally asserts those environment guards before opening a DB.

## Before/after regression measurements

| Probe                                    | Before                                                 | After                                                                          |
| ---------------------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------ |
| Lone UTF-16 surrogate                    | Incorrectly CONFIRMED; encoding could substitute bytes | AMBIGUOUS; valid Unicode/CRLF exact                                            |
| Application-only extension search path   | Allocator SQLSTATE 42883                               | 1,000 unique JS-safe codes; wrong merchant rejected                            |
| Retained old evidence key                | Recovery ineligible                                    | Preview eligible; execute stores current key; all retained fingerprints fenced |
| Canonical escrow after packaging failure | Wrong envelope parser prevented recovery               | Internal marker selects strict canonical parser; real packaging error retained |
| Admin failure diagnostic                 | No SQLSTATE event                                      | Two sanitized admin.read.failed records for orders/overview                    |
| Checkout failing allocator               | No structured DB event at transaction boundary         | 42883 + correlation + dbQueryFailed=1; orders rolled back, payOS calls=0       |

No before/after production latency experiment was authorized; performance results below are baselines only.

## Combined E2E evidence

The probe drives actual grammY handlers for product/quantity/checkout, a real PaymentEngine and API `/webhooks/payos`, bad-signature rejection, three duplicate signed webhooks, real worker lease/fulfillment code and a Telegram HTTP interceptor. It decrypts the persisted owner-bound bundle and compares every message/document with expected fixture bytes. It asserts one payOS call, one supplier POST, exact part count, final `PAID/PURCHASED/DELIVERED`, owner-only history, no new POST/send after recovery, and no network calls. Scenarios: plain text, account/2FA, JSON object text, JSON array text, multiline CRLF/Unicode, mixed five-item bundle; each repeated twice. Individual measured run values are in the JSON artifact; the artificial transport delay was 5 ms per external call. These are isolated measurements, not live SLOs.

Representative aggregate from the artifact: payment engine 31 DB queries and bot checkout 37 DB queries per checkout; payOS fake transport 7.85–19.94 ms; supplier fake 5.51–17.84 ms; Telegram fake send 6.80–19.92 ms, webhook-to-supplier 58.75–131.08 ms, webhook-to-delivery 158.82–529.21 ms. Values include local Docker and test setup, and must not be compared to production latency.

## Required D2 matrix

|   # | Scenario                                               | Result / evidence                                                                                                       |
| --: | ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
|   1 | Happy path one plain item                              | PASS combined E2E; exact persisted and delivered fixture                                                                |
|   2 | JSON object and array                                  | PASS combined E2E; object historical evidence, array implementation-only live status                                    |
|   3 | N credentials / quantity >1 / partial                  | PASS quantities 1/2/3/5/10 and mixed five-item; partial is held for review                                              |
|   4 | Key/license multiline/delimiters/special chars         | PASS parser/renderer and combined literal-text fixture; unsafe controls rejected                                        |
|   5 | File/binary/link                                       | N/A/UNSUPPORTED until verified Partner contract/sample; generated TXT/JSON/ZIP is text presentation                     |
|   6 | Unknown/malformed/empty                                | PASS negative suites; no `DELIVERED` or success message                                                                 |
|   7 | Async pending then fulfilled                           | UNKNOWN; Partner v1 polling/lookup contract not verified; no fabricated support                                         |
|   8 | Supplier timeout                                       | PASS bounded ambiguous/reconciliation; no second POST                                                                   |
|   9 | Worker crash after purchase / before send              | PASS STARTED/evidence escrow/recovery tests; provider idempotency gap remains manual review                             |
|  10 | Telegram 403/429/timeout/partial                       | PASS transport/worker suites; 429 only same known-not-sent part, uncertain ACK fenced                                   |
|  11 | Duplicate/out-of-order webhooks, rapid clicks, workers | PASS payment 59, bot 71, worker 49                                                                                      |
|  12 | payOS 231/expired/ambiguous                            | PASS fail-closed/reconcile; no replacement without terminal collision proof                                             |
|  13 | DB function/permissions/schema drift                   | PASS isolated 42883 rollback/logging and allocator search-path 1,000-code probe; persistent DB still drifted            |
|  14 | Refund/cancel/purchase races                           | PASS payment race/cancel suites; owner and terminal-state guards                                                        |
|  15 | History/re-deliver                                     | PASS owner-bound read/recovery; no supplier POST in recovery                                                            |
|  16 | Admin overview/orders/fulfillment diagnostics          | Isolated API/admin diagnostics PASS; configured persistent Admin orders/overview fail `42703` until migration readiness |

## Read-only configured DB evidence

| Target fingerprint | Kind / migration ledger                                                               | Observed state                                                                                                                                                                                                                                  | Verdict                                                        |
| ------------------ | ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `7af604505c3e96ba` | local Docker, through 0033; allocator exists but sequence-based (`uses_crypto=false`) | 6 PAID/PURCHASED/DELIVERED, 2 canceled, 24 expired, 1 pending; 8 SENT parts; 6 encrypted evidence samples (3 `DATA_ENVELOPE`, 3 historical canonical unclassified; 3 normalize ambiguous); Admin orders/overview `42703`                        | **NO-GO** until forward migrations and Admin probes pass       |
| `41d18091a392ff88` | Supabase TLS with repository CA, through 0031                                         | Allocator not resolvable on configured search path; authority table `present=false`; missing `attempt_no`, `superseded_by`, `cancellation_state`, `orders.canceled_at`; 2 expired LIVE orders, no evidence/parts; Admin orders/overview `42703` | **NO-GO**; also compare this fingerprint to actual VPS runtime |

The initial authority-table probe returned `42P01`; the final per-table probe confirms it is not resolvable. Other inspected application tables have read/insert/update privileges for the connected role. pgcrypto is installed in `extensions`, with schema usage/function execute permitted, so the current production failure is missing schema/allocator, not proven crypto permission failure. The runtime probe also found 30 native migration rows whose SQL evidence requires exact review; it did not adopt that history. Evidence: [local read-only](evidence/local-read-only.json), [production read-only](evidence/production-read-only.json). TLS verification was never disabled and no migration was applied.

## Performance evidence and limits

`docs/performance/evidence/purchase-audit-rtt0.json` uses 527 products, 111 categories and 10,527 audit rows in an isolated local schema. Catalog p95: categories 8.12 ms, products 8.51 ms, detail 7.19 ms, checkout snapshot 5.29 ms. Admin products API p95 21.42 ms, stats 18.53 ms, health 2.73 ms; query counts are 1, 1 and 2 respectively. This is a baseline fixture, not a production load test. No supplier/payOS/Telegram live load test was run; no 99.9% or “zero errors” claim is made.

## Verdict by subsystem

| Subsystem                       | Verdict                                                                                      | Gate                                                                                          |
| ------------------------------- | -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Catalog/ownership/checkout code | **CONDITIONAL GO** in isolated tests                                                         | Apply/readiness-check schema on the actual runtime target.                                    |
| Payment/payOS                   | **NO-GO live**                                                                               | Migrations 0032–0036, allocator/authority/permissions and signed webhook smoke must pass.     |
| Supplier purchase               | **CONDITIONAL GO**                                                                           | Approved one-order live smoke; provider idempotency/lookup remains unverified.                |
| Format normalization            | **CONDITIONAL GO** for confirmed text envelopes; **NO-GO** for file/binary/link/async claims | Obtain redacted samples/contracts and keep unsupported rows manual.                           |
| Telegram delivery/recovery      | **CONDITIONAL GO**                                                                           | Approved private smoke and operator handling for SEND_UNKNOWN; no exactly-once ACK guarantee. |
| Admin diagnostics               | **CONDITIONAL GO** in code; **NO-GO** on current persistent schemas                          | Forward migrations, then `/overview`, `/orders`, `/fulfillment/health` readiness probes.      |

## Remaining gates

1. Operator compares `DATABASE_URL` fingerprint from the running VPS Bot/API/worker with the read-only probe target.
2. Apply migrations forward only through the approved deployment path; verify checksums, role/search_path, allocator, authority, required columns and Admin reads. Do not edit applied migration files or add DB fallback.
3. Run one explicitly approved smoke order with named environment/SKU/quantity/max amount/real private user/supplier budget. Stop on any unknown payOS/supplier/Telegram outcome; compare only redacted references and final DB states.
4. Obtain the format samples listed in the [matrix](SUPPLIER_FULFILLMENT_FORMAT_MATRIX.md), and approve an encrypted-evidence retention policy before adding purge behavior.

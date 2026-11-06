# P08 QA matrix

| Check | Result | Evidence |
|---|---|---|
| Fulfillment typecheck/build | PASS | `pnpm --filter @sumistore/fulfillment typecheck`; `pnpm --filter @sumistore/fulfillment build` |
| Worker/API typecheck/build | PASS | `pnpm typecheck`; `pnpm --filter @sumistore/worker --filter @sumistore/api --filter @sumistore/fulfillment build` |
| Changed-file lint/format | PASS | `pnpm lint`; Prettier check over all changed P08 files |
| Existing isolated P05 suite | PASS (16/16) | `$env:PURCHASE_RUNTIME_MODE='disabled'; $env:NODE_ENV='test'; pnpm --filter @sumistore/fulfillment test` |
| Quantity, replay, concurrent claim, crash/timeout, encrypted payload, Telegram failure | PASS in isolated fixture | Covered by `packages/fulfillment/src/index.test.ts` |
| Supplier parser/client suite | PASS (24/24) | `pnpm --filter @sumistore/sumistore test`; 200/201 recognized envelopes, raw/key/account/JSON/multiline variants, empty/null metadata, conflicting/partial representations, strict purchase bindings, exact bytes and size limits |
| Production LIVE wiring with intercepted HTTP | PASS (27/27) | `$env:NODE_ENV='test'; $env:PURCHASE_RUNTIME_MODE='disabled'; pnpm --filter @sumistore/worker test`; includes LIVE-mode adapters, exact quantities, 10-worker race, supplier/Telegram failures, crash boundaries, cutover/migration repeatability, key-version fail-closed and bounded Telegram responses |
| Automatic delivery across product formats | PASS (isolated) | Email/password/2FA without key for quantities 1/2/3/5/10; a mixed five-item order sends key/account/raw text plus exact JSON/TXT documents through normal registered handlers with no manual evidence reconciliation. Protected private recipient and all SENT parts verified. |
| JSON document delivery and evidence recovery | PASS (isolated) | Exact multipart filename/content/private owner/protected content; blocked and uncertain sends stop without repurchase; preview has no writes; wrong owner, unverified receipt and tampered evidence refused; concurrent recovery commits once, audits actor and creates one delivery |
| Earlier local DB read-only startup/queue check | PASS | Target `127.0.0.1:54329/sumistore`; at initial audit PAID=0, fulfillment jobs=0, historical PAID=0; handlers `PURCHASE`,`DELIVERY`; mutations=0, external calls=0. These are historical audit counts, not current runtime counts. |
| Earlier workspace regression under isolated test env | FAIL: one pre-existing payment test | Before JSON follow-up, `pnpm -r --no-bail --if-present test`: 244/245 PASS across all suites, including API 36/36, worker 17/17, fulfillment 16/16, database 8/8, bot 33/33. The payment maintenance suite is 17/18 because pre-existing source comments out its guard. Current targeted rerun: supplier 24/24, worker 27/27, fulfillment 16/16 (67/67). |
| Workspace build / JSON follow-up build | PASS | Earlier `pnpm clean` followed by `pnpm build` completed all packages and 14 Next routes. After the JSON fix, supplier/fulfillment/worker builds and workspace typecheck/lint pass. |
| Workspace format | FAIL: five unchanged files | `pnpm format:check` flags packages/admin-server/src/index.test.ts, packages/admin-server/src/index.ts, packages/catalog/src/catalog.test.ts, apps/api/src/catalog-routes.ts, apps/api/src/catalog.test.ts. All changed P08 files pass. |
| Existing live supplier outcome | OBSERVED, no new POST during diagnosis | Order `SSC06305BD4FE32382`: one stored dispatch, encrypted HTTP 200 ORDER_COMPLETED evidence. This was an existing runtime transaction, not an agent-run approved smoke. |
| Existing order recovery | PASS after explicit owner approval | Preview: qty=1, parts=1, attachments=1, supplierPosts=0, reconciled=false. Execution: reconciled=true with network disabled in the recovery process; the active worker delivered the queued file. Supplier attempts remain 1. |
| Live Telegram delivery of existing order | VERIFIED | `SSC06305BD4FE32382`: PAID/PURCHASED/DELIVERED; one SENT part and one delivery attempt, Telegram message ID 123, both jobs SUCCEEDED; attempt timestamp 2026-11-07 01:16:50 Asia/Ho_Chi_Minh. Approval actor audited once; reconciliation RESOLVED. |
| Live recovered payload integrity | PASS (read-only) | Decrypted in memory only: delivered fulfillment/planned JSON exactly matches the original supplier item (4495 UTF-8 bytes); original purchaser and fulfillment owner match; filename `SSC06305BD4FE32382-1.json`. No plaintext copied to logs or files. |
| Existing account-order recovery | PASS after explicit owner approval | Owner approved both named orders. `SS8371C79EC9C53143` and `SS8654586C1CBFBB8B` each reached PAID/PURCHASED/DELIVERED, one SENT part/attempt, message IDs 132 and 133 respectively, both jobs SUCCEEDED and cases RESOLVED. Each still has one original supplier attempt; recovery made zero new supplier POSTs. |
| Recovered account integrity/owner/audit | PASS (read-only) | Each encrypted fulfillment exactly matches its normalized original supplier evidence, original order/customer/purchase/fulfillment recipients match, and the approved actor has one audit record per order. No credential was printed. |
| Running worker uses rebuilt code | PASS | Process metadata confirms the current worker child started after the parser/delivery module builds; DB capability heartbeat remains active. No live purchase was initiated for verification. |

The production entry points do not import fixtures. Fixture helpers require an isolated loopback schema; the LIVE fixture also requires NODE_ENV=test. The test engine requires intercepted providers and rejects production/live flags. No supplier POST or Telegram request escaped the fixture fetch boundary; no real recipient or credential was used in isolated tests. The separately approved live recovery/delivery is listed above.

PowerShell regression command (do not inherit live `.env` modes):

```powershell
$env:NODE_ENV='test'
$env:PURCHASE_RUNTIME_MODE='disabled'
$env:PAYMENT_RUNTIME_MODE='disabled'
pnpm -r --no-bail --if-present test
```

The production adapter test enables LIVE only inside its process and intercepts every external fetch. It covers both the documented P05 201 example and the observed live 200 envelope with entirely synthetic credential values. No real payload is copied into tests or reports. Supplier history/async semantics and a fresh controlled purchase-to-delivery smoke remain unverified; the approved recovery proves real delivery from an existing supplier success. Earlier full-run logs are in the ignored local `.qa-artifacts/p08-workspace-tests.log`. See `06_JSON_DELIVERY_INCIDENT.md` for redacted evidence.

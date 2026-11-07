# P13 — Supplier wallet QA

## Automated evidence

| Check | Result | Evidence |
|---|---|---|
| API zero/positive/error/timeout/schema/authorization/concurrency | PASS | `apps/api/src/supplier-wallet.test.ts`: 5 tests; zero and 150000 persist, failures preserve/avoid snapshots, rapid requests yield 409/429, anonymous/forbidden are denied |
| Partner parser | PASS | `packages/sumistore/src/schema.test.ts`: 25 package tests, including zero and strict envelope |
| Server client | PASS | `packages/admin-server/src/index.test.ts`: 12 tests; refresh is one authenticated POST and never retried |
| Admin UI | PASS | `apps/admin/__tests__/supplier-wallet.test.ts`: 3 tests; zero, positive, stale/error, loading, CSRF and no credential header |
| Browser fixture flow | PASS | `.qa-artifacts/sequential-route-qa/p13-supplier-wallet-isolated/evidence.json`: unknown → zero → positive → stale error → recovery; double click dispatched one POST; no polling |
| Workspace tests | PASS | `.qa-artifacts/p13/tests.log`: all listed workspace suites passed; API 44, Worker 37, Bot 39, Catalog 13, Sumistore 25, Admin 3, plus remaining workspace suites |
| Typecheck | PASS | `.qa-artifacts/p13/typecheck.log` |
| Lint | PASS | `.qa-artifacts/p13/lint.log` |
| Build | PASS | `.qa-artifacts/p13/build.log`; Next/Admin compiled and generated `/wallet` |

## Live read-only browser evidence

The already running local Admin was authenticated with the configured server session. Clicking “Kiểm tra lại số dư” produced exactly one browser `POST /api/admin/supplier/wallet/refresh`, HTTP 200. The redacted response body was:

```json
{
  "data": {
    "supplierBalanceVnd": 0,
    "supplierBalanceCheckedAt": "2026-11-07T04:32:48.362Z",
    "lowBalanceThresholdVnd": 100000,
    "isLowBalance": true,
    "freshness": "FRESH",
    "lastErrorCode": null,
    "recentTransactions": []
  },
  "requestId": "<redacted>"
}
```

The live response correlation ID was `1f3011b2-5829-490e-9cbe-5f15e594c86f` (browser request 62). It contains no supplier credentials or account identity. The redacted body is also saved in `.qa-artifacts/p13/live-refresh.json`.

The UI showed `0 ₫`, `Số dư mới nhất`, the ICT time **11:32:48 07/11/2026** and `Sắp hết tiền`; it did not show `Chưa xác minh`. Screenshot and accessibility evidence: `.qa-artifacts/p13/wallet-live-reload.png` and `.txt`. Reload GET (request 91, HTTP 200) returned the identical amount/timestamp and correlation ID `027b8431-364c-4329-a59e-e7d65f9f9ed7`.

During QA another manual run in the shared runtime persisted `10000` at `2026-11-07T04:35:41.046Z`. The agent did not initiate or attribute that second refresh. A subsequent snapshot-only GET and browser reload displayed **10.000 ₫**, ICT **11:35:41**, agreeing with PostgreSQL. Two real snapshots were present with source SUMISTORE, two successful BALANCE runs and two audit request rows. No snapshots/history were removed or manually fabricated in runtime.

The real BFF also rejected missing CSRF and foreign Origin before reaching the supplier: HTTP 403 `CSRF_INVALID` (requestId `2f8a2276-b9d3-4184-959f-0ddf1cf49013`) and HTTP 403 `ORIGIN_INVALID` (`016940f9-3184-424c-af7e-7911c246060f`). Those checks used the real BFF and normal session; only the UI scenario responses were intercepted.

Session analysis: the initial anonymous request received wallet 401; a subsequent normal login returned 200. Reload then showed one canceled development session probe, one session 200 and one wallet 200. The page now waits for authenticated status before reading the wallet, avoiding the earlier startup race. No request storm, repeated login redirect or wallet polling was observed. The original image does not show enough information to establish its individual failed-request causes.

No provider POST, purchase, payment creation, refund or Telegram message was initiated by this audit or its tests. Live evidence is the successful configured supplier balance GET through the full UI/BFF/API pipeline; HTTP errors/150000/timeout/currency failures were exercised with isolated transport/browser fixtures, not induced against the real provider.

## Reproduction commands and final gate

```powershell
# Existing API/Admin/worker processes were already running through pnpm dev.
# Workspace tests run with transaction/provider capabilities disabled in this child shell.
$env:NODE_ENV='test'
$env:PAYMENT_RUNTIME_MODE='disabled'
$env:PURCHASE_RUNTIME_MODE='disabled'
$env:LIVE_READ_ONLY_CONSENT='false'
$env:BOT_POLLING_ENABLED='false'
$env:ADMIN_BOOTSTRAP_ENABLED='false'
pnpm test
pnpm typecheck
pnpm lint
```

From a normal development shell, `node tests/browser/supplier-wallet.mjs` uses the configured login via the existing harness; its refresh responses are test-only fixtures and must not be called live provider evidence. `ADMIN_BUILD_DIR=.next-qa` was set only in the build child shell for `pnpm build`, preserving the running `.next` development output.

Final build, full workspace tests and targeted browser checks exited 0. The dependency `punycode` deprecation notice during build is a warning; no build failure occurred. Early test-authoring mistakes (test helper name/TypeScript regex target and Origin error expectation) were corrected and the affected checks rerun successfully. No persistent runtime setting or `.env` value was changed for QA.

## Not performed

- No supplier purchase/order POST.
- No payOS/payment/refund call.
- No Telegram message or Bot checkout.
- No production database or remote deployment validation.

The live result proves the configured local runtime's read-only balance path for this session. It does not prove a different deployment, credential or supplier account.

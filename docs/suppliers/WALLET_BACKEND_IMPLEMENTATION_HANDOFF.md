# Wallet backend contract — Gemini handoff

Backend implemented on 2026-11-16. Layout, shared cards, formatting, polling/race handling and visual acceptance remain Gemini's work. This document supersedes conflicting DTO examples or completion checkboxes in the design documents. No live supplier account verification was performed.

## CanBoSo GET / refresh

- API: `GET /admin/suppliers/canboso/balance`, `POST /admin/suppliers/canboso/refresh` with `{ "endpoint": "balance" }`.
- Browser BFF: the same paths prefixed by `/api/admin` instead of `/admin`; POST requires the existing session, origin and CSRF checks.
- Both transport responses: `{ data: { snapshot }, requestId }`.
- `AdminServerClient` and `LiveAdminDataProvider` each unwrap their transport envelope once. Provider calls return `{ snapshot }`. Read `response.snapshot`, never `response.data || response`.
- Shared types/validator: `packages/contracts/src/supplier-wallet.ts`. Balance GET and balance refresh are typed and the data provider validates both. Products/orders also use the explicit `{ snapshot }` wrapper; they keep their existing paginated domain data.

```ts
type CanbosoWalletSnapshot = {
  supplier_id: 'canboso';
  configured?: boolean; // current backend always supplies this
  fetched_at: string | null; // PhoStore's last successful read time
  last_attempt_at: string | null; // latest supplier read attempt
  refresh_available_at?: string | null; // endpoint cooldown/shared quota deadline
  is_stale: boolean;
  error_code: string | null;
  data: {
    supplierId: string;
    money: { amount: string; currency: string };
    balanceVnd?: string | null;
    balanceUsd?: string | null;
    usdtBalance?: string | null;
    usdRate?: string | null;
    updatedAt: string | null; // supplier time, not fetched_at
  } | null;
};
```

GET reads the database snapshot only. No snapshot is a successful transport response with `data: null`, `fetched_at: null`, `is_stale: true`, and `CANBOSO_SNAPSHOT_NOT_AVAILABLE` (configured) or `CANBOSO_NOT_CONFIGURED`. A first failed refresh keeps its precise safe error code and last attempt time even without any successful data.

POST performs a read-only supplier request, coalesces concurrent calls, and retains the 60-second endpoint cooldown and shared quota. A fresh successful snapshot may be returned without another upstream request. Failed refreshes preserve the last good data and fetched time, record the failure, and make subsequent snapshots stale.

429 errors include `error.retryAfterSeconds` and the `Retry-After` header. The SDK, BFF and provider preserve retry seconds as `AdminServerApiError.retryAfterSeconds` / `AdminApiError.retryAfterSeconds`. Use the returned duration or snapshot deadline; do not invent a fixed countdown. A deadline is advisory: another runtime/endpoint can consume quota afterward.

Supplier `CANBOSO_AUTH_FAILED` / `CANBOSO_FORBIDDEN` remain HTTP 503 domain errors. Only Admin session 401 should trigger reauthentication. CanBoSo's upstream auth latch requires corrected server configuration and runtime restart; repeated clicks alone do not repair it.

## SumiStore compatibility

Existing `CatalogWalletDto` and endpoints are preserved. Additive fields are `configured?: boolean`, `lastAttemptAt?: string | null`, and `refreshAvailableAt?: string | null`. The current API always supplies configuration state. The 10-second manual cooldown now returns remaining retry seconds/header through the same error transport.

Use actual fields: `supplierBalanceVnd`, `supplierBalanceCheckedAt`, `lowBalanceThresholdVnd`, `isLowBalance`, `freshness`, `lastErrorCode`, `recentTransactions`. SumiStore VND remains a safe integer or null. The threshold comes from backend policy; 100,000 VND is only the default. No threshold is defined for CanBoSo.

## UI obligations for Gemini

- Existing page has only two data-binding changes to consume `res.snapshot`; layout/components remain unchanged. Shared cards and normalized view model are not implemented by this backend task.
- Format CanBoSo decimal strings without `Number`, float arithmetic or default two-decimal rounding. Keep zero, missing and arbitrary bounded currency strings distinct. Primary zero does not imply that other assets are zero.
- Optional breakdown/rate absent is normal, not partial failure. Render only present values; no sums or conversions. `usdRate` is documented as the rate used for the supplier's unified USD wallet; show only when supplied, with supplier source/time. Live behavior remains unverified.
- On refresh failure retain last good assets, label stale/error, and display safe code/message plus last attempt. Freshness represents snapshot age, not current connectivity or purchase readiness. CanBoSo staleness is computed at 60 seconds; SumiStore uses configured policy.
- Give each supplier independent loading/refresh/error state. Fence in-flight GETs before refresh so an older poll cannot overwrite a newer result. Poll snapshot GET only; manual refresh must not double-dispatch.
- Use existing `BadgeTone` value `danger`, not `error`. Mobile controls need a 44px target. Keep amount contrast when stale. Clamp optional threshold progress ARIA values and handle zero threshold, or use text.
- Do not add a CanBoSo top-up URL or transaction history without evidence. Keep Website and Telegram copy neutral.

## Verification fixtures

Fixtures belong only in isolated tests. Use the real DTO field names above, not `{ balance, assets }` or `{ is_configured, snapshot: null }`.

| Case | Fixture/expectation |
| --- | --- |
| CanBoSo missing | snapshot data/fetched time null, stale true; no healthy badge |
| Exact money | primary `'9007199254740993.123456789123456789'`, VND `'0'`, USDT `'0.000000000000000001'`; preserve every digit |
| Zero primary + assets | primary `'0'` USD and positive VND/USDT; do not classify entire wallet empty |
| Optional fields | primary only is a valid complete response; arbitrary bounded currency accepted |
| Auth | HTTP 503 with `CANBOSO_AUTH_FAILED`; keep Admin session |
| Rate limit | HTTP 429 with retry seconds/header; preserve prior data |
| First failure | no assets yet, exact safe failure code and latest attempt retained |
| Malformed | reject stripped envelope, missing freshness, numeric CanBoSo amount |
| Sumi policy | use actual threshold and configured state, including no balance row |

Automated backend/provider tests cover transport, schema, precision, first failure, stale retention, cooldown, quota and auth separation. Visual, responsive and screen-reader acceptance remain pending Gemini implementation.

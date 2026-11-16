# Wallet supplier API contract audit

## Scope and evidence policy

This is a read-only repository audit. No runtime code, migration, environment variable, deployment, purchase, or payment was changed. No live supplier GET was required; live status is therefore `NOT_LIVE_VERIFIED`. Examples from the checked-in fixture/OpenAPI snapshot are `DOCUMENTED` or `DOCUMENTED_EXAMPLE`, not proof of the current supplier account.

## Endpoints and authentication

| Supplier | Method/path | Authentication | Raw balance contract | Confidence |
|---|---|---|---|---|
| SumiStore | `GET https://sumistore.me/api/partner/v1/balance` | `X-Partner-API-Key` header; `packages/sumistore/src/index.ts:176-181` | Envelope must contain `code=PARTNER_BALANCE_OK`; `data.currency=VND`; `data.balance` is a non-negative safe integer; `packages/sumistore/src/schema.ts:87-94` | `DOCUMENTED` (repository contract), `NOT_LIVE_VERIFIED` |
| CanBoSo products/balance | `GET /api/v2/telegram-buyer/products` or `/balance?key=<BUYER_KEY>` | Buyer key is appended as query parameter for products and balance; `packages/sumistore/src/canboso/canboso.client.ts:217-228` | Query key can appear in proxy/access logs. Client deliberately avoids logging the URL/key. | `DOCUMENTED` |
| CanBoSo orders | `GET /api/v2/telegram-buyer/orders[?orderCode=...]` | `x-buyer-key` header; `packages/sumistore/src/canboso/canboso.client.ts:217-228` | Order code is query data; key is not in URL for this endpoint. | `DOCUMENTED` |

CanBoSo read calls are rejected before HTTP when `readOnlyEnabled !== true`, key is absent, or the key is a placeholder (`packages/sumistore/src/canboso/canboso.client.ts:119-124, 180-187`). The adapter's `status` is only `enabled/disabled` based on configuration (`packages/sumistore/src/canboso/canboso.adapter.ts:29-35`); it is not proof of reachability or valid credentials.

## Balance field matrix

| Supplier | Raw field | Type after validation | Unit/meaning | Nullable/missing | Normalized target | Evidence/confidence |
|---|---|---|---|---|---|---|
| SumiStore | `data.balance` | integer number, safe and non-negative | One VND pre-paid balance | Required by local parser | `SupplierWallet.money.amount` as VND integer; legacy catalog DTO `supplierBalanceVnd` | `packages/sumistore/src/schema.ts:87-94`; `packages/sumistore/src/core/supplier.contracts.ts:46-54`; `DOCUMENTED` |
| SumiStore | `data.currency` | literal `VND` | Currency of `data.balance` | Required | `money.currency='VND'` | `packages/sumistore/src/schema.ts:90-92`; `DOCUMENTED` |
| CanBoSo | `walletCurrency` + `balance` | currency string and canonical decimal string | Primary wallet amount in the supplier-declared currency | Both required by normalization, although raw Zod schema permits omission | `money={currency: walletCurrency, amount: balance}` | `packages/sumistore/src/canboso/canboso.schema.ts:86-100,202-214`; `DOCUMENTED` |
| CanBoSo | `balanceVnd` | decimal string, nullable/optional | OpenAPI describes the raw VND component used for unified conversion in USD mode; this remains a supplier-reported component | Optional/null | `balanceVnd` only when returned | schema `P02_1_CANBOSO_OPENAPI_SNAPSHOT.json:906-910`; `DOCUMENTED_SCHEMA` |
| CanBoSo | `balanceUsd` | decimal string, nullable/optional | Separate reported USD component | Optional/null | `balanceUsd` only when returned | same lines; `DOCUMENTED_EXAMPLE` |
| CanBoSo | `usdtBalance` | decimal string, optional | Separate reported USDT asset component | Optional | `usdtBalance` only when returned | same lines; `DOCUMENTED_EXAMPLE` |
| CanBoSo | `usdRate` | decimal string, nullable/optional | OpenAPI describes the VND-to-USD rate used by unified USD wallets; PhoStore must not apply it without a documented product decision and source timestamp | Optional/null | `usdRate` only when returned | schema `P02_1_CANBOSO_OPENAPI_SNAPSHOT.json:926-930`; `DOCUMENTED_SCHEMA` |
| CanBoSo | `updatedAt` | ISO datetime or absent/null | Supplier-side update timestamp | Optional/null | `updatedAt` | schema lines 94-100 and normalization lines 202-214; `DOCUMENTED` |
| CanBoSo | `balanceText`, `requester`, `botSource` | presentation/private metadata | Display text and requester identity/source metadata, not a calculation source | Optional | Excluded from public wallet view | schema lines 94-100; redaction test `canboso.contract-verification.test.ts:72-92`; `DOCUMENTED` |

The checked-in documented USD example contains `balance=18.259259`, `balanceUsd=18.259259`, `balanceVnd=277000`, `usdtBalance=8`, and `usdRate=27000` (`packages/sumistore/test/fixtures/canboso-documented.json`). This proves the example shape only. It does not prove that every CanBoSo account has independent wallets, that `balanceVnd` is always a separate wallet, or that the rate is current. Never equate USD with USDT or calculate a missing component.

## Read, cache, and failure behavior

SumiStore's legacy balance is persisted in `supplier_balance_snapshots` with integer VND, threshold, generated low-balance flag, check time, and a BALANCE sync-run reference (`supabase/migrations/0004_catalog.sql:21-41`). Repository reads the newest snapshot and latest BALANCE failure; no row becomes `supplierBalanceVnd:null`, `freshness=UNKNOWN` (`packages/catalog/src/repository.ts:626-648`). The refresh endpoint invokes a BALANCE sync before reading the snapshot (`apps/api/src/catalog-routes.ts:200-208`). A `0` value is valid and preserved by tests (`packages/sumistore/src/schema.test.ts:12-17`).

CanBoSo snapshots use `supplier_read_state(supplier_id, endpoint, data, fetched_at, last_attempt_at, error_code)` (`supabase/migrations/0049_canboso_read_only.sql:29-43`). `snapshot()` returns `CANBOSO_SNAPSHOT_NOT_AVAILABLE` when configured but no fetched row exists, marks data stale when an error, disabled configuration, or age over 60 seconds applies, and returns the last data when available (`packages/catalog/src/canboso-read.ts:85-121`). Refresh is single-flight in-process, protected by a PostgreSQL advisory lock, has a one-minute cooldown, persists safe error codes, and uses the shared quota/Retry-After path (`packages/catalog/src/canboso-read.ts:123-207`; `apps/api/src/canboso-routes.ts:24-43`).

## Security and precision observations

- SumiStore uses a server-only header; CanBoSo balance/products use a query key and therefore require URL redaction at every proxy/access-log boundary (`canboso.client.ts:217-228`).
- Admin BFF responses are `cache-control: no-store` (`apps/admin/src/app/api/admin/[...path]/route.ts:35-55` and CanBoSo route hook `apps/api/src/canboso-routes.ts:11-14`).
- CanBoSo decimal normalization is string-based and bounded to `numeric(38,18)`-compatible precision (`canboso.schema.ts:10-37`); do not use floating point for money.
- `requester.chatId/name` is accepted for supplier parsing but excluded by normalization/tests; it must not reach public UI.
- Refresh POST is session/CSRF protected at the Admin BFF and rejects browser-origin/cross-site requests in the API route (`apps/api/src/canboso-routes.ts:36-43`).

## Contract conclusion

`SAME_API_CONTRACT? NO` — SumiStore is a single integer-safe VND balance, while CanBoSo has a supplier-declared primary currency plus optional independently reported VND/USD/USDT/rate fields and different auth placement. A shared presentation shell is possible only around a multi-asset, nullable view model.

# Wallet data flow and root causes

## End-to-end flows

### SumiStore

```text
SumiStore GET /api/partner/v1/balance
  -> SumistoreClient GET + X-Partner-API-Key (`packages/sumistore/src/index.ts:169-190`)
  -> parseBalance VND integer (`packages/sumistore/src/schema.ts:87-94`)
  -> BALANCE sync inserts supplier_balance_snapshots (`supabase/migrations/0004_catalog.sql:34-40`)
  -> repository.wallet reads newest snapshot/failure (`packages/catalog/src/repository.ts:626-648`)
  -> Fastify GET /admin/supplier/wallet (`apps/api/src/catalog-routes.ts:200-203`)
  -> AdminServerClient and BFF unwrap/wrap (`packages/admin-server/src/index.ts:471-474`; `admin-bff-read-handler.ts:81-84`)
  -> data provider returns DTO (`apps/admin/src/lib/admin-data-provider.ts:296-308,365-392`)
  -> supplierWalletView + WalletBalanceCard (`apps/admin/src/lib/supplier-wallet.ts:5-19`; `WalletBalanceCard.tsx:16-35`)
```

The SumiStore page refresh does call the refresh endpoint and then reads the committed DTO. Background polling is gated so overlapping foreground/background reads are suppressed (`wallet/page.tsx:58-85,161-176`; `wallet-read.ts:1-18`).

### CanBoSo

```text
CanBoSo GET /api/v2/telegram-buyer/balance?key=...
  -> CanbosoReadClient validates/normalizes SupplierWallet (`canboso.client.ts:180-228,319-320`; `canboso.schema.ts:202-214`)
  -> CanbosoReadService persists supplier_read_state.balance (`canboso-read.ts:160-207`)
  -> Fastify GET /suppliers/canboso/balance returns snapshot + requestId (`canboso-routes.ts:24-34`)
  -> AdminServerClient treats top-level `data` as the generic response envelope (`packages/admin-server/src/index.ts:343-355`)
  -> BFF wraps returned value as `{data,requestId}` (`admin-bff-read-handler.ts:94-97`)
  -> LiveAdminDataProvider unwraps generic BFF envelope (`admin-data-provider.ts:296-308,403-404`)
  -> wallet page expects the result to still be a CanBoSo snapshot (`wallet/page.tsx:118-140,310-335`)
```

## Confirmed UI bug: snapshot envelope collision

The API snapshot itself has a legitimate `data` field containing the normalized wallet (`packages/catalog/src/canboso-read.ts:71-77,106-121`). The shared AdminServer client assumes any successful upstream object with `data` is an envelope and returns only `candidate.data` (`packages/admin-server/src/index.ts:343-355`). Therefore the page receives the wallet object (`money`, optional balances, `updatedAt`) rather than `{supplier_id,fetched_at,is_stale,error_code,data}`. The page then does `const snapshot = res?.data || res` (`wallet/page.tsx:125-128`): because the wallet has no `data`, `snapshot` is the wallet itself. Reads of `snapshot.data` render `—`; `snapshot.fetched_at` renders `Chưa có bản ghi`; `snapshot.is_stale` is undefined and takes the success branch `Hoạt động` (`wallet/page.tsx:315-333`).

This explains the exact screenshot combination without assuming a valid key, a successful live request, or a zero balance. It is a contract collision between the generic transport envelope and the CanBoSo domain snapshot, not evidence that CanBoSo is healthy.

## Root cause classification

| Finding | Classification | Evidence | Confidence |
|---|---|---|---|
| Snapshot field named `data` collides with AdminServer generic envelope | Root cause | `canboso-read.ts:71-77,106-121`; `admin-server/index.ts:343-355` | `DOCUMENTED` |
| Page's `res?.data || res` assumes a different response layer | Root cause/contributing | `wallet/page.tsx:125-128` | `DOCUMENTED` |
| Green “Hoạt động” means only `is_stale` was falsy/undefined | Symptom/unsafe fallback | `wallet/page.tsx:315-323` | `DOCUMENTED` |
| No snapshot, stale snapshot, auth failure, and configured state are distinct | Domain fact | `canboso-read.ts:92-120`; client configured check `canboso.client.ts:119-124` | `DOCUMENTED` |
| `balanceVnd`, `balanceUsd`, `usdtBalance` are independent reported fields | Contract shape | `canboso.schema.ts:86-100,202-214` and fixture | `DOCUMENTED_EXAMPLE`; semantics `UNVERIFIED` |
| SumiStore 100,000 VND threshold applies to CanBoSo | Assumption to reject | SumiStore policy in `repository.ts:638-645`; CanBoSo multi-currency contract | `UNVERIFIED` |
| Current supplier account has a valid key/reachable balance | Live fact | no live request performed | `NOT_LIVE_VERIFIED` |

## Other UI/data issues to carry into design

- The page declares `usdRate` and renders “Tỷ giá USD tham chiếu” (`wallet/page.tsx:21-28,371-375`), but the CanBoSo schema makes it optional. The card must disappear or show unavailable when absent; it must not imply a platform-calculated rate.
- The current JSX uses truthiness for `balanceVnd`, `balanceUsd`, `usdtBalance`, and `usdRate` (`wallet/page.tsx:356-375`). The normalized CanBoSo adapter emits decimal strings, so a returned `"0"` is truthy; nevertheless the UI contract should use explicit null/undefined checks so it remains correct if a transport DTO ever carries numeric zero or a future adapter changes representation.
- `is_stale=false` means the stored snapshot is within the local 60-second policy and has no persisted error; it does not mean the key is authenticated now or that purchase is ready (`canboso-read.ts:97-120`).
- CanBoSo read polling runs every 60 seconds (`wallet/page.tsx:161-170`), while the service itself coalesces concurrent refreshes but GET snapshot reads can still be repeated on navigation. Design should use one query/cache owner and avoid duplicate mount fetches.
- On refresh failure, retaining the last successful snapshot with a visible stale/error state is safer than hiding verified money; this is already the persistence behavior in `CanbosoReadService.snapshot()` and SumiStore repository policy.

## Security/risk register

1. Query-string buyer keys can leak through access logs; redact URLs and never include them in UI errors.
2. Generic envelope naming makes domain snapshots fragile; transport and domain DTOs need separate names.
3. Missing values must stay `null/undefined`, never become zero.
4. Supplier timestamps (`updatedAt`) and local fetch timestamps (`fetched_at`) have different meanings.
5. Raw requester/chat identity must remain server-side.
6. A green configured/enabled badge must not be reused as reachability, auth-valid, fresh-data, or purchase-readiness evidence.

## Required answers

- `CANBOSO_WALLET_EMPTY_ROOT_CAUSE`: confirmed API/BFF/domain envelope collision; page receives normalized wallet instead of snapshot, so `data`, `fetched_at`, and `is_stale` are undefined. A missing snapshot or failed live fetch is not proven by the screenshot alone.
- `READY_FOR_GEMINI_UI_DESIGN`: YES for a design proposal, with unresolved live account reachability and supplier semantics for VND/USD/USDT/rate explicitly marked. Runtime implementation remains out of scope for this audit.

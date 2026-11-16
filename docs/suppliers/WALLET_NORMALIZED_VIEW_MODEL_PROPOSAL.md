# Normalized wallet view model proposal

This is a design-only contract. It does not replace current API DTOs in this audit and does not require a migration.

## Proposed shared shell

```ts
type ConnectionState =
  | 'NOT_CONFIGURED'
  | 'UNKNOWN'
  | 'CONNECTED'
  | 'AUTH_ERROR'
  | 'FORBIDDEN'
  | 'UNREACHABLE';

type DataState = 'NOT_FETCHED' | 'LOADING' | 'FRESH' | 'STALE' | 'ERROR';

type WalletAsset = {
  assetCode: string;                 // VND, USD, USDT as reported
  amount: string;                    // canonical decimal string; never float math
  precision?: number | null;
  isPrimary: boolean;
  sourceField: string;               // money.amount, balanceVnd, ...
  supplierUpdatedAt?: string | null;
};

type WalletThreshold = {
  assetCode: string;
  amount: string;
  source: 'SUPPLIER_POLICY' | 'PHOSTORE_POLICY';
};

type SupplierWalletViewModel = {
  supplierId: 'sumistore' | 'canboso' | string;
  supplierName: string;
  connectionState: ConnectionState;
  dataState: DataState;
  assets: WalletAsset[];
  localFetchedAt: string | null;     // CanBoSo fetched_at / SumiStore checked_at
  supplierUpdatedAt: string | null;  // CanBoSo updatedAt when supplied
  lastAttemptAt: string | null;
  errorCode: string | null;
  isStale: boolean;
  refreshAvailable: boolean;
  thresholds: WalletThreshold[];
  capabilities: {
    refresh: boolean;
    topUpLink: string | null;
    history: boolean;
    multipleAssets: boolean;
    exchangeRate: boolean;
  };
  supplierDetail?: {
    balanceText?: string | null;
    botSource?: string | null;
  };
};
```

## Mapping rules

- SumiStore maps exactly one asset: `{assetCode:'VND', amount:String(supplierBalanceVnd), isPrimary:true, sourceField:'data.balance'}` when a snapshot exists. Use `null`/empty `assets` and `dataState='NOT_FETCHED'` when no row exists. Its 100,000 VND warning is supplier-specific and must not be copied to CanBoSo (`packages/catalog/src/repository.ts:638-645`).
- CanBoSo maps `money` to the primary asset, then appends `balanceVnd`, `balanceUsd`, and `usdtBalance` only when those fields are present. Do not merge them or infer an exchange rate (`packages/sumistore/src/canboso/canboso.schema.ts:202-214`).
- Keep `balanceVnd='0'`, `balanceUsd='0'`, or `usdtBalance='0'` as real values. Render based on `value !== null && value !== undefined`, never truthiness.
- `updatedAt` is supplier time. `fetched_at`/`checked_at` is PhoStore read time. Display both only when useful; do not call one the other.
- `connectionState='CONNECTED'` requires a successful validated read or an explicitly documented health probe. Configuration alone yields `UNKNOWN` or a separate `configured=true` capability.
- `dataState='STALE'` preserves the last successful assets and shows the error code/last attempt. `ERROR` with no prior snapshot has no assets. Never convert missing to zero.
- The OpenAPI describes `usdRate` as the VND-to-USD rate used for unified USD wallets, but PhoStore still shows it only when present and labeled with its source/time. No VND↔USD/USDT conversion is performed by the UI until a product-level decision defines source, freshness, and rounding.
- Requester/chat fields and raw supplier `balanceText` are excluded from public/admin identity surfaces unless a separate secure diagnostics view is explicitly approved.

## Compatibility and transport boundary

Keep existing SumiStore `CatalogWalletDto` and current admin endpoints for backward compatibility. For CanBoSo, make the transport envelope explicit, for example `ApiEnvelope<T> = {data:T, requestId:string}` and name the domain field `snapshotData` or `wallet` instead of `data` at the boundary. The current collision is documented in `WALLET_DATA_FLOW_AND_ROOT_CAUSES.md`; a future implementation must unwrap exactly once.

The shared UI should consume an adapter-produced `SupplierWalletViewModel`, not either supplier's raw response. Supplier-specific detail can retain CanBoSo's multi-asset fields while SumiStore keeps its single VND asset and threshold.

## Formatting and failure policy

- Store/transport money as decimal strings or safe integers according to supplier contract; format only at the edge with locale and currency metadata.
- Use explicit zero checks and decimal-safe formatting. Do not use `Number()` for arbitrary CanBoSo decimals.
- Show last known assets with a “Dữ liệu cũ”/error state after refresh failure. If no snapshot exists, show “Chưa có bản ghi” plus the error/configuration reason.
- Separate `configured`, `reachable`, `authValid`, `readSuccess`, `freshness`, and `purchaseReady`; no single green badge may represent all six.

## Acceptance examples

1. No CanBoSo snapshot: `connectionState=UNKNOWN`, `dataState=NOT_FETCHED`, empty assets, error `CANBOSO_SNAPSHOT_NOT_AVAILABLE` when configured.
2. Valid VND snapshot with zero: primary VND asset amount `'0'`, rendered `0 ₫`, never `—`.
3. Valid USD example: USD primary plus separately reported VND and USDT assets; no sum and no inferred conversion.
4. Refresh 429/503 with prior snapshot: prior assets retained, `dataState=STALE`, `errorCode` visible, local fetched time retained.
5. Invalid/auth response: `dataState=ERROR`, no fabricated amount, no requester/key leakage.

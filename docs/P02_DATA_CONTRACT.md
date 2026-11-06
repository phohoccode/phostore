# P02 — Admin catalog API contract

Backend owner: Codex. UI owner: Gemini. `apps/admin/**` was read only; the live provider is not wired into React in P02. DTO source: `packages/contracts/src/catalog.ts`; service logic: `packages/catalog`; routes: `apps/api/src/catalog-routes.ts`.

## Transport and auth

API default: `http://127.0.0.1:3001`. All paths below require `Authorization: Bearer <Supabase access token>`. The server validates the token using GET `<configured Supabase origin>/auth/v1/user` with a server-only service key, then requires the returned subject in local/backend `admin_users`, active=true, role OWNER or ADMIN. A configured ADMIN_AUTH_SUBJECT_ALLOWLIST is an additional restriction. Header/user_metadata roles are ignored. No configured verifier/key/project/DB membership => deny. No session token/service key is created or exposed by this work.

Gemini should call these from a same-origin authenticated server/BFF. No permissive CORS or browser service-role access is provided. Admin login/session UI remains a later integration task. Provision membership through a reviewed backend/local DB operation; there is no self-enrollment endpoint.

Success: `{ "data": <DTO>, "requestId": "opaque-id" }`. Catalog handler failure: `{ "error": {"code":"STALE_PRODUCT_VERSION"}, "requestId":"opaque-id" }`. Authentication denial retains the P01 shape `{ "error":"admin_auth_required", "requestId":"opaque-id" }` (401). Framework errors outside the catalog plugin retain P01's safe error envelope. No provider payload/error text is returned. `Cache-Control: no-store` applies. Mutations require a bearer token (no ambient cookie authority or temporary public mutation route).

## Endpoints

| Method | Path | Request | Result |
|---|---|---|---|
| GET | `/admin/catalog/categories` | none | array of Category DTO |
| GET | `/admin/catalog/products` | page=1, limit=25 (max100), search (max200), categoryId (internal UUID), status | `{items:Product[],page,limit,total}` |
| GET | `/admin/catalog/products/:id` | internal store UUID | Product DTO |
| PATCH | `/admin/catalog/products/:id` | version + >=1 editable field | current Product DTO; transaction + audit |
| GET | `/admin/supplier/wallet` | none | Wallet DTO |
| POST | `/admin/catalog/sync-runs` | SyncInput below | 202 `{id,status:"RUNNING"}`; poll ID; actual final status can already have changed |
| GET | `/admin/catalog/sync-runs` | none | newest 50 SyncRun DTOs |
| GET | `/admin/catalog/sync-runs/:id` | run UUID | SyncRun DTO |
| GET | `/admin/catalog/health` | none | `{botHealth,supplierHealth,lastSuccessfulSyncAt,latestRun}` |

Unknown list query keys and unknown mutation fields are rejected. Search matches shop and supplier title, case-insensitive. Stable ordering: shop sort_order then internal UUID. `total` is the count after search/category/derived-status filtering; empty page returns items=[] with the true total. Queries matching >10,000 candidates fail with 422 CATALOG_QUERY_TOO_BROAD. Run list is deliberately capped rather than pretending to offer an unimplemented pagination cursor. Only supplier product listing uses upstream page/limit; Admin filtering is against the local read model.

```json
{"version":1,"title":"Tên shop","description":"Mô tả shop","salePriceVnd":50000,"isPublished":false}
```

Editable fields: `title` (trimmed 1..300), `description` (string <=10000 or null), `salePriceVnd` (positive safe integer VND or null), `isPublished` (boolean), `sortOrder` (integer +/-100000), `minimumMarginBps` (integer 0..10000). `version` is required; use the last read version, not a guessed timestamp. Clearing price requires unpublished state. The publish guard applies only to a real `false -> true` activation. A `true -> true` edit may update shop title, description or price while supplier data is temporarily ineligible; `effectiveSellable` remains false and customer/bot projections stay fail-closed until a fresh valid supplier state is available. Successful admin edit increments version and records actor, changed field names, old/new price and publish state; it also acknowledges the currently validated source cost. Supplier sync does not increment shop version or overwrite these fields.

SyncInput is exactly one of:

```json
{"kind":"FULL"}
{"kind":"BALANCE"}
{"kind":"PRODUCT","productId":"p_synthetic"}
{"kind":"PARTIAL","search":"query","categoryId":"42","inStockOnly":true}
```

`productId` and PARTIAL `categoryId` are supplier external IDs; Admin list `categoryId` is an internal UUID. FULL cannot carry filters. PRODUCT refresh calls supplier detail and fills its description; it does not alter shop-facing overrides. Partial failure produces a FAILED run with page progress and zero committed writes, not a successful partial catalog. No POST is sent upstream by any trigger.

## DTOs and null semantics

Product:

```ts
{
 id: string; title: string; description: string|null;
 categoryId: string|null; categoryName: string;
 salePriceVnd: number|null; supplierCostVnd: number|null;
 availableStock: number|null;
 stockStatus: 'IN_STOCK'|'OUT_OF_STOCK'|'UNKNOWN';
 status: 'ACTIVE'|'DISABLED'|'OUT_OF_STOCK'|'UNKNOWN';
 isPublished: boolean; effectiveSellable: boolean;
 lastSyncedAt: string; updatedAt: string; version: number; sortOrder:number;
 marginVnd: number|null; marginBps: number|null; minimumMarginBps: number;
 warnings: string[];
 supplier: {externalId:string;title:string;description:string|null;active:boolean};
}
```

All timestamps are UTC ISO strings. VND is an integer within JS safe range; SQL bigint is range-checked before DTO conversion. `salePriceVnd=null` means not configured; it is never 0 in the backend. Stock null is unknown, 0 is known empty. Margin may be negative. `title/description` are the shop content; `supplier.*` is source content and admin-only. Missing category maps categoryId=null and categoryName='Chưa phân loại'. `isPublished` is saved intent, not an availability promise. ACTIVE requires published + all effective guards; disabled supplier maps DISABLED; published stock=0 maps OUT_OF_STOCK; other guard failures map UNKNOWN.

Warnings: PRICE_REQUIRED, COST_UNKNOWN, MARGIN_BELOW_MINIMUM, COST_INCREASE_REVIEW_REQUIRED, SUPPLIER_DATA_STALE, SUPPLIER_UNAVAILABLE, STOCK_UNKNOWN, OUT_OF_STOCK. `effectiveSellable=false` if any warning exists or publish is false. All payment/purchase entry points remain disabled despite product configuration.

Category: `{id,name,active,productCount,lastSyncedAt:string|null}`. Product count includes retained unavailable rows; it does not claim live supplier stock. No external IDs needed by the UI are inferred from names.

Wallet:

```ts
{
 supplierBalanceVnd:number|null; supplierBalanceCheckedAt:string|null;
 lowBalanceThresholdVnd:number; isLowBalance:boolean|null;
 freshness:'FRESH'|'STALE'|'UNKNOWN'; lastErrorCode:string|null;
 recentTransactions:[];
}
```

Balance null/UNKNOWN means never successfully checked. STALE means TTL exceeded or the latest BALANCE run failed; last known amount remains available. Low balance is unknown until a validated snapshot exists; never present null as a confirmed zero balance. `recentTransactions=[]` means P02 does not import supplier transaction history. Error/freshness must remain visible even when showing last known amount. Threshold comes from SUPPLIER_LOW_BALANCE_THRESHOLD_VND; P02 has no mutation for this setting.

SyncRun: `{id,kind,status,startedAt,completedAt,pages,productsSeen,productsWritten,categoriesSeen,unavailableCount,errorCode,durationMs}`. kind=FULL/PARTIAL/PRODUCT/BALANCE; status=RUNNING/SUCCEEDED/FAILED. CompletedAt/error/duration nullable while running. Seen counters can survive a failed scan; written remains zero if the catalog transaction rolled back. Last successful full timestamp is separate from the latest run. `botHealth='UNKNOWN'` until an actual bot heartbeat contract exists. Supplier health uses successful FULL freshness and the latest failure, never the static demo Online value.

## Errors

| HTTP | Codes / behavior |
|---|---|
| 400 | INVALID_QUERY, INVALID_ID, INVALID_PRODUCT_PATCH, INVALID_SYNC_REQUEST |
| 401 | admin_auth_required (missing, invalid, expired token, inactive/non-admin subject or unavailable verifier) |
| 404 | PRODUCT_NOT_FOUND, SYNC_RUN_NOT_FOUND |
| 409 | STALE_PRODUCT_VERSION, SYNC_ALREADY_RUNNING |
| 422 | PUBLISH_VALIDATION_FAILED, CATALOG_QUERY_TOO_BROAD |
| 503 | SUPPLIER_CONFIG_OR_CONSENT_MISSING, SYNC_SHUTTING_DOWN |
| 500 | CATALOG_INTERNAL_ERROR, MONEY_OUT_OF_RANGE; no raw DB/provider message |

Failed sync error_code may be SUPPLIER_UNAUTHORIZED, SUPPLIER_HTTP_403/429/5xx, SUPPLIER_TIMEOUT, SUPPLIER_NETWORK_ERROR, SUPPLIER_INVALID_JSON/SCHEMA/PAGINATION, PAGINATION_CHANGED, DUPLICATE_EXTERNAL_ID, INCOMPLETE_PAGE, PAGE_LIMIT_REACHED, EMPTY_CATALOG, SUSPICIOUS_CATALOG_SHRINK, PROCESS_INTERRUPTED, SYNC_ABORTED or SYNC_INTERNAL_ERROR. These are run outcomes returned by polling, not a retroactive change to 202.

## Mapping Gemini P02 UI

Observed read-only types: `apps/admin/src/types/dashboard-view.ts`, including P02 `isPriceConfigured`, price/margin notes, BalanceFreshness, CatalogSyncInfo and settings extensions. No baseline field was silently renamed.

| UI field | Backend mapping / integration decision |
|---|---|
| AdminProduct id/title/categoryName/cost/stock/status/lastSyncedAt | same named DTO fields |
| customTitle / description | shop `title`; `description ?? ''` only as a text control value, never source description |
| salePriceVnd (UI number) + isPriceConfigured | backend price is nullable. Preferred future UI type is number|null; if legacy UI needs sentinel 0, map only in display adapter with `isPriceConfigured=false`. Never send 0 to PATCH or infer free price |
| supplierPriceChangeNote | localize COST_INCREASE_REVIEW_REQUIRED; do not fabricate a numeric delta not supplied by this DTO |
| marginWarning | localize warnings, show marginVnd/marginBps; do not hide negative margins |
| updateProductPrice / toggleProductStatus | PATCH with explicit isPublished and current version. Never blind toggle after stale read; refetch on 409 |
| P02 updateProduct / syncCatalog | map customTitle -> title and requested ACTIVE/DISABLED -> explicit isPublished; use saved version. Start FULL at `/admin/catalog/sync-runs`, poll its ID. UI handoff's proposed `/api/admin/catalog/sync` and `/api/admin/products/:id` are BFF suggestions, not implemented backend paths |
| UI stock labels | null means unknown. The current demo's “Không giới hạn” must not be used for a real null stock value |
| wallet BalanceFreshness | lastErrorCode -> 'error'; FRESH -> 'fresh'; STALE or UNKNOWN -> 'stale'. Keep balance null and display not checked; UI boolean isLowBalance needs a nullable contract or explicit unknown-state guard |
| lastKnownGoodBalanceVnd / errorNote | supplierBalanceVnd / localized lastErrorCode; no raw provider text |
| wallet recentTransactions | empty, no fabricated top-up/purchase/refund history |
| CatalogSyncInfo status | RUNNING -> running, SUCCEEDED + fresh -> success, FAILED -> failed, TTL stale -> stale, never checked -> idle. Do not map failed full scan to success/partial catalog |
| CatalogSyncInfo total/active/outOfStock/attention | derive from complete local paginated data; page item counts are not global counts |
| catalogLastSyncedAt / lastSyncedAt | catalog health lastSuccessfulSyncAt is nullable; do not invent the current timestamp |
| settings sync interval/auto flag | deployment ENV, read configuration in a later reviewed settings endpoint; no write API here |
| Overview financial/order KPIs, orders/customers, settings mutation | outside P02. Do not replace demo values with invented zeros or expose a fake live overview |

Gemini can implement a typed server provider against this document after its auth/session wiring is ready. It must not import server runtime modules into client bundles. Shared DTO types can be copied/type-imported once the UI dependency is explicitly added by its owner. Render supplier-derived strings as text, not trusted HTML.

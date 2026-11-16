# CanBoSo catalog backend handoff for Gemini UI

Backend catalog plumbing is ready for the Admin UI. The existing `catalog/products` endpoint remains the **store catalog**: it only returns rows in `store_products`, so an offer that has not been imported is never presented as a sellable product.

## Endpoints

All paths below are reached through the Admin BFF (`/api/admin/...`). The BFF owns the session, origin and CSRF checks. Browser code must not call the API origin directly.

| Purpose | Method and path | Query/body | Result |
| --- | --- | --- | --- |
| Store products | `GET /catalog/products` | `supplierId=sumistore\|canboso`, `page`, `limit`, `search`, `categoryId`, `status`, `sort` | `CatalogProductPage`; server filters before pagination |
| Store stats | `GET /catalog/products/stats` | `supplierId`, `search`, `categoryId` | `CatalogProductStatsDto` in the same scope as the table |
| Categories | `GET /catalog/categories` | optional `supplierId` | CanBoSo currently returns `[]` because source offers have no store category |
| Raw source offers | `GET /catalog/offers` | `supplierId`, `search`, `imported=true\|false`, `page`, `limit` | `CatalogSourceOfferPage`; exact source price is `{amount,currency}` string |
| Import draft | `POST /catalog/offers/:offerId/import` | `{}` | `{storeProductId,created}`; idempotent |
| Supplier health | `GET /catalog/suppliers/:supplierId/health` | none | configured/freshness/fetchedAt/lastAttemptAt/errorCode |
| Supplier sync | `POST /catalog/suppliers/:supplierId/sync` | `{}` | SumiStore returns `mode=RUN` and a run id; CanBoSo returns `mode=SNAPSHOT` |

`CatalogProductDto` contains `supplierId`, `supplier`, `isPublished`, `effectiveSellable`, `warnings`, `salePriceVnd`, `supplierCostVnd`, `stockStatus` and `lastSyncedAt`. For an imported CanBoSo draft, sale price stays `null`, publication stays `false`, and purchase controls remain disabled until a separate deployment enables them.

## UI behavior

1. Keep a single `supplierId` state in the URL and include it in the product list query, stats query, categories query and query-cache key. Do not filter only the current page in React.
2. Render `/catalog/products` as the store-product table. A CanBoSo row here is an imported draft and therefore has a real `storeProductId`/product `id`.
3. Add a separate “Nguồn CanBoSo” view backed by `/catalog/offers`. Show `price.amount` as a string with its currency; do not convert USD or fractional VND to `salePriceVnd`.
4. Use `imported` and `storeProductId` to show “Đã nhập bản nháp”. The import action is safe to repeat; after success refetch offers and products.
5. Display `warnings` and source freshness; the versioned product PATCH remains the authoritative publish check. An unpublished draft has `effectiveSellable=false` even after valid edits, so do not use that field alone to permanently disable its publish action. Explain the missing gates returned as `PUBLISH_VALIDATION_FAILED`/`reasonCodes`. Never treat an offer price as the website sale price.
6. Sync buttons call `/catalog/suppliers/sumistore/sync` or `/catalog/suppliers/canboso/sync`; they must not send a CanBoSo product id to the legacy SumiStore sync endpoint.
7. Health cards call the supplier health endpoint and use `refreshAvailableAt`/`errorCode` for cooldown and `CANBOSO_NOT_CONFIGURED` states. Avoid duplicate requests by sharing the same query key and aborting stale requests.

## Deployment

Apply `supabase/migrations/0052_canboso_catalog_drafts.sql` after `0051_canboso_checkout_inputs.sql`. It permits binding a disabled CanBoSo offer to an unpublished draft while preserving all purchase/publication guards.

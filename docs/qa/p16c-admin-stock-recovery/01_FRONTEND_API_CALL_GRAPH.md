# Frontend to database call graph

## Products and stock

`apps/admin/src/app/products/page.tsx` -> `LiveAdminDataProvider.getCatalogProducts/getCatalogProductStats/getCatalogHealth` -> `/api/admin/catalog/products`, `/stats`, `/health` -> BFF authenticated server client -> `apps/api/src/catalog-routes.ts` -> `CatalogRepository.list/stats/health` -> `supplier_products`, `store_products`, `catalog_sync_runs`.

The product sync button calls `POST /api/admin/catalog/sync-runs` with `{kind:'PRODUCT', productId:<supplier external id>}`. Full sync polls `GET /api/admin/catalog/sync-runs/:id` and refreshes only after `SUCCEEDED`. The source filter now uses `stockStatus`, so disabled stock-zero products remain visible in `OUT_OF_STOCK` and `UNKNOWN` never becomes zero.

## Fulfillment

`apps/admin/src/app/fulfillment/page.tsx` -> provider `getFulfillments/getFulfillment/getFulfillmentHealth/getFulfillmentMetrics` -> `/api/admin/fulfillment...` -> `apps/api/src/fulfillment-routes.ts` -> `FulfillmentReadRepository.list/detail/health/metrics` -> PostgreSQL orders, supplier purchases, reconciliation cases, jobs and audit/events.

`?status=RECONCILING` is forwarded as the exact allowlisted enum. Detail reload maps the complete DTO back into the drawer, preserving independent payment, purchase and delivery states.

## Owner mutations

Drawer -> `LiveAdminDataProvider.manualReviewFulfillment/retryFulfillmentDelivery` -> BFF `POST /api/admin/fulfillment/:id/{manual-review,retry-delivery}` -> `AdminServerClient` -> Fastify route -> role check and repository action. BFF requires same-origin session/CSRF, JSON content type and an empty object. Backend performs the final row/job lock and state eligibility check.

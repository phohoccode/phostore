# ROOT CAUSE AND FIXES

## 1. Product KPI counts changed with tab/page (P1)

**Repro:** `products/page.tsx` computed `activeProducts`, `outOfStockProducts` and `attentionProducts` from `products`, which is only the current API page/filter. Switching tabs or page changed global cards.

**Cause:** page-local derivation was presented as a catalog-wide snapshot.

**Fix:** added `CatalogProductStatsDto`, `CatalogRepository.stats()`, `GET /catalog/products/stats`, server BFF/provider forwarding, and a stable stats state in the page. The UI shows `—` while the snapshot is unavailable rather than a fake zero.

## 2. UNPRICED/ATTENTION filters were page-local (P1)

**Repro:** a matching row on page 2 was omitted or a page with no local match appeared empty despite a non-zero global count.

**Cause:** API request omitted these filters and React filtered the already paginated array.

**Fix:** list schema accepts the derived statuses; repository applies them before slicing and returns the correct total. The page sends the selected status and no longer re-filters locally.

## 3. Sort controls did not sort the full result set (P1)

**Repro:** selecting price/profit/stock sort only reordered the loaded page; page boundaries stayed in default order.

**Cause:** sort was local-only and absent from the API query.

**Fix:** added bounded `sort` query contract, repository sorting before pagination, BFF/provider serialization, and page query wiring. Existing visual controls are unchanged.

## 4. Sync history collection was not reachable through the Next BFF (P2)

**Repro:** authenticated `GET /api/admin/catalog/sync-runs` returned `404 ADMIN_ROUTE_NOT_FOUND` although Fastify exposed the collection route.

**Fix:** added the exact collection forwarding method to `AdminServerClient`, provider, and BFF. The existing ID polling route remains unchanged.

## 5. Mutation snapshot freshness (P2)

After successful product PATCH/status changes, the page re-reads the real stats endpoint. Failed mutations do not update cards.

## Regression coverage

API catalog tests cover stats values and derived status filtering. Existing admin-server, API, and Admin resilience/security suites continue to cover auth, request cancellation, retry bounds, conflict handling and no synthetic fallback behavior.

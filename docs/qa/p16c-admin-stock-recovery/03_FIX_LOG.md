# Fix log

- `apps/admin/src/app/api/admin/[...path]/route.ts`: replaced direct mutation fetch with typed authenticated `AdminServerClient` calls, strict JSON `{}` validation and response-shape validation.
- `packages/admin-server/src/index.ts`: added typed manual-review and retry-delivery methods with the existing authenticated request policy.
- `apps/admin/src/app/products/page.tsx`: product stock check now uses supplier external ID, sets updating state and waits for the polled run; URL status/search state is honored.
- `packages/catalog/src/repository.ts`: OUT_OF_STOCK filtering/statistics use source `stock_status`, independent of Owner `sellable` status.
- `packages/fulfillment/src/read.ts` and `packages/contracts/src/fulfillment.ts`: paid-undelivered health count includes PAID non-delivered orders, including RECONCILING.
- `apps/admin/src/lib/order-view.ts` and `StatusBadge.tsx`: ambiguous/purchase failures are not falsely labeled confirmed OOS; unknown, stale and insufficient quantity remain distinct.
- Fulfillment/order drawers: detail mapping, Owner gating, action locking and post-mutation refresh were corrected.
- Added isolated regression tests and the browser harness; UI layout/theme was preserved.

# Admin search and debounce audit

Audit date: 2026-11-04. The audit covers the current Admin source and keeps the existing JSX and visual states intact.

| Route/component | Raw state | Committed value | Request/behavior | Result |
|---|---|---|---|---|
| `/products` `apps/admin/src/app/products/page.tsx` | `search` | `useDebouncedValue(search, 350)` | `GET /api/admin/catalog/products?page&limit&search&categoryId&status` | Fixed: one server query after the burst; existing rows stay mounted while revalidating; stale response is aborted. |
| `/orders` page | `search` | `useDebouncedValue(search, 350)` | `GET /api/admin/orders?page&limit&search&status` | Fixed: server search is debounced and page resets only when the committed query changes. |
| `/orders` `OrdersTable` | shared `search` state | `useDebouncedValue(search, 350)` | Same `GET /api/admin/orders?...&search=` as the page toolbar; the table input is wired to the parent query state | Fixed: both order search inputs use the real server query; no hidden current-page-only search remains. |
| `/customers` | `search` | `useDebouncedValue(search, 350)` | `GET /api/admin/customers?page&limit&search` | Fixed: server search is debounced and page reset is committed-query based. |
| `/payments` | `searchQuery` | `useDebouncedValue(searchQuery, 350)` | Local filtering of the loaded payment page | Debounced local filter; no payment search parameter exists in the Fastify contract, so no fake server endpoint was added. |
| `/fulfillment` | `searchQuery` | `useDebouncedValue(searchQuery, 350)` | Local filtering of the loaded fulfillment page | Debounced local filter; no fulfillment search parameter exists in the Fastify contract, so the limitation is documented rather than faked. |
| Header quick search | `searchQuery` | submit action | `router.push('/orders?search=...')` | Intentional explicit submit; it does not navigate per keystroke. Orders synchronizes the URL value into its raw state. |

The reusable implementation is `apps/admin/src/lib/use-debounced-value.ts`. It cancels its timer on a new value or unmount. Query effects abort their previous `AbortController`; aborted responses do not update state. Products now distinguishes first load from revalidation, so typing does not replace the entire page with `ProductsLoadingSkeleton`.

The backend contracts remain unchanged. Empty strings are omitted by the provider, `URLSearchParams` performs encoding for Unicode and special characters, and page/limit remain bounded by the existing API validators.

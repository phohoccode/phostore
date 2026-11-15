# P03 public catalog API contract

All endpoints are anonymous `GET` requests on the existing Fastify API. Responses use `{ data, requestId }`; errors use `{ error: { code }, requestId }`. Successful public responses use a short shared cache policy (`public, max-age=30, stale-while-revalidate=60`); error responses are `no-store`. Database failures are 5xx and are never converted to an empty list.

## Endpoints

| Method | Path | Authentication | Cache | Purpose |
| --- | --- | --- | --- | --- |
| GET | `/catalog/home` | none | 30s + SWR 60s | Public categories plus first 12 products |
| GET | `/catalog/categories` | none | 30s + SWR 60s | Active categories containing public products |
| GET | `/catalog/products` | none | 30s + SWR 60s | Search, filter, sort and page public products |
| GET | `/catalog/products/:slug` | none | 30s + SWR 60s | Public detail; hidden/invalid is 404 |

`/catalog/products` accepts `q` (or compatibility alias `search`), `category` (`category-{uuid}` or UUID), `availability` (`AVAILABLE|OUT_OF_STOCK|UNKNOWN`), `page` (default 1, max 100000), `limit` (default 24, max 100), and `sort` (`newest|price_asc|price_desc`, default `newest`). The effective offset is capped at 10,000 rows; deeper requests return 400 `INVALID_QUERY`. Unknown parameters, overlong search and invalid values return 400 `INVALID_QUERY`. Search is trimmed, escaped for LIKE wildcards and bounded to approved storefront title/description; supplier names/descriptions are never searched. Count and page are calculated in one SQL statement from the same snapshot. Ordering has an ID tie-breaker. Anonymous traffic is bounded at 600 requests per IP per minute and 16 concurrent catalog reads using shared PostgreSQL state.

Example (docs-only; never copy to runtime fixtures):

```json
{
  "data": {
    "items": [{
      "id": "00000000-0000-4000-8000-000000000001",
      "slug": "product-00000000-0000-4000-8000-000000000001",
      "title": "Visible product",
      "shortDescription": "Short public description",
      "description": "Public description",
      "category": {"id":"00000000-0000-4000-8000-000000000010","slug":"category-00000000-0000-4000-8000-000000000010","name":"Games","productCount":1},
      "priceVnd": 150000,
      "currency": "VND",
      "availability": "AVAILABLE",
      "stockFreshness": "FRESH",
      "lastSyncedAt": "2026-11-14T00:00:00.000Z"
    }],
    "page": 1, "limit": 24, "total": 1, "hasNext": false
  },
  "requestId": "docs-only-request-id"
}
```

The public DTO intentionally excludes supplier IDs/names/descriptions, supplier cost, margin, internal warnings, sellable flags, versions, raw metadata, API credentials, customer/order data and fulfillment payloads. `priceVnd` is an integer configured sale price; zero, null and negative values are excluded. `availability=UNKNOWN` means stock is unknown or the supplier snapshot is stale. No image URL is emitted because the current schema has no approved public image field. UI should use its neutral fallback.

Visibility requires `store_products.sellable=true`, a positive sale price, active supplier, approved title audit and an active public category when a category is assigned. Unclassified products remain available in All Products. Description is emitted/searchable only after an explicit description audit. Availability prefers a newer verified preflight observation for 45 seconds; an expired newer preflight becomes `UNKNOWN` and never falls back to an older snapshot. If there is no newer preflight, the supplier snapshot is used only while it is within the configured freshness window. Checkout, cart, reservation, reviews, ratings, voucher, supplier selection and payment are out of scope for P03.

Slug policy is deterministic and ID-compatible: `product-{store product UUID}` and `category-{category UUID}`. It avoids collisions and remains stable across title edits. A future human-readable slug needs an additive migration and redirect decision.

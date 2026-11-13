# P03 Catalog audit

Audit date: 2026-11-14. Scope is the existing Fastify API, shared catalog repository and PostgreSQL migrations. No production database was inspected or changed.

| AS-IS | GAP | CHANGE | RISK | TEST EVIDENCE |
| --- | --- | --- | --- | --- |
| Catalog routes existed only below `/admin`; `CatalogRepository` returned supplier cost, margin, warnings and internal IDs. | Website had no anonymous catalog contract. | Added root public GET routes backed by a separate public projection. | Public projection depends on the current catalog approval audit convention. | `apps/api/src/catalog.test.ts` public projection test. |
| `store_products` has stable UUID, display fields, sale price and sellable flag; no slug/image columns. | No persisted public slug or validated image source. | Stable slugs are deterministic `product-{store_products.id}` and category slugs are `category-{categories.id}`. Image is omitted. | A future slug/image migration needs a reviewed forward migration and redirect policy. | Detail lookup and slug collision/invalid slug behavior covered by route test. |
| Supplier stock has `IN_STOCK`, `OUT_OF_STOCK`, `UNKNOWN` and `synced_at`. | Freshness semantics were admin-only. | Public availability maps stale or unknown snapshots to `UNKNOWN`; never claims stock. | Availability can change before checkout (P04 responsibility). | DTO assertions include availability and freshness. |
| Public visibility is represented by sellable, positive sale price, active supplier, approved title audit and supplier freshness. | No single public query enforced all gates. | SQL projection applies every gate before count/order/pagination. | Approval audit metadata is part of existing P02/P07 business contract. | Hidden/no-price/unapproved records are excluded and direct slug returns 404. |
| One canonical `DATABASE_URL`; API does not auto-migrate. | Production schema/config status cannot be inferred from source. | No production migration or runtime mock added. | Deployment must apply existing migrations before enabling routes. | Isolated PostgreSQL migrations used by API tests. |

Source of truth mapping: SKU is supplier identity retained internally; public identity is the stable store product UUID slug. Title/description/price/sellable come from `store_products`; category and stock from the joined category/supplier rows; currency is fixed `VND`; image data is currently absent and therefore omitted.

Admin routes remain under `/admin/catalog/*` with their existing DTO and authorization. Public routes do not reuse the Admin BFF or service-role credentials.

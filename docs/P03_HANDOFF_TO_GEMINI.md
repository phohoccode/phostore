# P03 handoff to Gemini

Use only the public contract in [`P03_CATALOG_API_CONTRACT.md`](./P03_CATALOG_API_CONTRACT.md):

- `/catalog/home` for `/`;
- `/catalog/categories` and `/catalog/products` for `/products`;
- `/catalog/products/:slug` for `/products/[slug]`.

Use `PublicCatalogProduct` and `PublicCatalogProductPage` from `@sumistore/contracts`. Render VND as an integer amount, show an availability label from the enum, and use a neutral image fallback because `imageUrl` is absent in the current data model. Do not infer availability from price or make purchase actions in P03.

Backend boundaries: do not call `/admin/*`, add browser credentials, expose supplier fields, change visibility gates, or implement cart/checkout/payment/reservation. Existing account and Admin routes remain unchanged.

QA completed in `P03_CATALOG_QA_RESULTS.md`. Browser E2E against a deployed website and production Supabase were not run from this workspace; production schema/config readiness remains an operator gate.

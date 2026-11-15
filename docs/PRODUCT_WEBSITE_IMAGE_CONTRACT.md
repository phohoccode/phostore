# Product Website image contract

## Audit and scope

- Stable owner: `store_products.id` UUID; supplier identity is separate in `supplier_products`.
- `CatalogSync` upserts source rows and inserts shop rows with `ON CONFLICT DO NOTHING`; it must never update Website image state.
- Admin API: Fastify V1 `/admin/catalog/products`; verifier checks Supabase bearer and active `admin_users` membership. Browser mutations go through the allowlisted Next `/api/admin` BFF with server session, exact origin and session-bound CSRF.
- Public Website DTO already has `imageUrl`; card/detail already render it with a fallback. Bot uses `packages/customer` projections, not the public Website catalog DTO.
- No existing Storage adapter/media model found. Reuse `SUPABASE_URL` and `SUPABASE_SECRET_KEY` (or legacy `SUPABASE_SERVICE_ROLE_KEY`); no new credentials or runtime variables.

## Implementation contract (before code)

- Add nullable `store_products.website_image_path` with a product-bound key constraint; only storage keys persist, never image bytes or signed URLs.
- Bucket: `product-images`, public read; no anon/authenticated write/delete policies. Server uses its existing secret key. Provisioning is a separate operator action, never automatic production migration.
- Key: `<store-product-uuid>/<random-uuid>.webp`; replace always creates a distinct URL.
- `PUT /admin/catalog/products/:id/website-image`: raw JPEG/PNG/WebP bytes, max 5 MiB. Require `If-Match: "<product-version>"`. Decode, reject invalid/animated/oversized images, normalize to WebP, auto-orient, strip metadata, fit inside 1200×1200 without cropping/enlargement.
- `DELETE /admin/catalog/products/:id/website-image`: no body; same `If-Match` requirement. Remove only this product's image association.
- Both return `{data:{productId,websiteImageUrl:string|null,version},requestId}`. Stale version is 409 `STALE_PRODUCT_VERSION`.
- Exact browser BFF equivalents: `/api/admin/catalog/products/:id/website-image`; reject browser Authorization; require admin session, CSRF and exact origin. No generic proxy.
- Admin catalog list/detail add `websiteImageUrl`; Website list/detail/home return existing `imageUrl` as public URL or null. Bot DTO/rendering remains unchanged.
- Storage upload precedes DB reference update. Serialize product writes with row locks/version checks; never delete an old object before commit. Cleanup must verify the path is unreferenced. Ambiguous commit/cleanup failure retains an object for safe later cleanup rather than breaking a referenced image.
- Public catalog HTTP responses and Next fetches use no-store after this feature, avoiding stale catalog URLs; object URLs are immutable per version.
- UI upload controls are a Gemini handoff, per task guardrail; only data/client integration and existing image consumers are in this change.

## QA and operator handoff

Results, Storage provisioning, frontend request examples, rollback and known limitations are recorded in `PRODUCT_WEBSITE_IMAGE_QA.md` after implementation.

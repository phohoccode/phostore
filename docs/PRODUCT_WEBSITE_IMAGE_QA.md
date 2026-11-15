# Product Website Image QA and operator handoff

## What changed

The Website image is owned by `store_products.id` and is stored as a nullable
`website_image_path`. The database never stores image bytes, signed URLs, or
service credentials. Supplier sync continues to update supplier/catalog fields
without touching this column.

Files are normalized on the API server with Sharp to metadata-free WebP,
auto-oriented, limited to 1200×1200 without enlargement, and accepted only when
the complete JPEG, PNG, or WebP container decodes successfully. SVG, GIF/APNG,
animated WebP, malformed/polyglot files, oversized files, and pixel bombs are
rejected.

Implementation files:

- DB/setup: `supabase/migrations/0040_product_website_image.sql`,
  `supabase/storage/product-images.sql`.
- Catalog: `packages/catalog/src/website-image.ts`,
  `website-image-storage.ts`, `repository.ts`, `runtime.ts`, `index.ts`,
  `packages/catalog/package.json`, `packages/contracts/src/catalog.ts`.
- API/client/BFF: `apps/api/src/catalog-routes.ts`, `apps/api/src/index.ts`,
  `packages/admin-server/src/index.ts`,
  `apps/admin/src/app/api/admin/[...path]/route.ts`,
  `apps/admin/src/lib/server/admin-bff-policy.ts`,
  `apps/admin/src/lib/server/catalog-api.ts`,
  `apps/admin/src/lib/admin-data-provider.ts`.
- Build/config: `.env.example`, `Dockerfile`, `compose.production.yml`,
  `apps/admin/next.config.mjs`, `pnpm-lock.yaml`.
- Tests: `packages/catalog/src/website-image.test.ts`,
  `website-image-storage.test.ts`, `apps/api/src/catalog-website-image.test.ts`,
  `apps/admin/src/lib/product-website-image.test.ts`,
  `packages/customer/src/index.test.ts`, `apps/bot/src/ui-catalogue.test.ts`.
- Contract/handoff: this document and `PRODUCT_WEBSITE_IMAGE_CONTRACT.md`.

No Admin upload drawer UI was added: Gemini owns those controls per the task.
Existing storefront cards/detail already consume `imageUrl` and render their
existing fallback when it is null.

## Database and Storage setup

Apply `supabase/migrations/0040_product_website_image.sql` through the normal
local/staging migration process. Do not run it against production from this
worktree. Provision `product-images` using the reviewed SQL in
`supabase/storage/product-images.sql` (public read only; no public write or
delete). The API writes and removes objects with the existing server-only
`SUPABASE_SECRET_KEY` (or legacy `SUPABASE_SERVICE_ROLE_KEY`). The browser must
never receive that key.

The object key is `<store-product-uuid>/<random-uuid>.webp`. Every replacement
gets a new key, so immutable CDN/browser caching cannot serve the previous
image. Orphaned objects after an ambiguous commit or temporary cleanup failure
are retained safely; operators can remove only unreferenced keys after checking
`store_products.website_image_path`.

The build environment must receive the same non-secret `SUPABASE_URL` as the
API runtime. `compose.production.yml` passes it as an Admin build argument so
Next Image accepts only that project's public bucket paths. After provisioning,
verify on staging that anonymous public GET works, authenticated browser
write/delete fails, and the API server can upload. No production provisioning
was executed during implementation.

## Endpoints

Browser clients call the allowlisted Next BFF:

```text
PUT    /api/admin/catalog/products/:id/website-image
DELETE /api/admin/catalog/products/:id/website-image
```

Both require the server admin session, exact Origin, session-bound
`x-csrf-token`, and `If-Match: "<integer version>"`. PUT sends raw bytes with
`Content-Type: image/jpeg`, `image/png`, or `image/webp`; DELETE has an empty
body. Browser `Authorization` headers and traversal/invalid UUID paths are
rejected. The Fastify V1 equivalents are under `/admin/catalog/products/...`.

Successful responses are:

```json
{
  "data": {
    "productId": "00000000-0000-4000-8000-000000000001",
    "websiteImageUrl": "https://project.supabase.co/storage/v1/object/public/product-images/00000000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000002.webp",
    "version": 2
  },
  "requestId": "..."
}
```

Stale versions return `409 STALE_PRODUCT_VERSION`; invalid media returns 400 or
415; an unavailable or incorrectly provisioned bucket returns 503. Public
catalog list/detail/home and Admin catalog DTOs expose `imageUrl` or
`websiteImageUrl` as `string | null`. Public responses are `no-store`.

Frontend contract (Gemini): use
`LiveAdminDataProvider.uploadCatalogProductImage(id, currentVersion, file)` and
`removeCatalogProductImage(id, currentVersion)`. Replace the displayed URL and
product version with the returned values; on 409 reload product detail before
asking the user to retry. These helpers clear cached product pages after
success; the BFF revalidates `/`, `/products`, and `/products/[slug]`. Other
already-open browser tabs can retain their current product list until their
normal refetch/cache TTL (120 seconds). No image bytes or credentials should be
persisted in localStorage.

## Verification performed

The following isolated tests were run with local PostgreSQL and synthetic
Storage adapters:

```text
pnpm --filter @sumistore/catalog exec tsx --test src/website-image.test.ts
pnpm --filter @sumistore/catalog exec tsx --test src/website-image-storage.test.ts
pnpm --filter @sumistore/api exec tsx --tsconfig tsconfig.json --test src/catalog-website-image.test.ts
pnpm --filter @sumistore/admin exec tsx --tsconfig tsconfig.json --test src/lib/product-website-image.test.ts
pnpm --filter @sumistore/customer exec tsx --tsconfig tsconfig.json --test src/index.test.ts
pnpm --filter @sumistore/bot exec tsx --tsconfig tsconfig.json --test src/ui-catalogue.test.ts
pnpm --filter @sumistore/admin-server test
```

They cover permissions/IDOR, CSRF and origin policy at the BFF contract,
format and container validation, size and dimension limits, replace/remove,
stale versions, concurrent writes, Storage/DB failure, cleanup failure,
ambiguous commit, and supplier resync preservation. Customer link regression
coverage also verifies a Telegram link still opens and downloads when an
unrelated Customer Auth session is present. All passed on 2026-11-15:
catalog/image/Storage 6/6; image API 3/3; image BFF/client 2/2;
Customer repository 15/15; Bot renderer 6/6; admin-server 16/16.
The combined Customer Auth/link/BFF run passed 42/42.

The following checks also passed:

```text
pnpm --filter @sumistore/catalog typecheck
pnpm --filter @sumistore/api typecheck
pnpm --filter @sumistore/admin-server typecheck
pnpm --filter @sumistore/admin typecheck
pnpm --filter @sumistore/admin lint
pnpm --filter @sumistore/admin build
git diff --check
```

Targeted root ESLint checks for the changed Catalog/API/admin-server and Bot
test sources passed. Prettier checks for the new image sources/tests and this
document passed. The Admin build compiled, checked lint/types, generated all
48 static pages, and included the dynamic image BFF and Telegram-link routes.

Real Supabase credentials, production bucket policies, CDN behavior, and a
production upload were intentionally not tested here. Container image build
on Linux/Alpine and real CDN behavior still need staging verification; the
local build ran on Windows. No real payment, supplier purchase, commit, push,
or deploy was performed.

## Acceptance audit

| Requirement                                          | Evidence                                                                                         |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Valid Admin upload/replace/remove; product isolation | API verified-membership tests, BFF session/CSRF/origin tests, concurrent DB integration test     |
| Storage key only; safe public assets                 | Additive migration constraint, server-only REST adapter, public URL/config tests                 |
| Website list/detail/home expose URL                  | Real DB catalog test checks all projections and bounded query counts                             |
| Missing image works                                  | Nullable field and null projection tests; existing storefront fallback retained                  |
| Bot isolation                                        | Customer DTO equality before/after image metadata; Bot screen equality with extra Website fields |
| Verification and handoff                             | Tests/checks above; operator setup, rollback and real-infrastructure limits below                |

## Rollback

Stop using the BFF controls and revert the application release. Leave the
nullable column and Storage objects in place so existing catalog reads remain
safe. If the feature is permanently removed, first verify no
`website_image_path` references remain, then archive/delete only unreferenced
objects and remove the column/bucket through a separately reviewed migration.

For orphan cleanup, pause image mutations, enumerate bucket object keys older
than the maintenance window, and compare them with
`SELECT website_image_path FROM store_products WHERE website_image_path IS NOT NULL`.
Restrict candidates to the exact UUID/UUID.webp key format; recheck that each
candidate is unreferenced immediately before deletion and retain a backup or
deletion manifest. Resume mutations after the pass. Do not delete an object
solely because an API upload returned an error: a lost COMMIT response can mean
the reference was successfully committed. No automated janitor runs in this
release, so cleanup failures can temporarily increase Storage usage.

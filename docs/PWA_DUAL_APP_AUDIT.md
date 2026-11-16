# PhoStore dual PWA audit and release checklist

## Audit result

The Next.js 14 App Router serves the customer storefront and the admin area from
one app. The root layout previously advertised one shared manifest everywhere,
and that manifest was still branded **SumiStore Admin** with `/admin` as its
launch URL. The root layout also supplied the Admin Apple title. Admin auth is
already contained by the `/admin` route layouts; `/admin/login` is the Admin
login, while `/login` and `/auth/callback` belong to the customer flow. No
middleware or rewrite was changed.

The old root service worker was also registered at `/` and deleted every cache
on activation. It is now retired by `/sw.js`; the replacement Admin worker is
served at `/admin/sw.js`, has `/admin` scope, only caches immutable static assets
and the offline shell, and only removes its own PhoStore Admin cache prefixes.
It never caches HTML, API, auth, payment, webhook, checkout, customer, or RSC
requests.

## Final identities

| Area | Manifest | `id` | `name` | `start_url` | `scope` |
| --- | --- | --- | --- | --- | --- |
| Customer | `/manifest.webmanifest` | `/customer-app` | PhoStore | `/` | `/` |
| Admin | `/admin/manifest.webmanifest` | `/admin-app` | PhoStore Admin | `/admin` | `/admin` |

Both manifests use `display: standalone`, stable same-origin PNG icons at 192px
and 512px, a maskable Admin icon, and an Apple touch icon. The Admin artwork
keeps the existing PhoStore bag mark and adds a small shield/check badge so it
is distinguishable without replacing the brand.

## Changed files

- `src/app/layout.tsx` and `src/app/customer/layout.tsx`: Customer metadata,
  manifest, Apple title and icons.
- `src/app/admin/layout.tsx`: Admin metadata boundary (including login), icons,
  and Admin theme color.
- `public/manifest.webmanifest`: Customer manifest.
- `src/app/admin/manifest.webmanifest/route.ts`: public Admin manifest endpoint.
- `src/app/admin/sw.js/route.ts`, `src/app/sw.js/route.ts`: scoped worker and
  safe retirement of the old root worker.
- `src/lib/pwa-context.tsx`, `src/lib/pwa-sw-template.ts`: `/admin` worker
  registration and cache isolation.
- `next.config.mjs`: public MIME/cache and service-worker scope headers.
- `public/icons/admin-*.png`: Admin icon set.

## QA record

Run the following in the repository before release (with a test database and
purchase/payment runtimes disabled):

```text
pnpm --filter @sumistore/admin lint
pnpm --filter @sumistore/admin typecheck
pnpm --filter @sumistore/admin test
ADMIN_BUILD_DIR=.next-pwa pnpm --filter @sumistore/admin build
```

HTTP/browser checks must verify `/`, `/login`, `/admin`, `/admin/`,
`/admin/login`, a protected nested Admin URL, and `/auth/callback` as applicable:
each response has exactly one manifest link for its area; both manifest URLs,
all PNG icons, and both worker URLs are public with correct MIME types; `/admin`
does not fall through to `/`; unauthenticated Admin navigation redirects to
`/admin/login?redirect=...`; and session cookies, CSRF, logout and deep-link
redirects remain intact. Browser automation can inspect Chromium’s parsed
manifest and worker registration. iOS Safari is not available in this
environment, so no iPhone behavior is claimed as executed here.

## Deploy and iPhone checklist

1. Build the Admin app with the production environment and deploy the resulting
   standalone output plus `public/` assets. No schema, API, payment, Bot, or
   Worker migration is required.
2. Open both manifest URLs and icon URLs over HTTPS and confirm status 200,
   `application/manifest+json` / `image/png`, and no proxy authentication.
3. On an iPhone, remove old PhoStore/SumiStore home-screen icons if present.
   Open `https://phostore.shop/` in Safari, use **Add to Home Screen**, and
   confirm PhoStore, customer icon, and launch at `/`. Repeat from
   `https://phostore.shop/admin/login` and confirm PhoStore Admin, shield icon,
   launch at `/admin`, Admin login, logout, and reopening the app.
4. Test `/admin/` and a nested Admin deep link after install. If an old icon
   remains, delete it and add it again; iOS home-screen metadata is not updated
   reliably in place. Validate standalone navigation on the actual iOS version
   used by the team.

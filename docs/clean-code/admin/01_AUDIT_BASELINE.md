# Admin audit baseline

## Scope and entrypoints

- Audit target: `apps/admin/**` on `main` at `e31aad4`; working tree was clean before this batch.
- Next.js App Router entrypoint: `apps/admin/src/app/layout.tsx`; private pages are guarded by `RequireAdminAuth` in `src/lib/auth-context.tsx`.
- Data path: page composition → domain components/drawers → `useAdminDataProvider` → `LiveAdminDataProvider` → `/api/admin/[...path]` BFF → Fastify admin endpoints.
- The provider is memoized by CSRF token, requests use `AbortController`, and the badge context deduplicates in-flight reads with a 15-second freshness window.

## Verified page inventory

| Route | Primary data owner | Main reads/actions |
| --- | --- | --- |
| `/`, `/dashboard` | dashboard page | overview, recent orders, health/statistics, order drawer |
| `/orders` | orders page | orders/resolutions, filters, deep links, order/resolution drawers |
| `/payments` | payments page | paged payments, summary/health, payment drawer |
| `/fulfillment` | fulfillment page | paged fulfillment, metrics/health, recovery actions/drawer |
| `/products` | products page | products/categories/stats/health, versioned price/publish/sync actions |
| `/customers` | customers page | paged customers and customer detail drawer |
| `/wallet` | wallet page | supplier snapshot and bounded 60-second read-only refresh |
| `/settings`, `/settings/bot-content` | settings/content managers | settings and bot content/command actions |
| `/login` | auth context/login form | session bootstrap, login, logout, CSRF cookie bridge |

## Baseline findings

- Previous request-storm and redirect-loop causes are already addressed in Admin source: stable provider identity, guarded auth redirects, abort cleanup, bounded polling and structured error preservation.
- Existing tests exercise badge dedupe, auth/error mapping, pagination/filter mappers, polling cancellation, refund action availability and real BFF envelopes.
- Remaining concrete client issue found in this audit: dashboard order-detail reads were not cancellable or sequence-guarded. A slower response for a previously selected order could update the drawer after the operator selected another order, or after the page unmounted. Severity: P2 stale UI / unnecessary network work.
- Wallet snapshot reads had a second concrete issue: initial/retry reads and the 60-second background poll shared duplicated logic and could overlap, allowing a slower response to overwrite a newer snapshot. Severity: P2 duplicate request/stale wallet UI.

# Admin API/fetch handoff

## Changed files

- `apps/admin/src/lib/use-debounced-value.ts`: reusable 350 ms debounce with cancellation.
- `apps/admin/src/app/products/page.tsx`: committed server search, abort-safe revalidation, no full-page skeleton after first load.
- `apps/admin/src/app/orders/page.tsx`: committed server search, URL synchronization, page reset on committed query, stale request cancellation.
- `apps/admin/src/app/customers/page.tsx`: committed server search and page reset on committed query.
- `apps/admin/src/components/OrdersTable.tsx`, payments and fulfillment pages: debounced local filtering only where the backend has no search contract.
- `apps/admin/src/lib/auth-context.tsx`, `apps/admin/src/lib/server/session.ts`, and the BFF route: single-flight auth redirect behavior and fail-closed session-store errors.
- `apps/admin/__tests__/search-debounce.test.ts`: regression tests for burst cancellation and unmount cancellation.

## Local verification

Run `pnpm install`, configure the existing canonical `DATABASE_URL`/Auth environment without printing values, then run:

```text
pnpm --filter @sumistore/admin test
pnpm typecheck
pnpm --filter @sumistore/admin build
pnpm test
git diff --check
```

For browser verification, start the existing local PostgreSQL/API/Admin stack, log in with operator-approved Supabase credentials, and inspect sanitized Network requests while typing at least eight characters in Products, Orders and Customers. Confirm one request after approximately 350 ms of inactivity, no page-level Products skeleton during revalidation, and no `ADMIN_AUTH_REQUIRED` while the session remains valid. Do not run live supplier POST, payment, refund, delivery or Telegram operations.

No backend DTO or route contract was changed by this audit. Payment and fulfillment search remain client-side page filtering because their current Fastify contracts expose no search parameter.

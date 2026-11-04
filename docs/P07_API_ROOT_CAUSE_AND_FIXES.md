# P07 API root cause and fixes

## Provider sync error

The reported JSON is emitted by `apps/api/src/catalog-routes.ts` in `POST /admin/catalog/sync-runs`. `packages/catalog/src/runtime.ts` constructs `sync` only when the supplier configuration is valid and `LIVE_READ_ONLY_CONSENT=true`; `packages/sumistore/src/index.ts` rejects a missing/placeholder key or a non-approved origin. When that optional dependency is absent, the route returns HTTP 503 with `SUPPLIER_CONFIG_OR_CONSENT_MISSING`. This is a deliberate safety response and does not mean the API process is down.

The read-only history endpoint is separate: `GET /admin/catalog/sync-runs` reads `catalog_sync_runs` from Postgres and returns real rows or a real empty list. Starting a new provider operation is the only path that requires supplier consent. No code was changed to return fake `[]`, force consent, or convert an upstream failure to 200.

## Changes completed in this audit

- Added `pnpm config:check` (`scripts/config-check.ts`). It validates DB topology against `APP_ENV`, Auth URL/key presence, supplier consent/key state, and disabled live-operation flags. It prints only a redacted host/port/database target and status labels.
- Confirmed the shared DB pool rejects missing/ambiguous `DATABASE_URL`, rejects local hosts in production, and enables certificate verification for managed Postgres.
- Confirmed API auth/membership guards, BFF path allowlist, Origin/CSRF checks, bounded request bodies, request ids and redacted logging remain in place.
- Confirmed sync history and catalog/wallet DTOs are sourced from Postgres. Wallet balance is `null` when no verified snapshot exists; the documented transaction list is empty because the supplier API contract does not expose transaction history.
- Fixed two Admin query enum mismatches without changing presentation: `apps/admin/src/app/payments/page.tsx:287` now serializes `CANCELED` (Fastify `payment-routes.ts` accepts `CANCELED`), and `apps/admin/src/app/fulfillment/page.tsx:232` now serializes `READY_TO_DELIVER` (Fastify `fulfillment-routes.ts` accepts that read-model status). The visible Vietnamese labels remain unchanged.
- Removed the payment summary `catch(() => null)` at `apps/admin/src/app/payments/page.tsx:76`. A summary 503 now reaches the existing error state instead of rendering fallback zero metrics. Provider regression coverage in `apps/admin/__tests__/storm-and-resilience.test.ts` verifies both query serialization and failure propagation.
- Removed the equivalent fulfillment metrics fallback at `apps/admin/src/app/fulfillment/page.tsx:80`; a metrics 503 now reaches the existing error state instead of leaving KPI values at their initial zeros. The same regression suite covers this failure path.

## Current boundaries

Supplier GET/sync remains conditional on a real partner key and explicit operator consent. The local read-only diagnostic completed successfully for products, categories, balance and orders. PayOS live operations, supplier purchase, delivery, refund and Telegram broadcast remain disabled. Browser authenticated E2E could not be completed in this environment, so those gates remain BLOCKED/NOT_RUN rather than being declared fixed.

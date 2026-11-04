# P07 handoff to Gemini (Admin UI/BFF)

Codex audited and owns the Fastify API, contracts, database and provider integration. Gemini owns `apps/admin/**`; do not add backend fallbacks or synthetic data in the UI.

## Concrete BFF/UI items

0. A stale dev/build bundle previously produced `Cannot find module './192.js'` and `TypeError: e[o] is not a function`. After stopping the old Admin dev process and rebuilding, `pnpm --filter @sumistore/admin build` and `pnpm build` both pass, and the restarted BFF returns session 200/anonymous data and protected-route 401. If the error returns, stop old Next processes and remove the generated `.next` directory before rebuilding; no source workaround is required.

1. Keep the route allowlist in `apps/admin/src/app/api/admin/[...path]/route.ts` aligned with [the endpoint matrix](./P07_FULL_API_ENDPOINT_MATRIX.md). The BFF currently forwards a specific `catalog/sync-runs/:id`; add collection `GET catalog/sync-runs` if the Products page needs real sync history, using the existing Fastify collection endpoint and API-client method.
2. On `POST /api/admin/catalog/sync-runs`, handle HTTP 503 plus code `SUPPLIER_CONFIG_OR_CONSENT_MISSING` as an actionable provider configuration/consent message. Do not show a generic network error, retry automatically, or replace the response with an empty list. Keep the message near the sync action and avoid a global banner on every render.
3. Keep stable query keys and one fetch per page/filter change. Abort requests on unmount, deduplicate in-flight requests, and bound retries to the existing server-client policy. A 401 should perform one session refresh/redirect; it must not create a redirect or request loop.
4. Preserve honest empty states: a 200 page with `items: []` means the database query is empty; 503/401/403/409/422 must remain errors with their request id. Wallet `supplierBalanceVnd: null` means unverified, never zero.
5. Mutation requests must continue to use the HttpOnly session plus `Origin` and `x-csrf-token`; do not read access tokens from `localStorage`/`sessionStorage` or accept browser `Authorization`.

## Contract fixes completed by Codex

- Payment filter serialization now sends `CANCELED`, matching `apps/api/src/payment-routes.ts`; the UI label remains unchanged.
- Fulfillment filter serialization now sends `READY_TO_DELIVER`, matching `apps/api/src/fulfillment-routes.ts`; the UI label remains unchanged.
- Payment summary errors are no longer converted to `null`/zero metrics. The page renders its existing error state and the provider regression test covers the 503 path.
- Fulfillment metrics errors are also propagated to the existing error state; the page no longer leaves KPI values at zero when the metrics endpoint fails.

## Reproduction/evidence

- Anonymous requests to the live local API returned 401 for orders, settings, catalog, wallet and sync routes.
- `/health` returned 200 and `/ready` returned 200 with the local Postgres target.
- `pnpm config:check` is safe to run and reports only redacted configuration state.
- Live supplier sync was not run during this handoff; provider consent/key state must be shown in the UI only through the API error contract.

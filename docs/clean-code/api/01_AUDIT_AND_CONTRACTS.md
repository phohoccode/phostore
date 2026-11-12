# API audit and contracts

## Scope and baseline

- Runtime audited on commit `5fd58b7` (`main`), with a clean working tree before the change.
- Service entrypoint: `apps/api/src/index.ts`; Fastify composition: `apps/api/src/server.ts`.
- API package scripts: `typecheck`, `lint`, `test`, `build`.
- PostgreSQL is selected through the canonical `DATABASE_URL`; the API does not run migrations.
- Pool lifecycle is closed from the Fastify `onClose` hook. Runtime pools set connection, query and statement timeouts.

The direct API test command without the isolated harness is intentionally rejected by fixture guards (`ISOLATED_TEST_REQUIRED` and `P05_FIXTURE_PRODUCTION_FORBIDDEN`). This is an environment gate, not a production API regression. The isolated test command sets `NODE_ENV=test`, `APP_ENV=test`, disables live payment/purchase modes, and creates a per-test PostgreSQL schema.

## Route inventory

| Area | Routes | Boundary |
| --- | --- | --- |
| Liveness | `GET /health`, `GET /ready` | Public; readiness performs a bounded DB check |
| Admin reads | `GET /admin/orders`, `/orders/:id`, `/customers`, `/customers/:id`, `/overview`, `/overview/revenue-timeline`, `/settings` | Admin verifier; owner-only customer identity audit |
| Admin settings/content | `PATCH /admin/settings`, bot content and command routes | Owner for mutations; strict Zod input |
| Catalog | `/admin/catalog/*`, `/admin/supplier/wallet*` | Admin verifier; owner is required for supplier refresh/mutations where enforced by repository |
| Payments | `/admin/payments*` | Admin verifier; payment errors map to typed status/code |
| Fulfillment | `/admin/fulfillment*` | Admin verifier; owner for retry/manual review |
| Resolution/refund | `/admin/order-resolutions*` | Admin reads; owner for state changes and evidence |
| Provider/public | Telegram and payOS webhooks, checkout, informational payment redirects | Secret/signature checks; browser redirects never mark payment paid |

## Contract invariants checked

- Every response carries `requestId` where the route contract already defines an error/data envelope.
- Admin list inputs are strict, bounded and paginated; malformed input returns `400` with a typed error code.
- Authentication failures remain `401`, verified non-admin membership remains `403`, unavailable dependencies remain `503`, and unknown failures are redacted.
- SQLSTATE is retained only in internal admin-read logs; SQL text, DSNs, payloads and secrets are excluded from client responses and logs.
- payOS webhook signature, merchant/order/amount binding, replay handling and payment state transitions remain in the payments package.
- No route change or response shape change was made by this batch.

# API audit and contract matrix

## Scope and verified baseline

- Repository: `E:\Project\phohoccodeshop_bot`, branch `main`.
- Runtime entrypoint: `apps/api/src/index.ts`; Fastify composition: `apps/api/src/server.ts`.
- The API selects one canonical `DATABASE_URL`, never runs migrations at startup, and closes the catalog pool from the Fastify `onClose` hook.
- Runtime database pools use bounded connection, query and statement timeouts. Request traces record request ID, route duration, database query count/time and pool acquire time when instrumented pools are used.
- The supported integration command is `pnpm test`, which sets test-only runtime guards and uses isolated PostgreSQL fixtures. Direct `pnpm --filter @sumistore/api test` is intentionally rejected by fixture safety guards when those variables are absent.

## Fastify route inventory

Every `/admin` route inherits the verifier in `server.ts`; missing identity is `401`, a denied membership is `403`, and an unavailable verifier is `503`. Routes marked **owner** add an owner check.

| Method and path | Input/auth boundary | Handler/service/repository owner | Contract/test evidence |
| --- | --- | --- | --- |
| `GET /health` | Public | Fastify liveness handler | `server.test.ts`; `200` envelope |
| `GET /ready` | Public; bounded DB check | Fastify readiness handler | `server.test.ts`; `200/503` |
| `POST /webhooks/telegram` | Secret header plus `update_id` body | Fastify boundary; no processing fallback | `server.test.ts`; `401/400/503` |
| `GET /payment/success`, `/payment/cancel` | Public | Informational redirect handlers | `server.ts`; never sets `PAID` |
| `POST /webhooks/payos` | Public endpoint; payOS signature/body binding in `PaymentEngine` | Payment engine webhook | `payment.test.ts`; replay, signature, wrong order/amount |
| `POST /checkout` | Public capability and strict product/checkout/quantity schema | Payment engine checkout | payment package tests; idempotency/ambiguous outcome |
| `GET /checkout/:token` | Public capability and strict token schema | Payment engine website status | payment package tests |
| `GET /admin/overview/revenue-timeline` | Admin; range enum | `AdminReadRepository.revenueTimeline` | `admin-read` and timeline tests |
| `GET /admin/orders` | Admin; bounded page/filter/date schema | `AdminReadRepository.listOrders` | pagination/status/search tests |
| `GET /admin/orders/:id` | Admin; UUID param | `AdminReadRepository.getOrder` | detail/not-found/redaction tests |
| `GET /admin/customers` | Admin; bounded page/filter/date schema | `AdminReadRepository.listCustomers` plus owner audit | owner/admin identity tests |
| `GET /admin/customers/:id` | Admin; UUID param | `AdminReadRepository.getCustomer` plus owner audit | owner detail and redaction regression |
| `GET /admin/overview` | Admin; bounded date range | `AdminReadRepository.overview` | concurrency and SQLSTATE diagnostics |
| `GET /admin/settings` | Admin | settings read callback | settings contract tests |
| `PATCH /admin/settings` | **Owner**; strict patch schema | settings update callback | `403/400/503` tests |
| `GET /admin/catalog/categories` | Admin | `CatalogRepository.categories` | catalog route tests |
| `GET /admin/catalog/products` | Admin; bounded catalog schema | `CatalogRepository.list` | query/status/pagination tests |
| `GET /admin/catalog/products/stats` | Admin | `CatalogRepository.stats` | catalog route tests |
| `GET /admin/catalog/products/:id` | Admin; UUID param | `CatalogRepository.detail` | invalid/not-found tests |
| `PATCH /admin/catalog/products/:id` | Admin; product patch/version schema | `CatalogRepository.update` | version, publish gate and audit tests |
| `GET /admin/supplier/wallet` | Admin | `CatalogRepository.wallet` | supplier wallet tests |
| `POST /admin/supplier/wallet/refresh` | Admin; actor subject and supplier consent | `CatalogSync.refreshBalance` then wallet read | timeout/duplicate/role tests |
| `GET /admin/catalog/sync-runs`, `/admin/catalog/sync-runs/:id` | Admin; optional UUID | `CatalogRepository.runs` | sync polling tests |
| `POST /admin/catalog/sync-runs` | Admin; discriminated sync trigger schema | `CatalogSync.start` | `202`, validation and consent tests |
| `GET /admin/catalog/health` | Admin | `CatalogRepository.health` | catalog health tests |
| `GET /admin/payments` | Admin; bounded page/status/search schema | `PaymentEngine.list` | payment route tests |
| `GET /admin/payments/summary` | Admin | `PaymentEngine.metrics` | payment route tests |
| `GET /admin/payments/health` | Admin | `PaymentEngine.health` | payment route tests |
| `GET /admin/payments/reconciliation` | Admin; bounded page/search schema | `PaymentEngine.list(attentionOnly)` | reconciliation tests |
| `GET /admin/payments/:id` | Admin; UUID param | `PaymentEngine.detail` | detail/not-found tests |
| `GET /admin/fulfillment` | Admin; bounded page/status/search schema | `FulfillmentReadRepository.list` | fulfillment route tests |
| `GET /admin/fulfillment/reconciliation` | Admin; bounded page/search schema | `FulfillmentReadRepository.list(attentionOnly)` | reconciliation tests |
| `GET /admin/fulfillment/health` | Admin | `FulfillmentReadRepository.health` | health query tests |
| `GET /admin/fulfillment/metrics` | Admin | `FulfillmentReadRepository.metrics` | metrics tests |
| `GET /admin/fulfillment/:id` | Admin; UUID param | `FulfillmentReadRepository.detail` | detail/redaction tests |
| `POST /admin/fulfillment/:id/retry-delivery` | **Owner**; UUID and empty-body schema | `FulfillmentReadRepository.retryDelivery` | owner guard and safety tests |
| `POST /admin/fulfillment/:id/manual-review` | **Owner**; UUID and empty-body schema | `FulfillmentReadRepository.manualReview` | owner guard and safety tests |
| `GET /admin/order-resolutions` | Admin; bounded status/page/overdue schema | `OrderResolutionService.list` | queue/pagination tests |
| `GET /admin/order-resolutions/:id` | Admin; UUID param | `OrderResolutionService.get` | role projection/not-found tests |
| `POST /admin/order-resolutions/:id/:action` | **Owner**; action, revision and evidence schemas | `OrderResolutionService.ownerAction` | refund race/CAS/audit tests |
| `GET /admin/bot-content` | **Owner** | `BotContentService.store.read` | bot content tests |
| `GET /admin/bot-commands` | **Owner** | `BotContentService.commands` | bot command tests |
| `PATCH /admin/bot-content` | **Owner**; revision/value schema | `BotContentStore.update` | optimistic conflict tests |
| `POST /admin/bot-content/reset` | **Owner**; revision/keys/confirm schema | `BotContentStore.update` | reset tests |
| `POST /admin/bot-content/preview` | **Owner**; key/value schema | `renderBotText` | preview validation tests |
| `POST /admin/bot-commands/sync` | **Owner**; revision schema and advisory lock | `BotContentService.sync` | sync success/failure/lock tests |
| `GET /admin/status` | Admin | Explicit capability response | `server.ts`; `503` |

## Contract invariants

- Existing methods, paths, status codes, envelopes, pagination fields, error codes and `requestId` behavior remain unchanged.
- Admin authentication distinguishes `401`, `403` and provider `503`; browser cookie/CSRF protection remains at the Admin BFF boundary and is not bypassed by this API.
- Logs retain only safe correlation and SQLSTATE diagnostics. Request bodies, cookies, authorization, provider payloads, DSNs and secrets are redacted.
- Payment redirects are informational. payOS signature, merchant/order/amount/link binding, replay handling and durable inbox processing stay in the payments package.
- Supplier and worker routes expose read/action boundaries only; the API does not add a direct supplier purchase path.

## Verified P0/P1 status

- Admin overview SQLSTATE diagnostics and safe `503` mapping are covered by `admin-read-diagnostics.test.ts`.
- Admin overview independent KPI/wallet reads are concurrent and regression-tested.
- Admin customer detail now passes the authenticated role into recent-order mapping, preserving owner-only identity visibility consistently across the detail response.
- Refund revision/CAS, webhook replay/signature checks, readiness timeout, pool lifecycle and route auth already had regression coverage on HEAD; no fallback or migration repair was added.

# V1 → NestJS V2 parity matrix

Ngày kiểm kê: 2026-11-21  
Phạm vi: đọc mã nguồn, route registration, domain packages, migrations và composition roots. Không chạy functional/integration/E2E test và không thực hiện thao tác ghi production.

Tài liệu này là **checkpoint kiểm kê**, không phải tuyên bố hoàn thành. `Complete` chỉ được dùng khi V2 có implementation độc lập gọi qua DI và chứa đầy đủ hành vi; việc import `@sumistore/*`, sao chép file hoặc gọi `LegacyRuntimeModule` không được tính là port độc lập.

## Trạng thái

- **Native**: V2 có implementation Nest/domain riêng, không phụ thuộc bootstrap V1.
- **Shared-domain**: V2 dùng package domain thuần dùng chung; cần xác minh package không kéo theo runtime V1.
- **Compatibility**: V2 route/adapter gọi trực tiếp engine, repository hoặc bot runtime V1.
- **Partial**: mới có một phần route/DTO/read model, hoặc thiếu nhánh nghiệp vụ, side effect, transaction hay worker.
- **Missing**: chưa có implementation tương ứng.
- **Blocked**: hành vi V1 tồn tại nhưng bị cố ý khóa bằng capability/ownership; chưa được phép bật.

## 1. HTTP API, middleware và entrypoint

| Thành phần V1                               | Implementation V1                                             | Implementation V2                                                             | Trạng thái            | Dependency / ghi chú                                                                  |
| ------------------------------------------- | ------------------------------------------------------------- | ----------------------------------------------------------------------------- | --------------------- | ------------------------------------------------------------------------------------- |
| API bootstrap, lifecycle, runtime settings  | `apps/api/src/index.ts`, `apps/api/src/server.ts`             | `apps/api-v2/src/main.ts`, `apps/api-v2/src/bootstrap.ts`                     | Partial               | V2 có bootstrap riêng nhưng vẫn có legacy composition và nhiều contract cần đối chiếu |
| Request ID, body limit, headers, rate limit | `apps/api/src/server.ts`, `apps/api/src/server-shared.ts`     | `apps/api-v2/src/bootstrap.ts`                                                | Native                | Cần đối chiếu toàn bộ hook và error envelope                                          |
| Auth Supabase/admin/customer                | `apps/api/src/admin-auth.ts`, `apps/api/src/customer-auth.ts` | `apps/api-v2/src/common/auth/*`                                               | Partial               | V2 guard có; membership/identity phải kiểm tra theo từng domain                       |
| Validation/error mapping                    | `apps/api/src/server-shared.ts`, từng route schema            | `apps/api-v2/src/common/pipes/validation.ts`, `common/filters/http-errors.ts` | Partial               | Một số legacy errors được map bằng chuỗi lỗi; chưa phải contract độc lập đầy đủ       |
| Health/readiness                            | `apps/api/src/health-routes.ts`                               | `apps/api-v2/src/modules/health/*`                                            | Native                | Phụ thuộc database service V2                                                         |
| Public webhook PayOS                        | `apps/api/src/public-routes.ts`                               | `apps/api-v2/src/modules/payments/*`, legacy controller                       | Compatibility/Partial | V2 native inbox tồn tại; legacy path gọi PaymentEngine V1                             |
| Public Telegram webhook                     | `apps/api/src/public-routes.ts`                               | `apps/api-v2/src/modules/legacy-compat/legacy-telegram.controller.ts`         | Compatibility         | Chuyển update trực tiếp vào Grammy bot V1                                             |
| Payment redirects                           | `apps/api/src/public-routes.ts`                               | `legacy-payment.controller.ts`                                                | Compatibility         | Nội dung và lifecycle cần port thành native presenter/handler                         |

### Route inventory

| Nhóm V1                    | Routes V1                                                                                                                                                  | V2 hiện có                                     | Trạng thái            |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- | --------------------- |
| Health                     | `/health`, `/ready`                                                                                                                                        | `modules/health/health.controller.ts`          | Native                |
| Admin read                 | `/admin/overview`, `/admin/overview/revenue-timeline`, `/admin/orders`, `/admin/orders/:id`, `/admin/customers`, `/admin/customers/:id`, `/admin/settings` | admin modules + legacy admin read              | Partial/Compatibility |
| Admin catalog              | `/admin/catalog/*`, image routes, sync runs, supplier operations                                                                                           | admin-catalog + legacy controllers             | Partial/Compatibility |
| Admin payment              | `/admin/payments`, summary, health, reconciliation, detail                                                                                                 | payments module + legacy engine                | Partial/Compatibility |
| Admin fulfillment          | `/admin/fulfillment`, reconciliation, health, metrics, detail, retry, manual review                                                                        | fulfillment module + legacy fulfillment        | Partial/Compatibility |
| Admin order resolution     | `/admin/order-resolutions`, `/:id`, `/:id/:action`                                                                                                         | copied order-resolution context                | Compatibility         |
| Admin announcements        | `/admin/announcements/*`                                                                                                                                   | legacy announcements controller                | Compatibility         |
| Admin bot content          | `/admin/bot-content`, reset, preview, `/admin/bot-commands`, sync                                                                                          | legacy bot-content controllers                 | Compatibility         |
| Admin discounts            | `/admin/discount-codes/*`                                                                                                                                  | admin-promotions + legacy discount             | Partial/Compatibility |
| Admin supplier             | `/admin/suppliers/*`, `/admin/catalog/suppliers/*`, CanBoSo, Vuavia                                                                                        | supplier modules + legacy supplier controllers | Partial/Compatibility |
| Customer profile/dashboard | `/customer/me`, overview, dashboard, connections                                                                                                           | order/customer controllers + legacy dashboard  | Partial/Compatibility |
| Customer orders            | `/customer/orders`, `/:id`, delivery, download, refund                                                                                                     | native orders/refunds; artifact remains compatibility | Partial |
| Checkout                   | `/checkout`, `/checkout/quote`, `/checkout/:token` (V1 public), `/customer/checkout/*` (website)                                                           | checkout module + NativeDomainModule composition              | Partial |
| Public catalog             | `/catalog/*`, `/public/promotions`, announcements                                                                                                          | catalog module + legacy public controllers     | Partial/Compatibility |

## 2. Catalog, pricing và supplier projection

| Thành phần V1                         | Implementation V1                                                                                              | Implementation V2                              | Trạng thái            | Dependency                                                                      |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- | --------------------- | ------------------------------------------------------------------------------- |
| Catalog repository/read/write         | `packages/catalog/src/repository.ts`, `catalog-admin-read.ts`, `catalog-product-write.ts`                      | `modules/catalog/*`, `modules/admin-catalog/*` | Partial               | V2 SQL/read model riêng; cần parity từng filter, DTO, approval và stale version |
| Public catalog stock classification   | `packages/catalog/src/public-catalog-read.ts`, `catalog-product-query.ts`                                      | `modules/catalog/catalog-read.service.ts`      | Partial               | Có projection nhưng phải đối chiếu mọi stock/preflight branch                   |
| Categories/stats/offers               | `catalog-product-routes.ts`, `packages/catalog/src/*`                                                          | native admin/catalog + legacy delegation       | Compatibility/Partial | Legacy path gọi CatalogRepository V1                                            |
| Catalog sync orchestration            | `catalog-operational-routes.ts`, `packages/catalog/src/sync.ts`, `sync-orchestrator.ts`, `sync-persistence.ts` | V2 chưa có native orchestrator hoàn chỉnh      | Compatibility         | Legacy `createCatalogRuntime`/`CatalogSync`                                     |
| Catalog scheduler                     | `packages/catalog/src/scheduler.ts`, `apps/worker/src/catalog-scheduler.ts`                                    | V2 worker operational state                    | Partial/Compatibility | Chưa port scheduler domain độc lập                                              |
| Wallet/balance sync                   | `catalog-operational-routes.ts`, `supplier-balance-sync.ts`                                                    | V2 supplier read + legacy wallet               | Compatibility/Partial | VND policy và stale/error cần native hóa                                        |
| Website image validation/storage      | `catalog-image-routes.ts`, `website-image.ts`, `website-image-storage.ts`                                      | V2 binary parser + legacy image service        | Compatibility         | Storage/audit logic vẫn từ package V1                                           |
| Supplier registry                     | `packages/sumistore/src/core/supplier.registry.ts`, catalog registry                                           | V2 fulfillment/supplier registry               | Shared-domain/Partial | Composition vẫn phải đăng ký adapter; chưa registry native V2                   |
| Supplier health/sync/sales capability | `catalog-supplier-routes.ts`, `supplier-operations.ts`, sales-control files                                    | V2 supplier controllers + legacy adapters      | Compatibility         | Chưa có capability registry độc lập toàn tuyến                                  |
| Product cost/margin/price approval    | catalog policy/migrations `0005`, `0029`, `0064-0066`                                                          | admin catalog read/write và projection         | Partial               | Cần đối chiếu write guards và supplier source identity                          |
| Supplier projection                   | migrations `0048`, `0051`, `0064-0066`                                                                         | V2 catalog SQL projection                      | Partial               | Schema dùng chung; V2 implementation chưa độc lập migration/read path           |

## 3. Payment, checkout, cancellation, refund và reconciliation

| Thành phần V1                       | Implementation V1                                                         | Implementation V2                                            | Trạng thái            | Dependency                                                            |
| ----------------------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------ | --------------------- | --------------------------------------------------------------------- |
| PaymentEngine facade                | `packages/payments/src/payment-engine.ts`                                 | `modules/payments/payment-service.ts` và legacy runtime      | Compatibility/Partial | Native V2 chưa bao phủ toàn state machine                             |
| Checkout intent/reservation         | `payment-intent.ts`, `payment-quote.ts`, `payment-state-machine.ts`       | `checkout-quote.service.ts`, `checkout-write.service.ts`     | Partial               | Cần đối chiếu idempotency, stock hold, quote, discount và transaction |
| PayOS create/get/cancel             | `packages/payos/src/p04.ts`, `payments/payment-provider.ts`               | `modules/payments/payment-service.ts` + legacy PaymentEngine | Compatibility/Partial | Provider contract và error diagnostics cần native DI                  |
| Webhook verification/inbox          | `payment-webhook.ts`, `payment-repository.ts`, `public-routes.ts`         | `payment-inbox.service.ts`, verifier                         | Partial               | Native path tồn tại; legacy path vẫn là fallback                      |
| Expiration/maintenance              | `payment-status.ts`, `payment-reconciliation.ts`, `apps/api/src/index.ts` | `legacy-payment-maintenance.service.ts`                      | Compatibility         | Timer gọi PaymentEngine V1 khi worker owner V2                        |
| Customer cancellation               | `payment-cancellation.ts`, customer cancellation migrations/tests         | V2 refunds/checkout + legacy engine                          | Compatibility/Partial | Cần port toàn bộ race/CAS/provider lookup native                      |
| Customer refund request             | `packages/customer/src/refund-request.ts`, `refunds` routes               | V2 refund service + legacy customer                          | Partial/Compatibility | Native service bị V1 owner gate; legacy path gọi CustomerRepository   |
| Admin refund/order resolution       | `apps/api/src/order-resolution*`, `order-resolution/`                     | copied `legacy-compat/order-resolution*`                     | Compatibility         | Không phải V2 domain độc lập                                          |
| Refund ledger/evidence/verification | `order-resolution/refund-*`, migrations `0026-0028`, `0037`               | copied files                                                 | Compatibility         | Cần tách package domain độc lập                                       |
| Payment recovery/reconciliation     | `payment-reconciliation.ts`, `payment-notifications.ts`                   | native inbox + legacy maintenance                            | Partial/Compatibility | Chưa có native recovery consumer hoàn chỉnh                           |
| Discount reservation/limits         | `discounts.ts`, `discount-admin.ts`, migrations `0060`                    | admin-promotions + legacy discount                           | Partial/Compatibility | Payment checkout must use same native transaction contract            |

## 4. Supplier adapters và supplier operations

| Thành phần                          | V1 implementation                                                    | V2 implementation                              | Trạng thái                  | Dependency                                    |
| ----------------------------------- | -------------------------------------------------------------------- | ---------------------------------------------- | --------------------------- | --------------------------------------------- |
| SumiStore read/purchase adapter     | `packages/sumistore/src/sumistore.adapter.ts`, `purchase.ts`         | V2 registry/legacy catalog/fulfillment         | Compatibility/Shared-domain | Adapter package vẫn là domain V1              |
| CanBoSo client/schema/read          | `packages/sumistore/src/canboso/*`, `apps/api/src/canboso-routes.ts` | legacy supplier-specific + shared adapter      | Compatibility               |
| CanBoSo purchase/idempotency        | `canboso.purchase.ts`, migrations `0049-0053`                        | fulfillment registry/legacy runtime            | Compatibility/Partial       |
| Vuavia client/schema/read           | `packages/sumistore/src/vuavia/*`, `apps/api/src/vuavia-routes.ts`   | legacy supplier-specific + shared adapter      | Compatibility               |
| Vuavia purchase/poll/reconciliation | `vuavia.purchase.ts`, migrations `0061-0062`                         | fulfillment registry/legacy runtime            | Compatibility/Partial       |
| Supplier balance/funding gate       | `supplier-balance-sync.ts`, migrations `0054`, `phase09`             | V2 supplier-funding + legacy catalog           | Partial/Compatibility       |
| Sales control                       | `*_sales-control.ts`, `catalog-supplier-service.ts`                  | V2 registry + legacy controllers               | Partial/Compatibility       |
| Supplier POST approval/ownership    | `fulfillment-purchase.ts`, adapters                                  | V2 fixture/registry + legacy FulfillmentEngine | Blocked/Compatibility       | Live supplier purchase intentionally disabled |

## 5. Fulfillment, delivery, artifact và keyring

| Thành phần                           | V1 implementation                                                                         | V2 implementation                               | Trạng thái                  | Dependency |
| ------------------------------------ | ----------------------------------------------------------------------------------------- | ----------------------------------------------- | --------------------------- | ---------- |
| Purchase eligibility/claim           | `packages/fulfillment/src/fulfillment-purchase-eligibility.ts`, `fulfillment-purchase.ts` | V2 fulfillment service + legacy engine          | Partial/Compatibility       |
| Purchase process/settlement/evidence | `fulfillment-purchase-process.ts`, `settlement.ts`, `evidence.ts`                         | V2 services + shared package                    | Partial/Compatibility       |
| Supplier polling/recovery            | `supplier-poll.ts`, `fulfillment-recovery.ts`                                             | V2 worker calls legacy engine                   | Compatibility               |
| Delivery state machine               | `fulfillment-delivery.ts`, `delivery-state-machine.ts`                                    | V2 delivery service + shared package            | Partial/Compatibility       |
| Telegram delivery/ACK                | `delivery.ts`, `recovery-notifications.ts`, bot delivery handlers                         | V2 webhook + copied bot                         | Compatibility               |
| ZIP/artifact                         | `zip-delivery.ts`, customer artifact download                                             | V2 delivery service + copied customer dashboard | Partial/Compatibility       |
| Encryption/keyring                   | `packages/security/src/fulfillment-keyring.ts`, `customer-dashboard.ts`                   | V2 imports security and copied dashboard        | Shared-domain/Compatibility |
| Fulfillment admin read/actions       | `fulfillment-routes.ts`, `read.ts`                                                        | V2 fulfillment module + legacy read             | Partial/Compatibility       |

## 6. Telegram bot

| Thành phần                        | V1 implementation                                                | V2 implementation                               | Trạng thái            |
| --------------------------------- | ---------------------------------------------------------------- | ----------------------------------------------- | --------------------- |
| Grammy bot composition            | `apps/bot/src/bot.ts`, `index.ts`                                | `legacy-compat/telegram/bot.ts`, runtime module | Compatibility         |
| Polling, lock, health             | `bot-polling.ts`, `polling-lock.ts`, `health.ts`                 | copied files; polling disabled                  | Compatibility/Blocked |
| Commands/menu/navigation          | `bot-routes.ts`, `navigation.ts`, `command-audit.ts`, presenters | copied files                                    | Compatibility         |
| Catalog/cart/quantity/checkout    | `bot-catalog-handlers.ts`, `bot-checkout-handlers.ts`            | copied files                                    | Compatibility         |
| Order/payment/cancel/refund       | `bot-order-handlers.ts`, `payments.ts`, refund handlers          | copied files                                    | Compatibility         |
| Delivery/recovery ACK             | `bot-delivery-handlers.ts`, recovery notifications               | copied files + legacy fulfillment               | Compatibility         |
| Callback verification/idempotency | `bot-callback-verification.ts`, customer identity repository     | copied files                                    | Compatibility         |
| Bot content/config                | `bot-content-routes.ts`, `packages/customer/src/bot-content.ts`  | legacy service/controllers                      | Compatibility         |

## 7. Worker, scheduler, consumers và operations

| Thành phần                       | V1 implementation                                             | V2 implementation                              | Trạng thái            |
| -------------------------------- | ------------------------------------------------------------- | ---------------------------------------------- | --------------------- |
| Worker runner/lease              | `apps/worker/src/runner.ts`, `fulfillment-runtime.ts`         | `modules/worker/operational-worker.service.ts` | Partial               |
| Catalog scheduler                | `apps/worker/src/catalog-scheduler.ts`                        | no independent V2 catalog scheduler            | Missing/Compatibility |
| Purchase/delivery jobs           | `apps/worker/src/fulfillment-runtime.ts`, package fulfillment | V2 tick calls legacy engine                    | Compatibility         |
| Retry/dead-letter/reconciliation | V1 queue/database + V2 `phase10-worker.sql`                   | V2 worker service                              | Partial               |
| Recovery notifications           | `packages/fulfillment/src/recovery-notifications.ts`          | legacy runtime consumer                        | Compatibility         |
| Metrics/health/observability     | `apps/worker/src/observability.ts`, health                    | V2 worker metrics controller                   | Partial               |
| Ownership/canary/rollback        | deploy scripts, runtime settings                              | env/lease docs and SQL                         | Blocked               |

## 8. Security, permissions, audit và database

| Thành phần                      | V1 implementation                                                          | V2 implementation                                | Trạng thái            |
| ------------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------ | --------------------- |
| Admin session/bootstrap         | `apps/api/src/admin-auth.ts`, `admin-bootstrap.ts`, migrations `0008-0009` | admin-session/auth modules                       | Partial               |
| Customer auth/identity/link     | `customer-auth.ts`, database customer identity, bot linking                | V2 guards + legacy customer repository           | Partial/Compatibility |
| Owner/admin permission gates    | V1 route hooks, `requireMembership`, store owner methods                   | V2 guards/services + legacy owner checks         | Partial               |
| CSRF/origin/body boundary       | `server.ts`, `server-shared.ts`, admin BFF                                 | `bootstrap.ts`                                   | Partial               |
| Audit logs                      | V1 services/routes/domain transactions                                     | V2 admin-audit + copied domain logic             | Partial/Compatibility |
| Query/database pool policy      | `packages/database/src/pool.ts`, `where.ts`, telemetry                     | V2 database services                             | Shared-domain/Partial |
| Schema/migrations 0001–0067     | `supabase/migrations/*.sql`                                                | V2 phase SQL `phase05–phase10`, reused V1 schema | Partial               |
| RLS/grants/constraints/triggers | all relevant Supabase migrations                                           | additive phase SQL only                          | Partial               |
| Deployment/runtime scripts      | `deploy/*.mjs`, compose/nginx files                                        | V2 compose/config docs                           | Partial               |

## 9. V2 architectural dependency audit

| Dependency found in V2                                                                                                          | Evidence                                                           | Consequence                                                                             |
| ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| `LegacyRuntimeModule` is imported by `AppModule`                                                                                | `apps/api-v2/src/app.module.ts`                                    | V2 still has a runtime dependency on V1 engines                                         |
| Controllers import `LEGACY_RUNTIME`                                                                                             | `apps/api-v2/src/modules/legacy-compat/*`, some native controllers | Routes are compatibility wrappers, not independent domain implementations               |
| Telegram source is copied under `legacy-compat/telegram`                                                                        | `apps/api-v2/src/modules/legacy-compat/telegram/*`                 | No independent Nest Telegram domain yet                                                 |
| Admin read model is copied into compatibility module                                                                            | `legacy-compat/admin-read-model.ts`                                | Duplication; changes can diverge from V1                                                |
| V2 worker no longer calls `legacy.fulfillment.*` after native composition slice                                                        | `operational-worker.service.ts`                                    | Purchase/delivery processor still needs native implementation                                                     |
| V2 imports `@sumistore/catalog`, `@sumistore/payments`, `@sumistore/customer`, `@sumistore/fulfillment`, `@sumistore/sumistore` | `legacy-runtime.module.ts`                                         | Shared packages are currently V1 runtime/domain composition, not proven runtime-neutral |

## 10. Porting dependency order

1. Extract runtime-neutral domain contracts and repositories from V1 packages; add explicit Nest providers and ports.
2. Port database transaction/repository layer and preserve migrations, constraints, RLS and grants without schema changes.
3. Port catalog/pricing/supplier projection and sync orchestration.
4. Port payment/checkout state machine, provider ports, idempotency, cancellation, reconciliation and refund ledger.
5. Port supplier adapters and capability/approval/funding gates.
6. Port fulfillment purchase/delivery/artifact/keyring and customer access.
7. Port worker lease, queues, scheduler, recovery, metrics and ownership gates.
8. Port Telegram handlers/navigation/polling/webhook as Nest providers, removing direct V1 bot imports.
9. Port all controllers/BFF routes and security middleware over native V2 services.
10. Remove compatibility composition only after every row is `Native` or explicitly `Shared-domain` with no V1 runtime dependency.

## Checkpoint

- This inventory intentionally leaves all rows that depend on `LegacyRuntimeModule` as `Compatibility`, `Partial` or `Blocked`.
- No claim of full parity is made by this document.
- No functional tests, integration tests, E2E tests, production migration, ownership handover, live payment, supplier purchase, Telegram polling, commit or push was performed for this inventory step.
- The next implementation session must start from section 10 and update this matrix after each dependency slice; it must not mark a compatibility wrapper as a completed port.
- Static dependency checkpoint: `node scripts/audit-v2-legacy-dependencies.mjs` now reports only `apps/api-v2/src/app.module.ts`. Checkout, customer orders, refunds and worker no longer inject `LegacyRuntimeModule`; they use the native V2 composition or native V2 services. This is progress in dependency removal, not a passing parity result: the native domain behavior still requires a full V1 branch-by-branch audit.

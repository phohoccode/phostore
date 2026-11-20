# Phase 0 — Audit PhoStore API V2

Ngày: 2026-11-20. Baseline: `d5c12bd`. Phạm vi lần này chỉ Phase 0 + Phase 1, không cutover V1.

## Facts đã kiểm tra

- Monorepo pnpm `10.34.5`, workspace `apps/*`, `packages/*`; Node engines `>=22.13.1 <23`, local Node `22.13.1`. Runtime Docker hiện dùng Node `22.23.4-alpine` có digest pin.
- TypeScript base dùng ES2022, NodeNext, strict, exactOptionalPropertyTypes, composite build ở từng app/package. Root `build/typecheck/test` dùng recursive pnpm; `dev` liệt kê rõ V1/Admin/Bot/Worker.
- V1: `apps/api/src/index.ts` bootstrap Fastify độc lập; `server.ts` là factory. Installed Fastify `5.12.8`, pg `8.23.1`, Pino `9.14.0`, Zod `4.6.7`.
- `apps/admin` là Next `15.5.29`; BFF `/api/admin/*`, `/api/customer/*`, `/api/catalog/*`, `/api/checkout/*` tiếp tục gọi V1. Customer auth cookie và CSRF nằm ở BFF; V1 tự xác minh bearer/membership.
- Không tìm thấy route literal `/api/v2` hoặc app Nest hiện hữu trong source/config V1 khi audit. Các Next catch-all hiện chỉ ở `/api/admin/[...path]`; kiểm thử độc lập vẫn cần xác nhận 404 ở prefix V2 trên V1.
- Không có `.github/workflows` trong checkout này; không giả định có CI/CD đang deploy tự động.
- Working tree ban đầu có `supabase/.temp/` untracked do môi trường người dùng; không đọc nội dung, không sửa hay commit thư mục đó.

## Route inventory V1 (không thay URL)

| Scope               | Method / path                                                                                                                                                                                            | Source / boundary                                                               |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Health              | GET `/health`, `/ready`                                                                                                                                                                                  | `health-routes.ts`; readiness qua pool thực                                     |
| Public catalog      | GET `/catalog/home`, `/catalog/categories`, `/catalog/products`, `/catalog/products/:slug`                                                                                                               | `catalog-public-routes.ts`; rate/concurrency guards                             |
| Public content      | GET `/public/announcements`, `/public/promotions`                                                                                                                                                        | announcements/discount routes                                                   |
| Checkout            | POST `/checkout/quote`, `/checkout`; GET `/checkout/:token`                                                                                                                                              | `checkout-routes.ts`; verified customer + runtime gates                         |
| Providers           | POST `/webhooks/payos`, `/webhooks/telegram`; GET `/payment/success`, `/payment/cancel`                                                                                                                  | `public-routes.ts`; signature/secret verification, informational redirects      |
| Customer            | GET `/customer/me`, `/overview`, `/dashboard`, `/orders`, `/orders/:id`, `/orders/:id/delivery`, `/connections`; POST `/customer/orders/:id/download`                                                    | `/customer` prefix từ `customer-routes.ts`; server customer identity            |
| Admin catalog       | GET `/admin/catalog/categories`, `/offers`, `/products`, `/products/stats`, `/products/:id`; PATCH `/admin/catalog/products/:id`; PUT/DELETE `/admin/catalog/products/:id/website-image`                 | `/admin` prefix; các `/offers` v.v. trong hàng này đều thuộc `/admin/catalog/*` |
| Supplier operations | GET `/admin/catalog/suppliers`, `/:supplierId/health`; POST `/:supplierId/sales`, `/:supplierId/sync`                                                                                                    | các path tương đối thuộc `/admin/catalog/suppliers/*`; capability/Owner gates   |
| Operations          | GET `/admin/supplier/wallet`, `/admin/catalog/health`, `/admin/catalog/sync-runs`, `/admin/catalog/sync-runs/:id`; POST wallet refresh, sync-runs                                                        | catalog operational routes                                                      |
| CanBoSo             | GET `/admin/suppliers/canboso/products`, `/balance`, `/orders`; POST `/admin/suppliers/canboso/refresh`                                                                                                  | bearer/member, read snapshot/explicit refresh                                   |
| Vuavia              | GET `/admin/suppliers/vuavia/status`, `/balance`, `/products`, `/orders`, `/orders/:id`, `/reconciliation`; POST refresh và `/reconciliation/:orderId/reference`                                         | mọi relative path thuộc `/admin/suppliers/vuavia/*`                             |
| Admin reads         | GET `/admin/overview`, `/admin/overview/revenue-timeline`, `/admin/orders`, `/admin/orders/:id`, `/admin/customers`, `/admin/customers/:id`, `/admin/settings`, `/admin/status`; PATCH `/admin/settings` | `admin-read-routes.ts`, `/status` default503                                    |
| Payments            | GET `/admin/payments`, `/summary`, `/health`, `/reconciliation`, `/:id`                                                                                                                                  | relative path thuộc `/admin/payments/*`                                         |
| Fulfillment         | GET `/admin/fulfillment`, `/reconciliation`, `/health`, `/metrics`, `/:id`; POST `/:id/retry-delivery`, `/:id/manual-review`                                                                             | relative path thuộc `/admin/fulfillment/*`; Owner mutations                     |
| Resolution          | GET `/admin/order-resolutions`, `/:id`; POST `/:id/:action`                                                                                                                                              | fixed enum action, revision/CAS, verified refund                                |
| Content             | GET/PATCH `/admin/bot-content`; POST reset/preview; GET `/admin/bot-commands`; POST sync                                                                                                                 | Bot content routes; Owner-sensitive operations                                  |
| Announcement        | GET list/detail, POST create/publish/archive, PATCH update dưới `/admin/announcements`                                                                                                                   | service validation/revision/audit                                               |
| Discount            | GET list/detail, POST create, PUT/PATCH update dưới `/admin/discount-codes`                                                                                                                              | service validation/revision/audit                                               |

Một số route chỉ đăng ký khi dependency tương ứng được cung cấp; không phải mọi process cấu hình tối thiểu đều có tất cả route. HEAD tự động đi kèm GET theo Fastify.

## Module / dependency map và side effects

- V1 bootstrap -> catalog runtime -> DB/config/contracts/supplier registry. Không import bootstrap V1 từ V2.
- V1 bootstrap -> payment runtime -> payOS SDK, reconciliation/maintenance timer. Không tái sử dụng runtime factory này trong Phase 1.
- Worker -> queue/fulfillment, delivery, reconciliation, stock notifications và catalog scheduler. Bot -> polling lock, Telegram, checkout. Không có consumer thứ hai trong V2.
- `packages/sumistore` có registry cho SumiStore/CanBoSo/Vuavia; `packages/fulfillment` giữ gate/idempotency/evidence. Chỉ là tham chiếu audit, không mount vào V2.
- `@sumistore/database/pool` có factory, không tự mở pool lúc import; phụ thuộc `@sumistore/config` cho telemetry/target validation. Phù hợp reuse mà không sửa package chung.
- `@sumistore/database/readiness` kiểm tra manifest migrations V1; Phase 1 V2 chỉ cần `BEGIN READ ONLY; SELECT 1; ROLLBACK`, không tự chạy migration hay phụ thuộc schema nghiệp vụ.
- Contracts hiện chia domain và có dữ liệu nhạy cảm theo role; Phase 1 không trả DTO nghiệp vụ, không cần import cả catalog/payment graph.

## Deploy / risk inventory

- Production Compose có 4 app service api/admin/bot/worker, ports app loopback, resource caps, rootfs read-only. `compose.yml` chỉ là local PostgreSQL port54329.
- Host Nginx và container ingress có routing khác nhau; host example chuyển Next traffic đến13000, webhook đến13001. Không sửa các file production này.
- V2 dùng port riêng3002, mặc định loopback. Local Docker riêng, không depends_on service V1. Không đăng ký prefix proxy production.
- Rủi ro chính: shared DATABASE_URL có thể dùng role mạnh; cần read-only transaction và dedicated read role trước business reads. Readiness không đủ chứng minh permissions production.
- Lockfile có thể resolve lại dependency V1 khi thêm Nest; lưu baseline và so sánh importer/dependency graph, build/test V1 trước/sau.
- Bất kỳ Admin endpoint Phase2+ phải có server verification và role membership thật trước khi xuất hiện. Phase1 không có Admin endpoint.
- Baseline local: V1 build PASS, 133 tests PASS. Logs chỉ ở `.qa-artifacts/api-v2/`; test provider là intercepted fixture, không có payment/purchase live.

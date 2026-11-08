# P17D source call graph

| Path | Actual source and contract | Boundary / invariant |
|---|---|---|
| Checkout to PAID | `packages/payments/src/index.ts`: `checkout()` creates immutable order/payment intent; `webhook()` verifies the payOS SDK; `ingestTrusted()` validates mode, link, currency, amount, reference and signed inbox event; a unique `PURCHASE` job is inserted. | PAID requires a signed WEBHOOK event; callback/query values do not set payment state. |
| Purchase | `apps/worker/src/runner.ts` `tick()` -> `claimJob()` (`packages/database/src/queue.ts`) -> runtime handler (`apps/worker/src/fulfillment-runtime.ts`) -> `FulfillmentEngine.claimPurchase()` / `processPurchase()` (`packages/fulfillment/src/index.ts`) -> `LivePartnerPurchaseProvider.purchase()` -> `SumistoreClient.purchaseOnce()` (`packages/sumistore/src/index.ts`). | Durable `dispatch_started_at`, one local supplier row/partner ref, encrypted evidence, no POST retry after ambiguity. |
| ZIP delivery | `claimDelivery()` locks one PENDING part; `processDelivery()` commits `SENDING` before Telegram I/O, then records `SENT` and message id or `SEND_UNKNOWN`; `planZipDelivery()` builds deterministic ZIP; `TelegramPrivateTransport` sends to the immutable owner. | `DELIVERED` requires every part SENT; unknown acknowledgement never auto-resends. |
| Customer refund request | `packages/customer/src/refund-request.ts` `requestOrderRefund()` locks owner order, queries `verifiedCapturedPaymentSql`, creates one request/outbox/audit event. | Request is intent only; no money movement and no purchase retry. |
| Owner resolution | `apps/api/src/order-resolution-routes.ts` exposes GET `/order-resolutions`, GET `/order-resolutions/:id`, POST `/order-resolutions/:id/:action`; `OrderResolutionService.ownerAction()` enforces owner role, revision CAS, state guards and evidence shape. | `REFUNDED` delegates to verifier outside SQL then re-locks order and revalidates. |
| Admin BFF | `apps/admin/src/app/api/admin/[...path]/route.ts` forwards authenticated/CSRF-protected requests; `apps/admin/src/lib/admin-data-provider.ts` calls `/api/admin/*`; `packages/admin-server/src/index.ts` maps to Fastify `/admin/fulfillment*` and `/admin/order-resolutions*`. | `{data,requestId}` and `{error:{code},requestId}` are preserved; no fixture fallback in runtime. |
| Recovery | `FulfillmentEngine.recover()` fences expired purchase/delivery leases; `RecoveryNotificationConsumer` (`packages/fulfillment/src/recovery-notifications.ts`) consumes outbox notices with recipient snapshot and durable Telegram ACK. | Recovery never blind-reposts supplier purchase or unknown Telegram send. |

Local database read-only check: `pnpm db:where` reported `127.0.0.1:54329/sumistore`, public schema, latest migration `0027_p17_refund_guards.sql`. No production migration was run.

## Access contracts and risk assessment

| Component / source | Request and allowed transitions | Proof / remaining risk |
|---|---|---|
| Bot `apps/bot/src/bot.ts` | `ordercheck:SS…`, `refundrequest:SS…` call repository `orderResolution(owner, publicCode)` / `requestRefund(owner, publicCode)`. `/orders` is owned-only. | Bot/customer isolated suite; no LIVE Telegram acceptance. P1. |
| Admin P17 list | `GET /api/admin/order-resolutions` -> `AdminServerClient.listOrderResolutions()` -> `GET /admin/order-resolutions`; `status`, `page` 1–100000, `limit` 1–100, `overdue=true|false`. | Strict query enums, DTO strips raw owner/payment/supplier data. No supplier I/O. |
| Admin detail | `GET /api/admin/order-resolutions/:uuid` -> typed client -> Fastify `GET /admin/order-resolutions/:uuid` -> service `get()` -> PostgreSQL joins to immutable order, verified capture, request, supplier and outbox. | Real BFF/API path; browser not exercised in P17D. P1 browser scope remains separate. |
| Owner action | `POST /api/admin/order-resolutions/:uuid/{REVIEW,PENDING_CONFIRMATION,REFUNDED,REJECTED}` -> matching `/admin/*`. Body `{revision,reference?,hash?}` only. | Authenticated admin reads; Owner mutations only. 401/403/409/422/502 errors remain error envelopes, not success data. |
| Request transitions | `REQUESTED -> REVIEW|REJECTED`; `REVIEW -> PENDING_CONFIRMATION|REJECTED`; `PENDING_CONFIRMATION -> REFUNDED` only with verifier. | `REFUND_PENDING` blocks purchase/delivery and cannot be canceled to NONE through this flow. P0 absent trusted adapter. |
| Delivery action | `POST /api/admin/fulfillment/:uuid/retry-delivery` or `/manual-review` -> typed client -> Fastify -> `FulfillmentReadRepository`. Empty body only, Owner only. | Retry permits proven non-send PENDING parts; no supplier PURCHASE job. |
| P16 preflight | `packages/payments/src/index.ts:createStockPreflight()` -> `SupplierAvailabilityService` in `packages/sumistore/src/availability.ts` -> documented product detail GET. | AVAILABLE/zero/insufficient/unknown/cost mismatch are distinct; 45-second cache is not reservation. P1 upstream stock race remains. |
| P16B notices | runtime `beforeTick()` -> `RecoveryNotificationConsumer.tick()/claim()/startDispatch()/finish()` -> original owner and durable ACK. | Unknown notice outcomes do not resend. Notification is not delivery/refund evidence. |

Fastify registers these routes under `/admin` in `apps/api/src/server.ts`; Supabase bearer verification and DB membership/role checks run there. Next BFF adds session-cookie and CSRF/Origin checks before forwarding. Supabase Auth URL is unrelated to PostgreSQL routing (`packages/database/src/pool.ts`). Runtime reads one `DATABASE_URL`; test override support is confined to local test utilities and no new precedence was added.

At audit start Gemini/P17C changes already existed in Admin, contracts and API DTO fields; they were preserved. A later Antigravity run changed drawer skeletons while this backend audit ran. Its run `3ffbbd3f-f3da-4468-820d-14c52ec0efcb` was observed RUNNING then COMPLETED/SUCCESS; no status file was changed by Codex. No application entry point, Admin file, `.env`, migration, or financial guard was replaced by a fixture.

Read-only capability snapshot in `evidence/local-baseline.txt`: local migration 0027, refund/ZIP/notice-ACK schema present, worker ready lease true at observation. This is an existing readiness signal, not evidence Codex started a Worker or authorization for provider mutation.

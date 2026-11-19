# VuaVia API v2 — báo cáo triển khai PhoStore

Ngày: 19/11/2026 (Asia/Saigon). Phạm vi: Fastify V1, PostgreSQL, supplier adapter, Worker, API/BFF. Theo yêu cầu tiếp theo của chủ dự án, bổ sung công tắc Vuavia tại Cài đặt Admin và phê duyệt lần đầu; không thiết kế lại UI hoặc tạo ứng dụng mới.

> Cập nhật sau triển khai: chủ dự án xác nhận đơn vị **số dư ví** Vuavia là VND. Adapter, snapshot API và thẻ ví đã sửa theo xác nhận này (mục 10). Các mô tả `UNVERIFIED` của ví ở các đợt kiểm thử trước là lịch sử; purchase control và giá offer vẫn giữ quy trình phê duyệt riêng.

> Audit catalog tiếp theo (mục 11): giá nguồn được hiển thị VND độc lập quyền mua; đã bổ sung mapping danh mục, `deliveryType` và migration 0062. Migration này đã áp dụng lên DB local, chưa áp dụng production.

## 1. Trạng thái

Đã triển khai client cho bốn endpoint GET; catalog phân trang → source offers → store drafts; purchase adapter một POST; AUTO/MANUAL qua fulfillment hiện hữu; polling GET theo reference bất biến; đối soát owner có audit; Admin API và BFF dùng phiên/RBAC/CSRF hiện hữu. API key chỉ có ở server. Key do chủ dự án cung cấp đã cấu hình vào `.env` local được Git ignore, không ghi giá trị trong báo cáo hoặc source.

**Live purchase VuaVia mặc định tắt**, độc lập với supplier cũ và `PURCHASE_RUNTIME_MODE`. Migration tạo supplier `DISABLED`, `vuavia_purchase_control.enabled=false`, `currency_verified=false`. Đồng bộ chỉ tạo draft chưa publish, chưa có giá bán; không tự bật offer. Không gọi POST VuaVia thật, không đổi thanh toán payOS đã xác minh, không tự hoàn tiền.

Chưa phê duyệt mua thật; chưa xác minh đơn vị tiền/số thập phân với VuaVia. Không tuyên bố external purchase exactly-once. Đã xác minh GET thực tế cho balance/products/order history; history rỗng nên chi tiết đơn thật được bỏ qua. Chi tiết đơn và mọi nhánh purchase được kiểm thử bằng test doubles.

## 2. Audit và kiến trúc tái sử dụng

| Hiện có | Tái sử dụng/mở rộng |
|---|---|
| `packages/sumistore/src/core/supplier.registry.ts`, `supplier.contracts.ts` | Đăng ký `vuavia`, canonical offer/wallet/purchase; thêm optional `lookupOrder`, optional reference cho ambiguous outcome. |
| `supplier_offers`, `suppliers`, `store_products`, `supplier_read_state` | Mapping UNIQUE `(supplier_id,external_product_id)`; source data tách khỏi giá/tên/nội dung/publish Admin. |
| `packages/catalog/src/runtime.ts`, `repository.ts`, `offers.ts` | Dùng runtime pool/DATABASE_URL hiện tại; thêm filter Vuavia và native drafts, không ghi vào bảng legacy `supplier_products`. |
| `catalog_supplier_projection`, `packages/customer/src/customer-catalog.ts` | Quote/checkout dùng snapshot server, stock/cost/freshness/gates. Giữ khóa row legacy khi đọc qua projection. Telegram bổ sung riêng Vuavia; không tự mở rộng supplier khác. |
| `packages/fulfillment/src/fulfillment-purchase.ts` | Verified payOS receipt, durable supplier purchase/operation key, unique business order, queue lease, CAS `dispatch_started_at`, encrypted evidence, entitlement fence, delivery jobs/outbox. |
| `fulfillment-recovery.ts`, `delivery.ts`, `zip-delivery.ts`, customer order access | Recovery dữ liệu mã hóa; hỗ trợ kiểm tra owner WEBSITE theo digest và TELEGRAM theo ID; cùng artifact/download, không parse chuỗi VuaVia thành email/password. |
| `apps/worker/src/fulfillment-runtime.ts`, `catalog-scheduler.ts` | Đăng ký adapter; sync mỗi 60 giây khi có key; task sync Vuavia độc lập, không chờ phân trang trong tick supplier cũ; stop chờ task kết thúc. Poll known references trước tick. Không gọi supplier khi constructor chạy. |
| `apps/api/src/admin-routes.ts`, AdminServerClient, Next Admin BFF | Giữ auth/RBAC/bearer server, cookie/CSRF browser, no-store và origin policy; không có route mua trực tiếp. |
| `isolatedTestDatabase` và test conventions Vitest/node:test | Migrations và test fixtures chạy trong schema `test_*` của PostgreSQL local; không dùng ví thật. |

Không có NestJS, PhoStore API V2, database URL thứ hai, runtime fixture hoặc nhánh mua frontend.

## 3. Các file thay đổi

- `packages/sumistore/src/vuavia/{vuavia.schema,vuavia.client,vuavia.adapter,vuavia.purchase}.ts`: Zod runtime validation, typed read client, registry adapter và no-retry purchase provider. `live-read-only.ts`: smoke GET chủ động bật; `vuavia.test.ts`: contract/error/concurrency/purchase fixtures.
- `packages/sumistore/src/{index.ts,core/supplier.contracts.ts}`, package script: exports/contracts và `vuavia:read-only`.
- `packages/catalog/src/vuavia-read.ts`: durable snapshot/cooldown/advisory lock, sync transaction, Admin metadata/reconciliation. `vuavia-read.test.ts`: DB sync/gates/atomic rollback/redaction tests.
- `packages/catalog/src/{runtime,index,repository,offers}.ts`: registration, read service, filters, gate và native source mapping.
- `packages/contracts/src/{vuavia,catalog,index}.ts`: Admin metadata DTO/query và supplier identity.
- `packages/config/src/index.ts`, `.env.example`, `.env.production.example`: duy nhất secret mới `VUAVIA_API_KEY`; presence report không in key.
- `packages/customer/src/customer-catalog.ts`: native Vuavia gated checkout/Telegram catalog; giá bán và ownership giữ cơ chế hiện có.
- `packages/fulfillment/src/{fulfillment-purchase,fulfillment-recovery,index}.ts`, `supplier-poll.ts`: durable reference/evidence, exact-reference polling, common recovery/fulfillment.
- `apps/worker/src/{fulfillment-runtime,catalog-scheduler,index}.ts`: adapter, schedule và polling hook. `fulfillment-runtime.test.ts`: registry expectation thêm Vuavia, giữ forged-claim guard; `catalog-scheduler.test.ts`: chặn response Vuavia để xác minh scheduler cũ vẫn tiến hành và stop chờ task đọc.
- `apps/api/src/{vuavia-routes,server,admin-routes,catalog-routes,index}.ts`: restricted routes/runtime wiring; `vuavia.integration.test.ts`: payOS → worker → delivery/download integration.
- `packages/admin-server/src/index.ts`, `index.test.ts`: typed server SDK và auth/path contract test.
- `apps/admin/src/lib/server/admin-bff-read-handler.ts`, `apps/admin/src/app/api/admin/[...path]/route.ts`: BFF read/refresh/owner reference binding, không sửa trang UI.
- `compose.production.yml`: chỉ inject secret vào API và Worker, không inject vào frontend/browser build.
- `supabase/migrations/0061_vuavia_integration.sql`: migration duy nhất; xem dưới.

Migration 0061 là mở rộng: thêm supplier/control/poll fields/index và trigger/reference guard; cho phép source currency `UNVERIFIED`; mở rộng native store binding và projection bằng nhánh Vuavia, giữ hai nhánh legacy. UNIQUE supplier order ID chỉ áp dụng Vuavia; supplier reference đã lưu không thể đổi/xóa. Bật RLS/revoke trên bảng control. Có lock/statement timeout, không backfill hoặc xóa dữ liệu supplier cũ.

## 4. Contract API/BFF thực tế

Backend prefix `/admin`; BFF browser prefix `/api/admin` với phần đuôi tương ứng. Response `{data,requestId}`; lỗi `{error:{code},requestId}`. GET read cho role `admin` hoặc `owner`. Browser dùng phiên HttpOnly; không gửi bearer/key VuaVia từ browser. POST BFF bắt buộc session/CSRF/origin hợp lệ, sau đó server chuyển bearer nội bộ; backend từ chối browser Origin/cross-site trực tiếp.

| Method | Backend route | Contract |
|---|---|---|
| GET | `/admin/suppliers/vuavia/status` | configured, supplier status, purchaseEnabled, currencyVerified, approvedAt, read freshness/error timestamps; không key. |
| GET | `/admin/suppliers/vuavia/balance` | `{snapshot}` last-good raw wallet amount với `currency: UNVERIFIED`; chưa sync thì `data:null`; không cộng vào tổng VND. |
| GET | `/admin/suppliers/vuavia/products` | `page=0,size=20` mặc định; page 0..9999, size 1..100; `q`, `categoryId`, `sort=newest/price_asc/price_desc`; source page theo schema công bố, price là raw supplier units, không phải giá bán. |
| GET | `/admin/suppliers/vuavia/orders` | page/size tương tự, metadata page; không bắt buộc response size; `totalAmount` raw, currency UNVERIFIED. |
| GET | `/admin/suppliers/vuavia/orders/:id` | positive safe integer; metadata + deliveredCount; không deliveredItems/deliveryNote/raw payload. |
| GET | `/admin/suppliers/vuavia/reconciliation` | page/size; local order/purchase IDs, external reference, state, error/poll counts/deadline, case status; không account payload. |
| POST | `/admin/suppliers/vuavia/refresh` | Strict body `{endpoint:"products"\|"balance"\|"orders"}`; products sync tất cả trang vào drafts; cooldown 60 giây/endpoint + DB advisory lock; audit actor. |
| POST | `/admin/suppliers/vuavia/reconciliation/:orderId/reference` | **owner**; strict body `{externalOrderId:number, verificationReference:string, confirmedWithSupplier:true}`. UUID local order; reference evidence 10..500 ký tự. Chỉ bind khi RECONCILING, chưa có ID, đã PAID, chưa refund. Unique/immutable reference; audit actor + hash của chứng cứ, không lưu nội dung có thể chứa secret. Enqueue việc poll GET, không POST mua. |
| GET | `/admin/catalog/suppliers/vuavia/health` | `CatalogSupplierHealth` theo naming hiện tại. |
| POST | `/admin/catalog/suppliers/vuavia/sync` | `{}` → `{supplierId:"vuavia",mode:"SNAPSHOT",snapshot}`; cùng sync/cooldown/audit. |
| GET | `/admin/catalog/offers?supplierId=vuavia` | Source offers namespace; stock/cost/source metadata; chưa xác minh tiền thì currency UNVERIFIED. |
| GET | `/admin/catalog/products?supplierId=vuavia` | Store draft DTO hiện có; giá bán riêng. Categories source giữ trong offer metadata; chưa tự tạo public categories. |

`POST /admin/catalog/suppliers/vuavia/sales` đã thay stub 409 bằng luồng bật/tắt thực tế theo yêu cầu tiếp theo; xem mục 9. Chưa tự kích hoạt nguồn trên database vận hành.

SDK: `getVuaviaStatus`, `getVuaviaBalance`, `getVuaviaProducts`, `getVuaviaOrders`, `getVuaviaOrder`, `getVuaviaReconciliation`, `refreshVuavia`, `bindVuaviaReference`; catalog SDK health/sync/filter chấp nhận supplier Vuavia. Refresh/sync Vuavia có timeout 125s để bao phủ full pagination 120s; timeout supplier cũ giữ nguyên. Typed definitions ở `packages/contracts/src/vuavia.ts`.

Client server methods: `getWalletBalance`, `listProducts`, `listOrders`, `getOrder`. Base URL cố định `https://api.vuavia.io/api/v2`, X-Api-Key header, redirect error; timeout 10s bao gồm queue/retries; max body 2 MB; concurrency 2, queue tối đa 32. GET tối đa 2 retries, exponential backoff trong deadline; không retry POST. Product full sync tối đa 100 trang × 100 phần tử, deadline tổng 120s; duplicate/stalled/changing pagination hủy sync trước khi commit. Unknown deliveryType giữ source metadata nhưng không đủ điều kiện bật offer.

## 5. Purchase, polling, bảo vệ dữ liệu

1. Checkout lấy giá bán/giá nhập/stock mới từ server và chốt DB. Thiếu currency verification/approval/enablement, quá hạn 60s hoặc delivery type lạ thì chặn trước payOS. Local stock hold không phải reservation phía VuaVia; OOS sau thanh toán đi FAILED/reconciliation, giữ lịch sử trả tiền.
2. Worker dùng biên nhận payOS đã verify signature/amount/currency/link/reference, đúng owner/channel và durable intent hiện có. Một intent cho business order; transaction/unique/lease/CAS bảo đảm tối đa một automatic POST. Không truyền partner ref/idempotency header giả vào VuaVia vì chưa có contract.
3. Khi nhận ID hợp lệ, escrow ID cùng evidence trong transaction đầu tiên, unique + immutable. Client giữ ID trong `data.id` kể cả envelope/schema xung quanh không hợp lệ, nhưng vẫn coi kết quả AMBIGUOUS. Crash trước commit vẫn UNKNOWN, không mua lại; owner có thể đối soát bằng chứng độc lập. Không tự so khớp history bằng thời gian/giá/số lượng.
4. DELIVERED chỉ xác nhận khi quantity/total đúng snapshot và đủ số item khác nhau, không rỗng, đáp ứng canonical delivery safety. Chuỗi không bị tách thành user/password hay sửa byte. Dữ liệu không phù hợp contract hiện hữu đi reconciliation; không bỏ bảo vệ để ép giao.
5. PENDING_DELIVERY lưu external ID; chỉ poll GET exact ID sau 30s, backoff 30/60/120/240/300s, tối đa 20 lần, batch 5/tick, advisory lock mỗi purchase. Hết lượt hoặc status/payload/amount lạ → dừng polling + case/notification cần Admin. Lỗi GET tạm thời retry ở lần poll sau, không retry mua. Unknown POST outcome không tự bật poll nếu không có reliable reference.
6. Reconcile qua canonical escrow/fulfillment: AES-GCM với owner-bound AAD và keyring đang có; unique entitlement fingerprints; idempotent delivery jobs; Website dùng download theo owner, Telegram private + ZIP hiện có. Retry delivery không đi vào provider.purchase.
7. Timeout/network/reset/5xx/JSON/schema/outcome không xác định → RECONCILING. Documented 400/401/404/409 không có reference được xử lý definitive failure; không tự hoàn tiền hoặc mua lại. ID đã có nhưng response mâu thuẫn luôn ambiguous.
8. Không log request/body/headers/vendor message; safe metadata only. Admin không nhận deliveryNote hoặc deliveredItems. Error codes whitelist; key echo được loại khỏi encrypted supplier evidence. Balance chưa xác minh không tham gia legacy VND wallet aggregate.

## 6. Kiểm thử và bằng chứng

Log cục bộ có trong `.qa-artifacts/vuavia/` (Git ignored). Migration 0061 chỉ được áp dụng trong schema `test_*` bằng `isolatedTestDatabase`; chưa áp dụng lên schema public/local vận hành, staging hoặc production.

- `pnpm --filter @sumistore/api... build` — PASS; bao gồm dependency TypeScript projects.
- `pnpm --filter @sumistore/worker build` — PASS.
- `pnpm --filter @sumistore/admin typecheck` — PASS.
- `pnpm exec eslint` trên module/test mới — PASS.
- ESLint mở rộng trên toàn bộ file TypeScript thay đổi vẫn báo **2 lỗi `no-explicit-any` có sẵn** ở `getCanbosoProducts`/`getCanbosoOrders` trong `packages/admin-server/src/index.ts` (hai chữ ký giữ nguyên so với HEAD). Root ESLint ignore `apps/admin`, nên hai file BFF được kiểm tra bằng Admin typecheck/test, không tính là lint PASS. Không đổi kiểu public supplier cũ trong nhiệm vụ này.
- `git diff --check` — PASS. Quét 1.315 file tracked/untracked không bị ignore: không có giá trị API key thật; `.env` và `.qa-artifacts/vuavia` được Git ignore.
- Client unit/contracts: GET success/error 401/400/404/409/500, success=false, JSON/schema/optional/null, retry/timeout/network/body bound/concurrency/pagination; purchase disabled/AUTO/MANUAL/unknown/amount/quantity/delivery/reference/redaction/no POST retries.
- Catalog DB: disabled migration gates, multi-page upsert, external ID collision với SumiStore, giá/stock đổi, giữ override Admin, rollback page/network/duplicate/database failures, raw wallet units, metadata redaction.
- Integration DB: signed payOS replay, unpaid denied, nhiều Worker và dispatch CAS, encrypted fulfillment/ownership/download lại, MANUAL concurrent exact-ID polling, timeout/crash/error không mua lại, Telegram, owner reference audit, polling limit và delivery retry.
- `pnpm --filter @sumistore/sumistore vuavia:read-only --confirm-read-only` với `LIVE_READ_ONLY_CONSENT=true` — GET balance/products/history PASS; history rỗng nên order-detail SKIP. Chỉ in endpoint/result/schema, không in key/balance/IDs/account payload.
- Lần `pnpm test` đầu phát hiện coupon integration thất bại do `.env` có `DISCOUNT_MINIMUM_PAYMENT_VND`; bài test xóa DB policy nhưng env vẫn ưu tiên. Không sửa logic coupon. Chạy lại với biến này là chuỗi rỗng trong **process kiểm thử** để test dùng policy fixture như thiết kế; không sửa `.env` của người dùng.
- Lần chạy mặc định tiếp theo gặp PostgreSQL `53200 out of shared memory` khi nhiều test tạo/drop schema cùng lúc. Đã chạy lại từng package và từng file node:test tuần tự (`--test-concurrency=1`), không tăng cấu hình hoặc restart database của người dùng. Test Bot grant/ZIP bị lỗi tài nguyên ở lần đầu đã PASS khi chạy tuần tự.
- Admin frontend: **227/229 PASS, 2 FAIL**. `storefront-footer.test.ts` kỳ vọng nhãn `Chính sách bảo hành`; `customer-dashboard-client.test.ts` kỳ vọng `Website PhoStore` trong khi component trả `Website`. Năm file test/component/config liên quan có Git object hash giống HEAD (bằng chứng `ui-baseline-files.json`); không sửa UI hoặc đổi kỳ vọng để che lỗi ngoài phạm vi.

Kết quả chạy tuần tự trên source/dist cuối (các integration dùng test doubles, không gọi mua thật):

**Tổng cuối: 949/951 test PASS, 2 test UI FAIL có sẵn.** Không còn lỗi test tích hợp Vuavia. Build API/dependencies, Worker và Admin typecheck PASS; lint module/test mới PASS, lint mở rộng còn hai `any` cũ nêu trên. `final-results.json` tổng hợp các log, dùng kết quả Worker chạy lại sau sửa fixture.

| Package | PASS / tổng | Ghi chú |
|---|---:|---|
| `@sumistore/sumistore` | 149 / 149 | Vuavia 30; giữ regression SumiStore và CanBoSo. |
| `@sumistore/catalog` | 57 / 57 | Vuavia DB 4; native catalog, sync và read regression. |
| `@sumistore/admin-server` | 19 / 19 | Thêm Vuavia auth/path SDK contract. |
| `@sumistore/customer` | 16 / 16 | Pricing/catalog/ownership regression. |
| `@sumistore/database` | 38 / 38 | Bao gồm migration/constraints trên schema cô lập. |
| `@sumistore/fulfillment` | 51 / 51 | Delivery, recovery, encryption, idempotency regression. |
| `@sumistore/payments` | 87 / 87 | Coupon env chỉ được cô lập trong process test. |
| `@sumistore/payos` | 18 / 18 | Payment contract regression. |
| `@sumistore/config` | 13 / 13 | Config/security/performance. |
| `@sumistore/security` | 5 / 5 | Encryption/keyring. |
| `@sumistore/api` | 120 / 120 | Vuavia integration 9; signed payOS, Worker concurrency, AUTO/MANUAL, owner download và Telegram. |
| `@sumistore/bot` | 88 / 88 | Telegram navigation, recovery, payment và ownership regression. |
| `@sumistore/worker` | 61 / 61 | Scheduler Vuavia không chặn supplier cũ; registry/source binding, concurrency, crash/recovery và delivery regression. |
| `@sumistore/admin` | 227 / 229 | Hai lỗi nhãn UI có sẵn như mô tả trên. |
| `@sumistore/contracts`, `@sumistore/shared` | Không có test file | Vitest thoát 0 với `--passWithNoTests`; không tính là test PASS. |

Các lệnh tương ứng; chạy từng package tuần tự, với `NODE_ENV=test`, `APP_ENV=test`, `PURCHASE_RUNTIME_MODE=disabled`, `PAYMENT_RUNTIME_MODE=disabled`, `DISCOUNT_MINIMUM_PAYMENT_VND=''` chỉ trong process con:

```powershell
pnpm --filter @sumistore/sumistore test
pnpm --filter @sumistore/catalog exec tsx --test --test-concurrency=1 src/*.test.ts
pnpm --filter @sumistore/admin-server exec tsx --test --test-concurrency=1 src/*.test.ts
pnpm --filter @sumistore/customer exec tsx --test --test-concurrency=1 src/*.test.ts
pnpm --filter @sumistore/database exec tsx --test --test-concurrency=1 src/*.test.ts
pnpm --filter @sumistore/fulfillment exec tsx --test --test-concurrency=1 src/*.test.ts
pnpm --filter @sumistore/payments exec tsx --test --test-concurrency=1 src/*.test.ts
pnpm --filter @sumistore/api exec tsx --test --test-concurrency=1 src/*.test.ts
pnpm --filter @sumistore/bot exec tsx --test --test-concurrency=1 src/*.test.ts
pnpm --filter @sumistore/worker exec tsx --test --test-concurrency=1 src/*.test.ts
pnpm --filter @sumistore/admin exec tsx --tsconfig tsconfig.json --test --test-concurrency=1 "src/**/*.test.ts"
```

Runner cục bộ `.qa-artifacts/vuavia/run-sequential.cjs` thực thi test scripts của toàn bộ package theo cách này, lưu exit code và log riêng. Test scheduler mới ban đầu lỗi fixture dùng chuỗi cho `settings.updated_by` kiểu UUID; đã bỏ assignment không cần thiết và chạy lại toàn bộ Worker ở `sequential-worker-final.log`. Không sửa test runner hoặc cấu hình database vận hành của repository.

## 7. Triển khai và rollback

1. Secret mới duy nhất: `VUAVIA_API_KEY` trên API/Worker server. Không dùng NEXT_PUBLIC, query string, frontend build arg. Sử dụng cùng DATABASE_URL, encryption/keyring và worker runtime hiện hữu.
2. Build và test trước; áp dụng migration **0061** lên local/staging/production theo quy trình migration hiện có. Production chưa được thay đổi trong nhiệm vụ này. Migration dùng lock timeout 3s, statement timeout 30s; nếu bận thì lên lịch lại, không tắt guard.
3. Deploy cùng phiên bản API/Worker/BFF/contracts; hot start constructor không gọi VuaVia. Worker có key sẽ refresh source products/balance mỗi 60s, độc lập legacy cadence; failures chỉ ảnh hưởng snapshot Vuavia.
4. Kiểm tra `/admin/suppliers/vuavia/status`, refresh products/balance. Xem drafts ở API catalog. Admin tự thiết lập tên được duyệt, mô tả, giá bán và publish theo workflow cũ; khi chưa phê duyệt mua/currency, publish/checkout vẫn fail closed.
5. **Không tự enable purchase.** Sau khi deploy, chủ dự án vào **Cài đặt → Cài đặt chung → Bán nguồn Vuavia**. Lần bật đầu, Owner xác nhận đã kiểm tra đơn vị integer VND với Vuavia, đồng ý mua thật và cung cấp thông tin đối chiếu. API kiểm tra runtime thanh toán/nhập hàng live, key, heartbeat Worker, snapshots mới, số dư nguyên dương và offer hợp lệ trước khi ghi phê duyệt và mở gate atomically. Sau đó Owner có thể tắt/bật bằng công tắc; Admin được tắt. Không tự phê duyệt thay Owner, không tự xác minh currency bằng hình dạng con số. Không bật khi thiếu điều kiện.
6. Rollback an toàn: bỏ VUAVIA_API_KEY khỏi server để ngừng reads; đặt `vuavia_purchase_control.enabled=false` và `suppliers.status='DISABLED' WHERE id='vuavia'` để ngừng bán/mua. Giữ bảng, intents, references và ciphertext cho đối soát; không DROP dữ liệu/không enqueue PURCHASE cũ. GET polling cho đơn đã mua cần giữ key và Worker để hoàn tất pending delivery trước khi gỡ runtime. Supplier khác không cần thay đổi config.

## 8. Giới hạn/câu hỏi cho VuaVia

- Chưa có idempotency key/client order ID; không thể chứng minh exactly-once ngoài hệ thống. Crash trước/giữa/sau request có thể mất correlation; không retry tự động.
- Currency/decimal semantics, rate limit, response nullability đầy đủ, tất cả statuses và webhook chưa công bố. Không suy ra VND chỉ vì con số trông giống giá VND.
- `deliveredItems` chỉ được công bố là string[]; một số chuỗi có URL/HTML/format lạ sẽ cần canonical delivery contract được xác nhận trước, hiện đưa đối soát để giữ nguyên bảo vệ.
- GET detail thực tế chưa xác minh vì tài khoản không có lịch sử đơn. Không tạo đơn thật để lấy fixture. Production rollout và live-purchase smoke chưa chạy. Browser QA cho công tắc/hộp thoại mới dùng fixture riêng như mục 9, chưa kiểm tra UI trên production.

## 9. Bổ sung công tắc Vuavia theo yêu cầu tiếp theo

### Thao tác của chủ cửa hàng

- Tại `/admin/settings`, phần Cài đặt chung có **Bán nguồn Vuavia** cạnh SumiStore/CanBoSo. Không tự bật trong quá trình triển khai.
- Khi chưa phê duyệt, Owner bật công tắc để mở hộp thoại. Cần xác nhận VND, xác nhận dùng ví thật và nhập 10–500 ký tự thông tin đã kiểm tra với Vuavia. Không nhập key/password; backend chỉ lưu SHA-256 của nội dung đối chiếu. Đây là Owner attestation, không phải kết quả tự xác minh tiền tệ từ API.
- Sau lần phê duyệt thành công, thông tin được giữ khi tắt; lần bật sau không cần nhập lại, vẫn kiểm tra readiness. Hai role Admin/Owner được tắt; chỉ Owner được bật Vuavia. Tắt không cần runtime live, key hoặc mạng supplier; đơn đã mua vẫn được poll/giao theo luồng hiện hữu.
- Enable không publish sản phẩm hoặc đặt giá bán. Chỉ bật offer có snapshot tối đa 60s, giá integer dương trong safe range, stock dương, mapping store và deliveryType AUTO/MANUAL; offer không hợp lệ tiếp tục tắt. Admin vẫn chỉnh giá/nội dung/publish riêng.

### Contract

Backend `POST /admin/catalog/suppliers/vuavia/sales`; BFF `POST /api/admin/catalog/suppliers/vuavia/sales`. Cùng cookie/session/CSRF/exact-origin và invalidation public catalog hiện hữu. GET health trả thêm `sales: SupplierSalesControlDto`, với `supplierId:'vuavia'`, `approvalRequired`, runtime readiness, counts và blockers. SDK/provider dùng chung `setSupplierSalesEnabled` với hai nguồn cũ.

```json
{
  "action": "enable",
  "approval": {
    "currency": "VND",
    "confirmedNonIdempotentPurchase": true,
    "verificationReference": "Thông tin đối chiếu thực tế với Vuavia, tối thiểu 10 ký tự"
  }
}
```

Sau phê duyệt: `{"action":"enable"}`. Tắt: `{"action":"disable"}`. Body/query được kiểm tra strict; approval chỉ hợp lệ cho enable Vuavia. Enable thiếu phê duyệt → 409 `VUAVIA_APPROVAL_REQUIRED`; thiếu runtime, Worker, balance, snapshots hoặc offers → mã `VUAVIA_*` tương ứng; không ghi phê duyệt/gate một phần. Audit `VUAVIA_SALES_ENABLED`/`VUAVIA_SALES_DISABLED` ghi actor, số offer, hash chứng cứ. Không gọi POST supplier khi bật/tắt. HTTP timeout SDK 145s/browser 150s bao phủ sync phân trang; lỗi/timeout UI tải lại trạng thái trước thao tác tiếp theo.

### File bổ sung/mở rộng

- `packages/catalog/src/vuavia-sales-control.ts`: GET refresh hoặc tái sử dụng snapshot thành công còn mới trong cooldown, readiness, transaction/advisory lock, bật/tắt và audit; không đổi migration 0061.
- `packages/catalog/src/{supplier-sales-control,runtime,index}.ts`: delegate Vuavia qua abstraction cũ; runtime readiness Vuavia yêu cầu payment và purchase đều live.
- `packages/contracts/src/{catalog,vuavia}.ts`, `packages/admin-server/src/index.ts`: mở rộng DTO và typed approval/action.
- `apps/api/src/catalog-routes.ts`: health.sales, strict sales action, Owner enable; `vuavia-sales.test.ts`: 7 DB/API tests.
- `apps/admin/src/app/api/admin/[...path]/route.ts`: BFF sales forwarding/role validation/invalidation; SDK không đưa key ra browser.
- `apps/admin/src/lib/{admin-data-provider,admin-query-client,admin-feedback,query-cache}.ts`: forwarding approval, timeout riêng cho Vuavia, thông báo lỗi và cập nhật catalog qua tab.
- `apps/admin/src/app/admin/(protected)/settings/page.tsx`, `components/VuaviaSalesApprovalDialog.tsx`: công tắc, native accessible modal, hai xác nhận, chứng cứ, trạng thái đang gửi và lỗi inline. `ProductFilters.tsx`: bổ sung type import `SupplierFilter` bị thiếu khi chạy typecheck; giữ các thay đổi catalog đang có trong workspace.
- `packages/admin-server/src/index.test.ts`: test no-retry sales mutation; Admin `vuavia-sales.test.ts` và `vuavia-sales-bff.test.ts`: form/provider/session/CSRF/Owner/invalidation.

### Kết quả kiểm tra đợt bật/tắt

- Build API/dependencies và Worker: PASS. Admin typecheck: PASS. ESLint service/routes/test liên quan: PASS (hai `any` cũ của SDK vẫn là giới hạn lint mở rộng đã ghi ở mục 6).
- SDK **20/20**, Catalog **57/57**, API **127/127**, Admin **234/236**. Hai test FAIL vẫn là nhãn footer và nhãn Website cũ, không thuộc công tắc Vuavia. Không cộng các kết quả này vào tổng 951 của đợt trước; đây là regression chạy lại cho đợt bật/tắt.
- Test mới riêng: API/database **7/7**, SDK sales **1/1**, Admin form/provider/BFF **3/3**. Test doubles/isolated DB; không dùng ví thật. Form/BFF được chạy lại sau chỉnh lỗi inline và CSS responsive.
- Browser QA headless trên component/trang Settings thực tế với auth/provider fixtures riêng trong `.qa-artifacts/vuavia`: desktop 1280×900, mobile 375×667 light/dark, landscape 667×375; PASS. Kiểm tra disabled submit, Escape/focus restoration, enable→disable đúng 2 mutations, không overflow ngang hoặc nút submit bị khuất khi cuộn. Không sửa runtime thành mock.
- Log: `sales-regression-*.log`, `sales-admin-test.log`, `sales-ui-checks.json`, `sales-typecheck.log`, `sales-build.log`. Chưa deploy/restart dịch vụ, chưa áp migration lên public/production, chưa phê duyệt hoặc bật mua thật.
- Rà soát trước commit: Admin typecheck và 19/19 test của catalog query, supplier contract, wallet view model, sales form/provider/BFF PASS trên source cuối; `git diff --check` PASS. Đã cập nhật các báo cáo UI cũ để phản ánh công tắc đã triển khai.

## 10. Xác nhận VND cho số dư ví và sửa hiển thị

- Chủ dự án xác nhận đã kiểm tra API Vuavia: số dư ví dùng VND. `getWallet()` trả `money.currency='VND'`; GET snapshot chuyển nhãn ví cũ `UNVERIFIED` thành VND, giữ nguyên amount, timestamps, error và freshness, không cần migration dữ liệu.
- Thẻ ví định dạng `1.500.000 ₫`, đơn vị VND; số dư bằng 0 vẫn hiển thị `0 ₫`. Backend cũ còn trả `UNVERIFIED` vẫn có fallback hiển thị nguyên đơn vị, không tự quy đổi phía browser.
- Không sửa `vuavia_purchase_control`, giá offer, publication hoặc quyền mua thật. Sales readiness đọc được cả snapshot VND mới và snapshot ví cũ khi đang rollout; các điều kiện Owner approval, integer positive wallet, runtime và Worker vẫn bắt buộc.
- Suy ra thời điểm được làm mới từ `last_attempt_at` + 60s. Khi bị `VUAVIA_REFRESH_COOLDOWN` hoặc `VUAVIA_REFRESH_IN_PROGRESS`, UI tải lại snapshot thay vì gắn lỗi lên dữ liệu vừa lấy thành công. Snapshot thực sự cũ hoặc lỗi vẫn được cảnh báo.
- Thông báo thẻ ví được xuống dòng và giới hạn trong chiều rộng thẻ, có vùng thông báo `aria-live`.
- Kiểm tra: build API/dependencies, Admin typecheck, ESLint backend đã sửa PASS; Admin wallet/sales form/provider/BFF 13/13, Catalog 4/4 và API sales 7/7 PASS. DB chỉ dùng schema test cô lập, không gọi supplier thật.
- Browser QA trên trang Wallet thực tế với provider fixtures riêng: 320/375/1280 px không overflow, light/dark mobile, phục hồi GET khi cooldown giữ trạng thái thành công. Log/ảnh trong `.qa-artifacts/vuavia/wallet-vnd-*` và `check-wallet-vnd.cjs`, không thuộc source runtime. Chưa deploy production hoặc bật mua thật.

## 11. Audit giá vốn, danh mục và nhận diện nguồn

### Nguyên nhân đã xác nhận

- DB local có 857 offer Vuavia: 857 giá `UNVERIFIED`, 857 metadata có category nhưng 0 category đã ánh xạ. SQL Admin chỉ chuyển giá VND thành cost và chỉ join danh mục qua bảng legacy `supplier_products`; endpoint categories trả mảng rỗng cho Vuavia.
- DTO thiếu `deliveryType` dù metadata đã có. Frontend dùng `any` nên typecheck không phát hiện field bị thiếu. `SupplierBadge` ưu tiên `supplier.title` (tên sản phẩm nguồn) hơn tên supplier. Query parser xóa category khi nguồn là Vuavia.
- Đồng bộ không tải lại danh sách category; thông báo sync thành công và nút kiểm tra tồn kho từng hàng còn đi theo nhánh SumiStore với nguồn Vuavia.

### Bản sửa

- Adapter xác định VND cho giá nguồn, giữ nguyên amount. Giá integer trong safe range mới được đưa vào `supplierCostVnd`; decimal không bị làm tròn. Sync không bật offer hoặc publish dù giá đã là VND; mọi purchase approval/readiness gate vẫn giữ nguyên.
- Materialize category với external key `vuavia:<categoryId>` và UUID nội bộ, upsert atomically cùng offers/drafts. Repository trả category/cost/deliveryType trong list, detail, stats; categories và bộ lọc Admin hỗ trợ Vuavia. SumiStore full sync không được deactivate namespace category của Vuavia.
- Migration **0062** backfill category/nhãn VND từ dữ liệu hiện có và cập nhật projection dùng chung. Không sửa giá bán, tên Admin, version, freshness, publication hoặc purchase control. Không sửa checksum migration 0061. Category đã hoạt động qua projection cho storefront khi sản phẩm được duyệt và bật bán bằng workflow hiện hữu.
- Contract `CatalogProductDto.deliveryType` typed, frontend bỏ `any`, nhãn nguồn dùng đúng Vuavia; URL giữ bộ lọc danh mục, sync tải lại categories, row stock refresh gọi đúng supplier.

### Kiểm tra và local rollout

- Build API/dependencies, Admin typecheck PASS; ESLint backend thay đổi PASS. Lệnh ESLint frontend bị root ignore `apps/admin`, không tính là lint PASS.
- Supplier Vuavia 30/30, Catalog toàn package 59/59 (bao gồm upgrade 0061→0062, category isolation, rollback, giữ giá Admin và purchase gates), API Vuavia sales/integration 16/16, Admin query/contract/sync/pricing 14/14 PASS.
- Browser QA headless trên trang Products thực với provider fixtures: giá 160.000 ₫, category Via, AUTO badge và Vuavia label; đồng bộ tải lại dropdown, category đi vào query/URL, mobile 375 px không overflow. Fixtures không nằm trong source runtime.
- Đã chạy `pnpm db:migrate` bằng runner chỉ cho phép PostgreSQL local: 0061 đã có, chỉ 0062 được áp dụng mới. Kiểm tra repository local sau đó: **857 sản phẩm, 13 category, 0 thiếu cost/category/deliveryType, 0 published/effectiveSellable**. Không gọi POST supplier, không chạy migration production. Log/scripts/ảnh cục bộ trong `.qa-artifacts/vuavia/catalog-*`.

## 12. Đồng bộ ví trên Tổng quan

- Dashboard `/admin` đọc snapshot ví của cả SumiStore, CanBoSo và Vuavia, sau đó dùng chung projection VND với trang `/admin/wallet`. CanBoSo chỉ lấy `balanceVnd`; Vuavia chỉ lấy `money.amount` khi `currency='VND'`; không quy đổi USD/USDT.
- Thẻ tổng quan hiển thị đủ ba nguồn, một dòng `Ngưỡng an toàn` dùng policy từ server, và bỏ các nhãn tài sản/đơn vị ngoại tệ lặp trong từng hàng. Khi snapshot không có hoặc policy chưa tải được, giao diện giữ trạng thái chưa xác minh thay vì tự tạo số liệu.
- Đã kiểm tra Admin typecheck, 13 test view model/integration ví và browser QA trang ví VND-only (desktop/mobile, không overflow). Chưa gọi POST mua Vuavia, chưa chạy migration production.

## 13. Audit danh mục CanBoSo

- Response CanBoSo thực tế có `products`, `price`, `availability`, `productType` và `emoji`, nhưng không có `categoryId`, `categoryName` hoặc endpoint categories. Adapter cũ gán category `null`; repository còn trả rỗng cố định cho `supplierId=canboso` và SQL native offer chưa join bảng `categories`.
- Đã dùng `emoji` làm grouping ổn định `emoji:<slug>` trong metadata, materialize namespace `canboso:` và nối vào Admin list/detail/stats/category filter. Đây là nhóm suy ra từ metadata nguồn, không tuyên bố là category chính thức của CanBoSo.
- Migration local bổ sung là `0063_canboso_catalog_categories.sql`; không tự chạy production. Kiểm thử CanBoSo contract 23/23, catalog/database category path PASS; DB local hiện có 205 offer, 50 nhóm CanBoSo và list trả đúng `categoryId/categoryName`.

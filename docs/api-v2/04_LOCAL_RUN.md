# Chạy V1 và V2 độc lập trên local

Không thay URL V1, UI/BFF/Bot hay proxy production. Dùng Node22 và pnpm10.34.5.

## Cài và build

```powershell
pnpm install --frozen-lockfile
pnpm --filter @sumistore/api build
pnpm build:api-v2
pnpm --filter @sumistore/api-v2 typecheck
pnpm --filter @sumistore/api-v2 lint
pnpm test:api-v2
pnpm verify:api-v2-isolation
```

V2 build dùng TypeScript project references cho config/database, không cần Nest CLI global. V2 test sử dụng fixture DB local đã được `isolatedTestDatabase` xác minh là local và tạo schema riêng. Không dùng production DATABASE_URL cho tests. Pool runtime của V2 chỉ đọc; fixture test mới có quyền tạo/xóa schema riêng.

## Hai terminal riêng

Terminal V1: giữ nguyên lệnh và cấu hình đang dùng: `pnpm dev:api`. Không dùng env V2 để bật/tắt V1. Khi thử V1 trên local phải giữ payment/purchase/bot disabled theo môi trường test của bạn.

Terminal V2, cách health-only an toàn, không nạp `.env` V1:

```powershell
$env:APP_ENV='development'
$env:API_V2_HOST='127.0.0.1'
$env:API_V2_PORT='3002'
# Chỉ xóa biến trong terminal V2 nếu muốn chạy health-only.
Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
pnpm build:api-v2
pnpm start:api-v2
```

Nếu cần readiness DB local, truyền DATABASE_URL local của `compose.yml` cho riêng terminal V2:

```powershell
$env:DATABASE_URL='postgresql://sumistore:sumistore_dev_only@127.0.0.1:54329/sumistore'
pnpm start:api-v2
```

Hoặc dùng file env riêng không commit: copy `apps/api-v2/.env.example` tới `.env.v2.local`, chỉnh giá trị rồi chạy `node --env-file=.env.v2.local apps/api-v2/dist/main.js` tại root. Không copy secret production vào file ví dụ. `pnpm dev:api-v2` hỗ trợ watch, cũng chỉ nhận env của process và không tự load file V1.

Smoke GET:

```powershell
curl.exe -i http://127.0.0.1:3001/health
curl.exe -i http://127.0.0.1:3002/api/v2/health
curl.exe -i http://127.0.0.1:3002/api/v2/ready
curl.exe -i http://127.0.0.1:3001/api/v2/health
```

V1 health200; V2 health200; V2 ready200 khi DB thực sự truy cập được hoặc503 khi thiếu/lỗi DB; V1 `/api/v2/health`404. Ctrl+C terminal V2 chỉ dừng V2, V1 tiếp tục hoạt động. Port3001 là default V1, dùng port thực nếu đã override.

## Docker V2 local — project riêng

```powershell
docker compose -f apps/api-v2/compose.local.yml build api-v2
docker compose -f apps/api-v2/compose.local.yml up -d api-v2
curl.exe -i http://127.0.0.1:13002/api/v2/health
docker compose -f apps/api-v2/compose.local.yml stop api-v2
```

Mặc định Docker V2 health-only, ready503. Muốn probe PostgreSQL local đã chạy: đặt `API_V2_LOCAL_DATABASE_URL=postgresql://sumistore:sumistore_dev_only@host.docker.internal:54329/sumistore` trước `up`. Giá trị này chỉ dành Docker local. Không có `depends_on` tới app V1 hoặc worker và không chạy migration lúc khởi động.

## Rollback V2

- Local process: Ctrl+C terminal V2; không dừng terminal V1.
- Docker: `docker compose -f apps/api-v2/compose.local.yml stop api-v2`; sau đó có thể `rm -f api-v2` trong đúng file/project V2. Không dùng `docker compose down` của production/V1.
- Phase1–4 không có schema migration. Phase5: tắt checkout và restart V2; giữ nguyên intent/audit đã commit, không xóa dữ liệu hoặc DDL khi rollback app.
- Nếu sau này có proxy V2 đã được duyệt, rollback rule `/api/v2/` riêng; giữ nguyên mọi rule V1. Phase1 hiện không thêm rule proxy nào.

Config riêng: API_V2_PORT3002; HOST127.0.0.1; LOG_LEVELinfo; DB_POOL_MAX3 (1..10); DB_TIMEOUT_MS1500 (100..5000); RATE_LIMIT_MAX120 (1..600)/phút/socket peer. Docker override HOST0.0.0.0 nhưng publish chỉ loopback. Không cấu hình trust proxy tùy ý.

## Phase 2 — đọc dữ liệu thật

`DATABASE_URL` trong process V2 cần trỏ đến tài khoản DB **chỉ đọc riêng**, không dùng owner/Supabase service role đang phục vụ V1. Tài khoản local owner ở ví dụ readiness phía trên chỉ dùng probe kết nối; business routes sẽ trả 503 nếu role có quyền ghi/superuser/bypass RLS. Không đổi `DATABASE_URL` của process V1.

DBA chuẩn bị role và grants theo môi trường (không có script tự chạy khi app khởi động):

- `LOGIN`, không `SUPERUSER`, `BYPASSRLS` hay membership thừa hưởng quyền ghi. Không sở hữu bảng/schema V1; không có INSERT/UPDATE/DELETE/TRUNCATE kể cả grant theo cột.
- `USAGE` đúng schema và `SELECT` vào `catalog_supplier_projection`, `store_products`, `categories`, `suppliers`, `audit_logs`, `admin_users`, `supplier_read_state`, `supplier_balance_snapshots`, `catalog_sync_runs`. Không cần grants orders/payments/delivery/customer.
- Các bảng đã bật RLS cần policy SELECT chỉ áp dụng cho role V2; không tắt RLS, không grant cho PUBLIC/anon/authenticated để tiện chạy. Phải review với DBA trước khi provisioning production. Quyền DB của server cho phép đọc snapshot; HTTP tiếp tục lọc DTO và kiểm tra membership Admin.
- Kiểm tra schema/projection hiện tại (migrations V1 đến 0066/0067) đã có ở môi trường mục tiêu; V2 không tự chạy hay sửa migration. Readiness chỉ xác nhận kết nối DB, **không chứng nhận grants/RLS cho business routes**; phải smoke catalog + Admin thật trong staging.

Các biến mới, chỉ inject cho V2:

| Biến                               | Mặc định / ý nghĩa                                                                                        |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `API_V2_STOCK_MAX_AGE_SECONDS`     | 60; 1..86400, đồng bộ với policy freshness V1 trước rollout                                               |
| `API_V2_LOW_BALANCE_THRESHOLD_VND` | 100000; integer an toàn >=0; đặt cùng threshold V1/UI                                                     |
| `API_V2_SUPABASE_URL`              | HTTPS project origin `.supabase.co`; chỉ cần cho Admin                                                    |
| `API_V2_SUPABASE_ANON_KEY`         | publishable/anon key của cùng project để GET user; không cần service-role secret                          |
| `API_V2_ADMIN_SUBJECT_ALLOWLIST`   | UUID cách nhau dấu phẩy; rỗng = membership DB quyết định; nếu V1 có allowlist cần cấu hình cùng danh sách |

Không có biến mới cho API key nhà cung cấp vì V2 chỉ đọc snapshot DB. Auth thiếu cấu hình trả503 nếu có bearer hợp lệ, thiếu/sai bearer trả401, không có membership/quyền trả403. Không gửi token bằng query string; không đưa token thật vào lệnh mẫu hoặc docs.

Public smoke: `curl.exe -i http://127.0.0.1:3002/api/v2/catalog/products?limit=24`. Admin smoke chạy bằng test client server-side với session bearer hợp lệ, kiểm tra `/api/v2/admin/suppliers` và `/api/v2/admin/suppliers/vuavia/wallet`. UI/BFF/Bot chưa gọi V2.

Test đầy đủ: PostgreSQL local từ `docker compose -f compose.yml up -d postgres`, sau đó `pnpm test:api-v2`. Fixture chỉ tạo role/policy/schema có tên ngẫu nhiên trong DB local được validator xác minh và tự dọn sau test. Regression V1 cần `NODE_ENV=test`, `APP_ENV=test` vì fulfillment fixtures từ chối môi trường khác; không bypass guard hoặc sửa V1 để chạy test.

### Phase 3 Admin writes

Các biến thêm: `API_V2_ADMIN_WRITES_ENABLED` (mặc định `false`), `API_V2_ADMIN_WRITE_DATABASE_URL` và `API_V2_SUPABASE_SERVICE_KEY` cho image Storage server-only. Role ghi phải khác role đọc, không superuser/bypassrls, không quyền ghi orders/payments/suppliers/jobs/audit ngoài các cột audit insert được allowlist. Khi bật ở staging, chạy `pnpm --filter @sumistore/api-v2 exec node --test test/admin-crud.test.mjs` trước smoke. Không bật production hoặc đổi Compose production.

Mutation chỉ nhận JSON bearer server-to-server; Origin/cookie/Sec-Fetch-Site bị403, query400, non-JSON/content-encoding415, body>64KiB413. Không sửa UI/BFF để gọi V2 trong phase này.

Writer DSN và reader DSN phải cùng host/port/database/options search_path, khác username; validator từ chối khác target hoặc dùng cùng role. Pool writer max1, thêm tối đa1 connection vào ngân sách V2. Hạ flag và restart V2 để rollback code; không rollback dữ liệu/audit đã commit.

Grants writer chỉ cấp cho schema của PhoStore, kèm RLS policy cho đúng dedicated role:

- SELECT: `admin_users`, `store_products`, `settings`, `discount_codes`, `discount_code_scopes`, `discount_reservations`, `api_v2_checkout_discount_reservations`, `audit_logs`. Không đọc customer/payment/delivery.
- UPDATE `store_products`: `display_name,display_description,sale_price_vnd,version,overrides_updated_at,updated_at,website_image_path`.
- INSERT `settings`: `key,value,updated_by,updated_at`; UPDATE `settings`: `value,updated_by,updated_at`. RLS ghi phải giới hạn key vào `sales_maintenance,catalog_sync_interval_seconds,payment_runtime_enabled,purchase_runtime_enabled,bot_polling_enabled`.
- INSERT `audit_logs`: `admin_user_id,actor_subject,action,aggregate_type,aggregate_id,metadata`. Không grant UPDATE/DELETE audit.
- INSERT `discount_codes`: `id,code,discount_type,discount_value,max_discount_vnd,min_order_vnd,starts_at,expires_at,is_active,visibility,scope,total_usage_limit,per_customer_limit,created_by,updated_by`. UPDATE cùng nhóm rule/status, cộng `revision,updated_at`, bỏ `id,created_by`.
- INSERT `discount_code_scopes`: `code_id,product_id,category_id`; DELETE scope được phép trong transaction thay rule chưa dùng. Không grant DELETE discount hoặc quyền ghi reservation/order.

Không grant UPDATE/INSERT cả bảng để tiện cấu hình: credential quá rộng sẽ bị503 trước nghiệp vụ. RLS không bị tắt, role không sở hữu schema/bảng hoặc có BYPASSRLS. DBA cần review policies trước staging; app không tự cấp role, grants, policy hay chạy migration production. Fixture integration tạo policy/grants trong schema local riêng rồi tự xóa.

Settings và promotion dùng bảng V1 đang đọc: thay override có thể làm V1 đổi hành vi runtime; bật mã/đổi visibility có thể làm mã xuất hiện trên public V1. Do đó flag ghi V2 vẫn OFF, chưa thực hiện bất kỳ mutation production nào. Không coi việc hoàn thành code là phê duyệt bật mua/thanh toán/Bot hoặc cutover Admin.

## Phase 4 Orders read-only

Không thêm env hoặc pool. Dùng reader role `DATABASE_URL` và Supabase origin/anon key V2 hiện có. Readiness chỉ kiểm tra kết nối; cần smoke bằng bearer fixture/staging thật cho cả Admin lẫn customer.

DBA review SELECT/RLS cho thêm: `orders`, `payment_intents`, `payment_events`, `purchase_events`, `fulfillments`, `delivery_attempts`, `fulfillment_delivery_parts`, `synthetic_purchase_authorizations`, `customer_identities`; `store_products/admin_users` đã dùng từ phase trước. Không grant UPDATE/INSERT/DELETE để đọc orders, không cấp rộng cho anon/authenticated/PUBLIC. Customer mapping chỉ cần `customer_id,provider,provider_subject,verified_at`; không cần session/token bảng auth. Queries chỉ đọc các field cần thiết và kiểm tra sealed evidence bằng SQL; không giải mã hoặc trả blob/key/account qua HTTP. Chưa provisioning role/policy/migration production.

Admin có thể xem các đơn qua membership; customer phải có SUPABASE identity `verified_at` không null, chặt hơn verifier V1 vốn chỉ yêu cầu mapping. Trước cutover cần kiểm tra/backfill identity bằng luồng auth V1 được phép; V2 không tự provision hay sửa identity. Không sử dụng Telegram numeric ID hoặc role header để giả lập ownership.

Test: `pnpm --filter @sumistore/api-v2 test:integration` hoặc `pnpm test:api-v2`; có kiểm thử V1 evidence SQL so với V2 và IDOR404. Tránh chạy toàn bộ V1/V2 regression song song trên Docker DB nhỏ vì timeout gate1500ms được giữ nguyên; chạy từng bộ, không nới timeout runtime chỉ để làm test xanh. Phase5 được yêu cầu triển khai riêng bên dưới; payment/fulfillment và đổi consumer vẫn cần yêu cầu riêng.

### Phase 5 Checkout intent (payment vẫn tắt)

Phase17 cần migration `0060`, phase05, phase06, phase13 và phase14. Áp dụng các phase theo thứ tự số, gồm cả phase15 trước khi mở checkout. Phase17 bổ sung guard trên bảng discount dùng chung để V1 và V2 tính cùng hạn mức.

Checkout writer cần SELECT catalog, customer identity, discount rules/scopes và hai ledger discount. Cấp INSERT theo allowlist của checkout writer, `UPDATE(version)` trên `store_products` để khóa dòng và `UPDATE(bucket_start,request_count)` trên `api_v2_checkout_discount_rate_limits`. Payment writer cần SELECT hai ledger và rules/scopes, `UPDATE(revision)` trên `discount_codes` để khóa cùng dòng với V1, INSERT và UPDATE theo allowlist trên V2 discount reservations, cùng `UPDATE(expires_at,released_at)` trên stock reservations. Reader và admin writer cần SELECT hai ledger để tính usage. Áp dụng RLS policy tương ứng cho từng role.

Biến mới đều mặc định tắt/rỗng: `API_V2_CHECKOUT_ENABLED=false`, `API_V2_CHECKOUT_DATABASE_URL`, `API_V2_CHECKOUT_QUOTE_SECRET` (tối thiểu32 ký tự). Khi bật ở staging phải có `DATABASE_URL`, Supabase URL/anon key và hai DSN khác username nhưng cùng host/port/database/options. Quote endpoint có thể đọc khi cờ tạo intent tắt; `POST /api/v2/customer/checkout` chỉ mở khi cờ bật. Không bật cờ production ở phase này; chưa có payment link, webhook, supplier POST, reservation, queue hay consumer cutover.

Kiểm thử: `pnpm --filter @sumistore/api-v2 exec node --test test/checkout.test.mjs` hoặc `pnpm --filter @sumistore/api-v2 test:integration`. Test tạo role/schema riêng và tự dọn; không dùng production DSN.

### Phase 6 — payment/webhook foundation, live OFF

Apply SQL `apps/api-v2/sql/phase06-payments.sql` sau Phase5 trong staging, không chạy qua app startup hoặc migration V1. DBA cấp role payment khác reader/checkout/Admin, cùng target/options; chỉ SELECT và INSERT/UPDATE đúng `paymentInsertGrants`/`paymentUpdateGrants` trong payment-write-database.service.ts, với RLS policy riêng. Không grant ghi orders/payments/payment_intents/worker_jobs V1, runtime control, provider_link_id hay outbox dispatch state.

Các biến phase06 gồm `API_V2_PAYMENT_ENABLED=false`, `API_V2_PAYMENT_LIVE_ENABLED=false`, `API_V2_PAYMENT_DATABASE_URL`, `API_V2_PAYMENT_WEBHOOK_SECRET` (checksum key PayOS tối thiểu 32 ký tự) và `API_V2_PAYOS_CLIENT_ID`. Staging cần DB reader, DSN payment riêng, Supabase config và merchant/checksum. Điều kiện gọi provider live nằm ở mục Phase 24.

Durable runtime control mặc định disabled. DBA phải xác nhận một merchant V2 riêng và approval reference trước khi bật nhận evidence trong staging. Guard từ chối fingerprint đã xuất hiện ở V1; điều này không thay thế bước xác nhận merchant/channel routing ngoài hệ thống. Không đủ điều kiện thu tiền thật cho đến khi chốt ownership catalog/stock/order/provider và cơ chế dispatch riêng.

Test: `pnpm --filter @sumistore/api-v2 exec node --test test/payments.test.mjs`; fixture tạo role/schema và SDK-signed receipts trong local, không gọi provider. Rollback: hạ payment flag và restart V2; giữ inbox/outbox/audit để đối soát, không drop dữ liệu. Không consumer/scheduler/live dispatch nào được khởi động.

### Phase 7 — purchase/fulfillment foundation, live POST OFF

Apply `apps/api-v2/sql/phase07-fulfillment.sql` thủ công sau Phase5/6 trong staging. Role fulfillment khác reader/checkout/payment/Admin, non-superuser/non-bypassrls; chỉ grants allowlist ở `fulfillment-write-database.service.ts`, không có INSERT dispatch fence/token, supplier controls, V1 orders/purchases/fulfillments/jobs. Supplier control và runtime control cần approval reference. Registry hiện đăng ký SumiStore/CanBoSo/Vuavia; nguồn thứ tư phải register explicit.

Env: `API_V2_FULFILLMENT_ENABLED=false`, `API_V2_FULFILLMENT_LIVE_ENABLED=false`, `API_V2_FULFILLMENT_DATABASE_URL`, `API_V2_FULFILLMENT_EVIDENCE_SECRET`, `API_V2_FULFILLMENT_ENCRYPTION_KEY` (base64 32 bytes), `API_V2_FULFILLMENT_KEY_VERSION`. Evidence secret phải khác payment/quote secret. `LIVE_ENABLED=true` bị reject; không có supplier API key, POST, retry worker hay Telegram consumer.

Evidence relay không phải supplier webhook contract: HMAC raw body bằng `phostore:v2:fulfillment-evidence:v1\n<unix timestamp>\n<raw>`, gửi timestamp/signature headers. Chỉ relay nội bộ được cấp secret; evidence xác minh dispatch fence, supplier/operation/token, terms/cost/quantity, then seal delivery. Test `pnpm --filter @sumistore/api-v2 exec node --test test/fulfillment.test.mjs`.

`UPDATE(updated_at)` trên `api_v2_payments`, `orders` và `fulfillments`, cùng `UPDATE(version)` trên `store_products`, cho phép fulfillment writer khóa `FOR SHARE`. Writer cần SELECT tương ứng cho các dòng khóa, evidence/outbox/payment control và merchant authority. `API_V2_FULFILLMENT_KEYRING_FILE` trỏ đến file JSON keyring trong runtime. Giữ các key version đã dùng để đọc artifact cũ.

Worker sandbox đặt job `purchase-reservation:<paymentId>` từ outbox `PAYMENT_CONFIRMED`. Worker role cần SELECT/RLS trên `api_v2_payment_outbox`, `api_v2_payments`, `api_v2_fulfillment_runtime_control` và `api_v2_supplier_purchases`. Fulfillment writer xác minh payment evidence trước khi tạo purchase và outbox `DISPATCH` trong cùng transaction. Lỗi reservation dùng retry/dead-letter của worker.

Phase18 mở rộng schema phase07. Cấp cho fulfillment writer quyền INSERT `provider_reference_sealed` trên inbox và UPDATE `poll_attempts,poll_after,poll_enabled` trên purchase theo allowlist. `API_V2_SUPPLIER_LOOKUP_ENABLED` mặc định `false`. Worker V2 hỗ trợ tra lịch sử SumiStore theo partner ref và GET Vuavia theo mã đơn đã mã hóa trong evidence. Mỗi purchase có tối đa 20 lần tra cứu với backoff 30–300 giây. Hết lượt sẽ ghi audit và yêu cầu đối soát.

Worker cần SELECT/RLS trên `api_v2_fulfillment_outbox` khi fulfillment bật và trên `api_v2_payment_outbox` khi payment bật để tạo job đối soát từ sự kiện `RECONCILE_REQUIRED`.

Phase19 yêu cầu phase05–07 và bổ sung `api_v2_refund_requests`, `api_v2_refund_events` cho payment V2. Reader cần SELECT/RLS trên hai bảng. Payment writer cần SELECT/RLS trên hai bảng và các bảng purchase/delivery liên quan, cùng quyền INSERT/UPDATE theo allowlist. Fulfillment writer và worker cần SELECT/RLS trên `api_v2_refund_requests` trước khi chạy luồng mua V2. Customer request yêu cầu receipt đã xác minh. Owner action khóa dòng payment và kiểm tra revision, evidence và dispatch fence trước khi chuyển refund sang pending. Ghi nhận chuyển khoản thủ công giữ yêu cầu ở `PENDING_CONFIRMATION` để chờ xác minh.

Với đơn lịch sử, admin writer cần `UPDATE(refund_state)` trên `orders` để ghi `REFUND_PENDING` trong cùng transaction với yêu cầu. Reader và admin writer cần SELECT trên các bảng bằng chứng capture, purchase và delivery được dùng trong order resolution.

Phase20 yêu cầu phase05, phase06, phase07 và phase19. Áp dụng phase20 trước khi triển khai bản checkout dùng `owner_telegram_snapshot`. Checkout writer cần INSERT cột mới. Worker role cần SELECT cùng INSERT/UPDATE đúng allowlist trên notification queue và SELECT/RLS trên customers, customer identities, payment control, checkout intents, payment inbox/outbox, purchase/delivery, refund requests và refund events. Reader cần SELECT/RLS trên queue cho metrics khi recovery được cấu hình.

`API_V2_TELEGRAM_RECOVERY_ENABLED` mặc định `false`. Khi worker sở hữu lease V2, consumer xử lý các sự kiện đối soát và hoàn tiền cho checkout Telegram có recipient snapshot khớp với identity đã xác minh. Các checkout cũ thiếu snapshot được loại khỏi luồng gửi. Consumer lưu message ID khi Telegram xác nhận, giới hạn retry 429 và đưa lần gửi chưa rõ kết quả vào `UNKNOWN` để đối soát.

`API_V2_TELEGRAM_HISTORICAL_RECOVERY_ENABLED` mặc định `false`. Chỉ bật trong đợt chuyển worker đã được phê duyệt. Worker V2 đợi heartbeat fulfillment V1 hết hạn và dùng trực tiếp ledger `recovery_notifications` để tiếp tục lease, giới hạn retry và message ID hiện có. Cấp SELECT/RLS cho các nguồn kiểm tra trong `historical-recovery.service.ts` và `recoveryNotificationEligibility`. Cấp UPDATE trên các cột allowlist của `recovery_notifications` trong `worker-write-database.service.ts` và INSERT các cột audit được trigger V1 sử dụng.

### Phase 21 Telegram delivery

`phase21-telegram-delivery.sql` yêu cầu phase20 và thêm snapshot nội dung giao hàng vào checkout. Checkout writer cần quyền INSERT trên `delivery_metadata_snapshot`. Reader, checkout writer và payment writer cần SELECT trên `store_products.usage_instructions` và `store_products.warranty_policy` vì dùng chung truy vấn catalog lúc checkout. Reader và payment writer cần SELECT/RLS trên `api_v2_telegram_delivery_parts`.

Worker cần SELECT/INSERT/UPDATE trên delivery parts theo allowlist trong `worker-write-database.service.ts`, INSERT audit và SELECT/RLS trên fulfillment control, outbox, purchase và sealed delivery, checkout, payment control, payment inbox/outbox, refund requests, customers và customer identities. `UPDATE(updated_at)` trên purchase và payment cho phép `FOR SHARE`. Fulfillment writer cần SELECT/RLS và quyền UPDATE theo allowlist cho thao tác retry của owner. Chính sách UPDATE của fulfillment writer chỉ cho phép chuyển phần giao hàng đủ điều kiện từ `FAILED` sang `QUEUED`.

`API_V2_TELEGRAM_DELIVERY_ENABLED` mặc định `false`. Worker dùng lease V2 và tiêu thụ `FULFILLMENT_CONFIRMED` đối với checkout có recipient snapshot. Mỗi phần giữ khóa gửi riêng và chỉ chuyển `SENT` sau khi Telegram xác nhận đúng private chat. Retry tự động chỉ áp dụng cho 429 với thời gian chờ hợp lệ. Lần gửi mất xác nhận chuyển sang `UNKNOWN` và xuất hiện trong danh sách đối soát. Checkout cũ thiếu recipient snapshot tiếp tục dùng đường tải đã được cấp quyền.

### Phase 22 Website checkout token

`phase22-website-checkout-token.sql` yêu cầu phase05 và phase06. Payment writer cần SELECT trên bảng token và INSERT trên `payment_id`, `token`. Reader cần SELECT/RLS trên bảng token và các cột checkout/payment dùng trong `website-payment.service.ts`. Lookup lịch sử cần SELECT/RLS trên các cột trạng thái và hướng dẫn thanh toán website V1 trong truy vấn của service. Token được trả kèm `Cache-Control: no-store, private` sau khi xác nhận identity và chủ đơn. `API_V2_CHECKOUT_PRODUCT_TOKEN_SECRET` là khóa tùy chọn để kiểm tra token sản phẩm đã ký. Tạo payment link live vẫn chịu các giới hạn cấu hình hiện hành.

Phase22 cũng thêm `api_v2_payments.mode` bất biến. Dữ liệu V2 hiện có được phân loại `TEST` vì live issuance trước đó bị startup gate chặn. Payment writer cần INSERT và SELECT cột này. Worker cần SELECT để giới hạn luồng PayOS và Telegram thật cho payment `LIVE`.

Order reader cần SELECT/RLS trên payment, checkout, supplier purchase, delivery parts, signed inbox/outbox, payment control, refund ledger và cột timeline được dùng trong `order-read.sql.ts`. Fulfillment writer cần SELECT/RLS trên bảng delivery parts và các snapshot của V2 để kiểm tra quyền tải file.

### Phase 23 Xác minh hoàn tiền

`phase23-refund-verification.sql` yêu cầu phase19. Reader và payment writer cần SELECT/RLS trên `api_v2_refund_verifications`, chỉ cấp INSERT cho identity đối soát ngân hàng độc lập. Identity đó cần SELECT trên dữ liệu yêu cầu hoàn tiền dùng để xác minh binding. Bản ghi xác minh gắn với yêu cầu hoàn tiền, payment, số tiền VND, tham chiếu và hash bằng chứng. Mỗi giao dịch ngân hàng chỉ được dùng một lần qua `bank_transfer_hash`. Thao tác owner `REFUNDED` kiểm tra bản ghi và chứng từ thanh toán dưới khóa trước khi cập nhật revision, ghi event và audit. Việc nhập dữ liệu đối soát từ ngân hàng cần tích hợp riêng.

### Liên kết tài khoản Telegram

`POST /api/v2/customer/auth/telegram/link` yêu cầu bearer token của khách hàng và `API_V2_TELEGRAM_BOT_USERNAME`. Bot xác nhận challenge qua `/start link_…` hoặc `/menu link_…` trong chat riêng. Telegram role cần SELECT và quyền ghi theo cột của giao dịch `confirmBotLinkInTransaction` trên các bảng identity, challenge, customer và session. Role cũng cần SELECT trên lịch sử V1 và `api_v2_checkout_intents.customer_id` để bảo vệ hồ sơ đã có giao dịch. Token gốc chỉ xuất hiện trong phản hồi tạo challenge. DB lưu hash và thời hạn 10 phút.

### Phase 24 Live dispatch approval

`phase24-live-dispatch-approval.sql` yêu cầu phase06, phase07, phase09, phase14 và phase22. Các cờ live mặc định `false`. Cấu hình live yêu cầu checkout, payment, fulfillment, worker và funding gate. Merchant và supplier phải có approval và mốc cutover trong DB. Supplier control ràng buộc fingerprint khóa theo `liveSupplierFingerprint`. Telegram checkout live yêu cầu delivery worker đã được cấu hình.

Payment writer cần SELECT trên live approval, supplier controls, nguồn funding và SELECT cùng UPDATE trên `api_v2_worker_leases.updated_at` để khóa lease khi claim. Fulfillment writer cần quyền khóa lease tương tự, các cột INSERT của dispatch fence, SELECT trên live approval và funding, cùng UPDATE giới hạn trên quota CanBoSo. Runtime roles không có quyền ghi approval. DDL không cấp approval hoặc chuyển ownership.

### Phase 25 Website delivery ACK

`phase25-website-delivery.sql` yêu cầu phase07, phase19, phase21 và phase22. Worker dùng lease V2 để xác minh chứng từ thanh toán, mở sealed evidence, kiểm tra artifact và ghi ACK `WEB:<delivery_id>:<part_no>` cho từng phần. Checkout website LIVE cần publication ACK trước khi tải. Owner có thể chạy lại publication khi trạng thái là `FAILED`. Reader, payment writer và fulfillment writer cần SELECT/RLS trên `api_v2_website_deliveries`. Fulfillment writer cần quyền INSERT và UPDATE theo allowlist.

### Phase 26 Purchase inputs

`phase26-purchase-inputs.sql` lưu purchase inputs đã chuẩn hóa dưới dạng AES-256-GCM sealed JSON theo checkout intent và customer. Quote HMAC có fingerprint input, replay kiểm tra lại fingerprint và idempotency. Checkout writer cần INSERT trên `api_v2_checkout_purchase_inputs`. Payment/fulfillment writer cần SELECT, giải mã bằng keyring V2 và áp dụng lại `validatePurchaseInputs` trước khi phát hành PayOS hoặc supplier POST. Input thô không xuất hiện trong DTO, audit hay log.

### Phase 27 Settlement guards

`phase27-settlement-guards.sql` thêm claim fence cho entitlement và bảng coverage do identity đối soát ví ghi sau khi supplier debit đã được xác minh. Fulfillment writer INSERT claim trong cùng transaction với evidence, khóa theo fingerprint và kiểm tra cả claim V1 lẫn V2. Funding gate tính các reservation `SETTLED` chưa có coverage như khoản đã chi. Chỉ reservation không có dispatch fence mới được release.

Catalog writer cần INSERT trên `api_v2_wallet_snapshot_bindings` và SELECT cột ID của snapshot để gắn snapshot với credential fingerprint trong cùng giao dịch. Payment writer và fulfillment writer cần SELECT trên bảng binding và coverage khi check funding. Identity đối soát cần INSERT coverage cùng các SELECT để trigger xác nhận nguồn ví, dispatch fence và supplier reference.

### Phase 28 Historical purchase and delivery recovery

`phase28-historical-purchase-recovery.sql` thêm approval theo order, nguồn và fingerprint từ preview. Approval cần còn hạn, V2 worker phải sở hữu lease và heartbeat fulfillment V1 phải hết hạn. Fulfillment writer cần SELECT trên approval cùng các quyền theo cột trong allowlist mới trên ledger lịch sử. Identity cấp approval cần quyền INSERT riêng.

## Admin và customer đọc hai ledger

Các route overview, revenue, payment, order và dashboard đọc V1 theo mặc định. Khi cấu hình `API_V2_PAYMENT_ENABLED=true`, DBA cấp policy SELECT cho reader trên các cột sử dụng của V2 payment, checkout, token, inbox, review, refund và delivery. Cấp quyền đọc các cột nhật ký trong `audit_logs` để hiển thị lịch sử payment V2. Admin overview cần đọc wallet snapshots, catalog runs, settings, fulfillment runtime heartbeat và worker job status. Khi `API_V2_WORKER_ENABLED=true`, overview đọc thêm V2 lease và dead-letter timestamps. Các truy vấn nằm trong `admin-read.service.ts`, `admin-payment-history.ts` và `order-read.sql.ts`.

Admin customer list và detail chỉ hiện thông tin định danh Telegram cho owner có audit writer. Dùng `API_V2_ADMIN_WRITES_ENABLED` và role admin writer hiện có với SELECT membership và INSERT audit theo allowlist. Khi writer chưa được cấu hình, các route trả projection đã che định danh. Nếu thao tác audit thất bại, request owner không trả dữ liệu định danh.

Native V2 worker xử lý các job giao hàng đã được phép khôi phục và các đơn cũ có backlog approval khi fulfillment live được cấu hình sau cutover. Telegram lịch sử cũng cần `API_V2_TELEGRAM_HISTORICAL_RECOVERY_ENABLED`. Job dùng part ledger cũ và ghi ACK vào attempt tương ứng. Hết lease sau dispatch chuyển part sang `SEND_UNKNOWN` để đối soát.

Lệnh full/integration/e2e V2 giới hạn1 file test một lúc để tránh áp lực DB local. Test lock/idempotency/concurrent request bên trong file vẫn chạy song song. Chạy V1 và V2 theo lượt riêng; không tăng `API_V2_DB_TIMEOUT_MS` chỉ để làm test xanh.

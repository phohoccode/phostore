# Kiến trúc API V2 — độc lập với V1

## Boundaries đã chốt

`apps/api-v2` là NestJS modular monolith riêng dùng FastifyAdapter, process/port/logger/config/shutdown riêng. `apps/api` vẫn tồn tại nguyên vẹn. Phase1 khởi tạo HealthModule; Phase2 thêm CatalogReadModule và SupplierReadModule; Phase3 thêm Admin catalog/settings/discount; Phase4 thêm Orders read-only cho Admin/customer. Phase5 thêm checkout quote/intent riêng. Phase6 thêm payment state/webhook evidence; Phase7 thêm purchase intent/evidence và encrypted delivery. Phase10 thêm operational worker foundation, nhưng worker mặc định tắt và không thể bật khi V1 còn là owner.

```text
apps/api-v2/
  src/main.ts                    bootstrap process
  src/bootstrap.ts               create/init app để test, không listen khi import
  src/app.module.ts              composition root
  src/common/config/             validate config, không log values
  src/common/database/           singleton pool, read-only readiness, shutdown
                                 read pool + optional restricted Admin write pool
  src/common/auth/               shared Supabase guard, verified request identity
  src/common/logging/            Pino và Nest bridge; chỉ log safe fields
  src/common/filters/            error envelope thống nhất
  src/common/pipes/              validation không trả raw input
  src/modules/health/            health + ready
  src/modules/catalog/           public read-only catalog projection
  src/modules/suppliers/         verified Admin supplier/wallet snapshots
  src/modules/admin-catalog/     draft metadata/pricing, shared V1 version CAS
  src/modules/admin-settings/    allowlisted overrides, snapshot revision
  src/modules/admin-promotions/  discount CRUD, revision + archive
  src/modules/orders/            role/ownership-scoped read SQL + safe DTO, no mutations
  src/modules/checkout/          signed quote, V2-owned immutable intent, payment OFF
  src/modules/payments/          SDK signature, bounded raw body, inbox/outbox, review/reconcile
  src/modules/fulfillment/       supplier capability registry, dispatch fence, signed evidence, encrypted delivery
  sql/                          additive DDL V2, DBA áp dụng riêng
  test/                          unit, DB integration, V1/V2 isolation
```

## HTTP contract và security

- Global prefix cố định `api/v2`, không dùng controller versioning tạo URL khác.
- Public GET health/ready và catalog chỉ trả DTO read-only đã allowlist. Admin supplier/wallet phải qua Supabase bearer verification và DB membership; Customer có order reads và quote/intent tách biệt, không thanh toán.
- Non-GET/HEAD bị từ chối trước parsing/DB trừ method/path Admin được allowlist và cờ ghi riêng đã bật, POST quote, và POST tạo intent khi cờ checkout bật. Webhook V2 chỉ nhận khi payment flag bật. Worker không nằm trong HTTP request path; timer chỉ khởi động khi owner V2, DB runtime control xác nhận owner V2 và worker flag bật.
- Admin dùng bearer được xác minh qua Supabase HTTPS và membership DB (`OWNER`/`ADMIN`, active), có allowlist UUID tùy chọn. OWNER mới ghi. Mutation từ chối cookie, Origin và mọi Sec-Fetch-Site; chưa có browser session/CSRF mutation hoặc CORS public cho Admin.
- Request ID canonical UUID hoặc UUID tự sinh; log không ghi URL/query/body/headers/stack/error message thô.
- Body limit64KiB; plugin rate-limit theo socket peer, không trust X-Forwarded-For. Rate limit per-process, đủ cho health-only app nội bộ; nhiều replica/business endpoints cần policy riêng.
- Validation query health/ready strict-empty; error framework/parser/rate-limit đều normalized và không lộ nội bộ. `Cache-Control: no-store` trên mọi response.

## Config và DB

Config V2 chỉ đọc env allowlist của nó; `DATABASE_URL` dùng chung nếu cung cấp. Không parse toàn bộ config V1 hoặc tự enable feature theo cờ mua hàng/thanh toán. Không tự đọc `.env` khi import. Operator dùng env injection hoặc Node `--env-file` riêng.

Pool singleton max3 mặc định, connect/query/statement timeout hữu hạn, application_name riêng, default_transaction_read_only=on; readiness dùng transaction READ ONLY. Business reads chạy `REPEATABLE READ READ ONLY`, kiểm tra role không superuser/bypass RLS và không có quyền ghi bảng/view/cột trong schema hiện tại. Không exposed generic query/SQL endpoint hoặc migration engine mới. Auth Admin là GET duy nhất đi Supabase; không supplier HTTP/payment/Telegram call.

Phase4 dùng cùng pool đọc, không có pool/timer/queue mới. Admin và customer dùng chung `SupabaseUserVerifier` để giới hạn tổng concurrency outbound, timeout và body cap; từng guard giữ request identity WeakMap riêng. Admin allowlist không áp dụng lên customer. Membership Admin hoặc customer identity mapping được kiểm tra cùng transaction snapshot với truy vấn order. Customer filter luôn áp dụng owner trước projection/count/paging và không query timeline nếu chưa resolve được owned order.

Phase5 thêm module `checkout` và một pool ghi riêng chỉ khi `API_V2_CHECKOUT_ENABLED=true`. Pool này chỉ được cấp SELECT các bản ghi cần xác minh, UPDATE cột `store_products.version` để khóa dòng, INSERT vào bảng additive `api_v2_checkout_intents` và INSERT audit; permission gate từ chối superuser, BYPASSRLS, CREATE, DELETE/TRUNCATE và grants ghi ngoài allowlist. Quote HMAC gắn customer subject, product/version/quantity/fingerprint và hết hạn sau120 giây. Transaction SERIALIZABLE khóa sản phẩm, kiểm tra lại publication/maintenance/stock/price, insert intent + audit rồi commit; lỗi hoặc xung đột rollback. Không dùng bảng `orders`, payment, worker, supplier adapter hay V1 queue.

Policy evidence SQL của V1 được biểu diễn riêng trong V2 để tránh import fulfillment runtime/adapter graph; integration test đối chiếu kết quả V1/V2 trên dữ liệu thật. Thay đổi policy V1 sau này cần cập nhật cả projection và parity tests có review. DTO V2 là subset an toàn, không thay DTO V1 hoặc chuyển UI.

Phase6 thêm pool payment riêng chỉ khi `API_V2_PAYMENT_ENABLED=true`. Role chỉ ghi allowlist trên các bảng `api_v2_payments`, `api_v2_payment_inbox`, reviews/outbox và audit. Không ghi V1 order/payment/queue. SDK PayOS xác minh `data` nguyên bản lấy từ raw bytes; event key và receipt hash dedupe trong inbox. Confirmation chỉ cập nhật state V2 và outbox BLOCKED. `API_V2_PAYMENT_LIVE_ENABLED=true` bị config từ chối cho tới khi có kế hoạch sở hữu merchant/product/stock và phê duyệt riêng.

Phase7 thêm pool fulfillment riêng chỉ khi `API_V2_FULFILLMENT_ENABLED=true`. Purchase chỉ được reserve sau payment PAID đã có evidence V2; supplier registry không fallback, supplier thứ tư phải register capability. Dispatch token/fence không thuộc grants runtime nên không thể tự gửi POST; outbox luôn BLOCKED. Evidence relay có HMAC, event/payload/raw hashes, dispatch-token binding, terms/quantity/currency checks, provider reference dedupe và encrypted AES-GCM delivery sealed bằng customer/order AAD. `CONFIRMED`, `PENDING`, `FAILED`, `UNKNOWN` có state guards; unknown/conflict/review không retry POST. `API_V2_FULFILLMENT_LIVE_ENABLED=true` bị config từ chối.

Phase10 thêm `api_v2_worker_leases`, `api_v2_worker_jobs`, dead-letter và reconciliation state. Worker dùng DB role riêng, fencing token cho lease/job claim, exponential backoff bounded và metrics đọc-only qua `/api/v2/admin/operations/worker/metrics`. Worker không đọc/ghi V1 `worker_jobs`, không gọi supplier/Telegram/PayOS và chuyển reconciliation chưa có provider lookup thành `REQUIRES_OWNER`/`BLOCKED`. `API_V2_WORKER_ENABLED=true` yêu cầu `API_V2_WORKER_OWNER=V2`, DSN riêng và DB singleton owner V2; với owner V1 cấu hình bị từ chối.

SIGTERM/SIGINT -> Nest shutdown -> Fastify close -> đóng V2 pool. V1 không có reference hay dependency tới app V2.

Phase3 có pool Admin ghi riêng tối đa1 connection, tối đa2 transaction chạy/chờ, không tự mở khi cờ ghi tắt. Read pool và write pool giữ default READ ONLY; chỉ transaction Admin dùng `BEGIN READ WRITE`. Writer phải là credential khác, cùng host/database/search_path, non-superuser/non-bypassrls, với grants theo cột allowlist. Không cấp quyền ghi order/payment/supplier/job hoặc UPDATE/DELETE audit. Timeout/lock timeout hữu hạn, không tự retry transaction/mutation. Commit mơ hồ trả503; client GET lại version/resource trước khi quyết định tiếp.

Catalog draft dùng row lock + version/CAS của V1. Promotion dùng row lock/revision của V1 và giữ trigger khóa rule đã dùng. Settings không có revision ở V1 nên V2 dùng hash đầy đủ giá trị/timestamp của5 override, SERIALIZABLE + row lock, không sửa schema/V1. V1 settings vẫn là writer không có client CAS; cần một entry point Admin ghi khi cutover sau này để tránh người dùng V1 lưu form cũ sau một commit V2. Hai API không tự ghi lặp cùng request.

## Deployment isolation

File Docker V2 và Compose local là additive, không sửa Dockerfile hay Compose production V1. Local binds `127.0.0.1:13002` -> V2:3002. Restart/rollback V2 bằng service riêng; tuyệt đối không `down` stack V1.

Routing dự kiến sau khi được duyệt (chưa triển khai): rule duy nhất match `/api/v2/` -> port V2; các rule còn lại giữ nguyên. Cần inventory actual VPS trước khi đưa rule vào production, test failure/rollback V2 không ảnh hưởng V1.

Không cutover consumer, không dual-write/dual-consume và không có bước xóa V1 ở bất kỳ phase nào.

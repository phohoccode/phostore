# Audit parity V1 ↔ V2 — 2026-11-21

## Kết luận

V2 đã thêm read contract cho Admin overview/customers, payment summary/health/list, fulfillment health/metrics/list, customer profile/overview/connections/dashboard và public promotions/announcements. Các route này đọc snapshot V1 bằng `DatabaseService` read-only, không dual-write.

V2 **chưa đủ parity để thay thế toàn bộ API V1**. Vì vậy chưa commit/push thay đổi parity lên `main`.

Trong đợt port tiếp theo, V2 đã thêm `LegacyRuntimeModule` làm composition root tùy chọn. Khi `API_V2_LEGACY_LOGIC_ENABLED=true` và có `API_V2_LEGACY_DATABASE_URL`, Nest có thể nạp các engine V1 thật (`@sumistore/catalog`, `@sumistore/payments`, `@sumistore/customer`) cùng order-resolution và expose các route compatibility tương ứng. Cờ mặc định vẫn tắt; đây là cách giữ đầy đủ domain logic mà chưa chuyển ownership production.

## Phần đã port thêm bằng domain engine V1

- `LegacyRuntimeModule` nạp trực tiếp `@sumistore/catalog`, `@sumistore/payments`, `@sumistore/customer`, `@sumistore/fulfillment`, `@sumistore/security` và `@sumistore/sumistore` trong Nest composition root.
- Catalog public/admin products, categories, stats, sync-runs, wallet refresh, offers, supplier sync/sales-control, PaymentEngine read/metrics/health/reconciliation, BotContentStore CRUD/preview/command-sync và announcement CRUD dùng implementation V1 thật.
- Order-resolution/refund policy, ledger, CAS và audit được đưa vào Nest module từ bounded context V1.
- FulfillmentReadRepository, FulfillmentEngine, recovery notification và worker tick có thể được nạp khi live credentials/flags phù hợp.
- Compatibility routes đã có cho PayOS webhook/redirect, Telegram webhook với timing-safe secret và update schema, payment admin metrics/reconciliation, customer checkout/order/delivery/refund delegation, catalog public/admin projection và image mutation, supplier list/health/wallet/sync/sales, supplier-specific CanBoSo/Vuavia reads/refresh, fulfillment admin operations và customer V1 artifact download.
- Tất cả phần trên chỉ nạp khi `API_V2_LEGACY_LOGIC_ENABLED=true` và DSN riêng; mặc định V2 không chiếm ownership V1.

Đợt hoàn thiện hiện tại bổ sung thêm:

- Public/admin catalog projection, category/stat/sync-run/health, wallet refresh, offer listing và website-image replace/remove với version/audit/storage gate của V1.
- Supplier registry list/health/sync/sales, customer order list/detail/delivery/refund/download và website checkout quote/create/status đều delegate trực tiếp tới engine V1.
- Bot-content reset/preview/command sync, Admin settings, discount CRUD/public promotions và payment maintenance timer được composition trong Nest.
- Telegram webhook kiểm tra secret bằng `timingSafeEqual`, validate `update_id`, sau đó chuyển nguyên update vào Grammy bot runtime V1; polling không khởi động.
- Route domain modules V2 trùng với compatibility controllers được loại khỏi `AppModule` khi legacy mode bật, tránh hai engine cùng nhận một side effect.
- Admin overview, revenue timeline, orders và customers dùng nguyên `AdminReadRepository`/projection V1 trong legacy pool thay cho các truy vấn KPI rút gọn.

## Blocker còn lại

1. Payment live parity: route PayOS/redirect và PaymentEngine V1 đã được nạp; PayOS provider contract hiện vẫn fail-closed cho refund thực tế, và live flags bị chặn bởi policy. Cần provider refund/canary riêng trước production.
2. Supplier purchase: read/sync/sales/wallet routes dùng engine V1; provider POST mua hàng chỉ được dựng trong FulfillmentEngine khi `PURCHASE_RUNTIME_MODE=live`, vẫn cần approval/ownership handover thật.
3. Fulfillment side effect: V1 worker engine, recovery notification, ZIP artifact, Telegram webhook và Admin read/actions đã được nạp; polling vẫn tắt, timer chỉ chạy khi worker owner V2 và production migration/canary chưa thực hiện.
4. Order resolution/refund parity: Admin resolution service, CAS, evidence, ledger, manual refund và supplier conflict đã được nạp trong legacy module; provider refund thực tế vẫn là capability chưa cấu hình.
5. Route precedence: khi legacy runtime bật, các module V2 có route trùng vẫn được Nest đăng ký; cần một bước cutover composition rõ ràng (loại module trùng hoặc route gateway) trước khi dùng V2 làm owner.
6. Database compatibility: V1 migrations là nguồn schema duy nhất; V2 bổ sung phase SQL additive. Chưa chạy migration production, grants/RLS phải được đối chiếu ở staging.
7. Worker ownership: lease/fencing/retry/dead-letter/recovery/metrics đã có wiring và shutdown release; ownership vẫn mặc định V1, chưa canary/handover.

## Phương hướng xử lý

- Giữ một owner duy nhất cho từng side effect; không bật V2 chỉ vì route đã tồn tại.
- Hoàn thiện adapter contract và idempotency evidence từng supplier trước khi mở supplier POST.
- Port Admin order-resolution/refund dưới writer role riêng, giữ CAS/revision và audit atomic.
- Chọn thời điểm handover payment/webhook/worker/Telegram, drain V1 queue rồi mới chuyển ownership.
- Thêm browser contract test và staging migration trước canary.

Các thay đổi hiện tại chưa được commit/push vì các blocker trên là khác biệt hành vi thực tế, không phải chỉ khác DTO.

# Báo cáo Phase 5 — Checkout intent an toàn

Ngày: 2026-11-20. Phase 5 được triển khai sau khi Phase 4 đạt kiểm thử. Phạm vi là xác nhận ý định mua và chụp snapshot bất biến; payment, webhook, supplier purchase và fulfillment vẫn tắt.

## Đã triển khai

- `POST /api/v2/customer/checkout/quote` xác minh Supabase customer, kiểm tra sản phẩm public, supplier status/capability gate, maintenance, giá VND nguyên, version và tồn kho còn fresh. Quote được ký HMAC, gắn với subject customer, product, quantity và fingerprint, hết hạn sau 120 giây.
- `POST /api/v2/customer/checkout` chỉ mở khi `API_V2_CHECKOUT_ENABLED=true`. Request bắt buộc quote hợp lệ và idempotency key. Server khóa dòng `store_products` bằng `FOR UPDATE`, kiểm tra lại toàn bộ snapshot rồi ghi `api_v2_checkout_intents` và audit trong transaction `SERIALIZABLE`.
- Cùng idempotency key và cùng payload trả lại cùng intent. Cùng key nhưng quote khác trả `IDEMPOTENCY_CONFLICT`. Xung đột serialization/deadlock/lock timeout chỉ retry transaction nội bộ tối đa hai lần; không retry HTTP supplier/payment.
- `GET /api/v2/customer/checkout/intents/:id` áp dụng ownership trong DB. Intent bất biến bằng trigger; customer khác nhận404.
- Bảng V2 riêng có `owner=API_V2`, `state=AWAITING_PAYMENT_ACTIVATION`, `payment_enabled=false`. Stock reservation nằm trong `phase15-checkout-stock.sql`. Không tạo `orders` V1, `payment_intents`, `payments`, `worker_jobs` hoặc `supplier_purchases`.
- Customer/product ID là tham chiếu snapshot được xác minh trong transaction; không thêm foreign key chặn thao tác xóa dữ liệu V1. Phase6 phải kiểm tra lại toàn bộ khả năng thanh toán, input, giá và tồn kho trước khi chuyển intent thành đơn có payment.

## Bảo vệ quyền và dữ liệu

- Pool checkout chỉ khởi tạo khi cờ bật và dùng DSN riêng. Config từ chối DSN trùng reader/admin writer, khác host/database/options, thiếu quote secret hoặc Supabase config.
- Permission gate từ chối superuser/BYPASSRLS/CREATE/DELETE/TRUNCATE và mọi quyền ghi ngoài allowlist. Role chỉ được SELECT dữ liệu cần thiết, khóa sản phẩm qua `UPDATE(version)`, INSERT intent/audit; không có quyền ghi V1 order/payment/job/supplier.
- Mutation chỉ nhận server-to-server Bearer JSON; Origin, cookie, Sec-Fetch-Site, query hoặc content encoding bị chặn. Quote amount do server tính; client không được gửi amount có thẩm quyền.
- Log redaction loại DSN, secret, quote token và idempotency key. Không trả cost, supplier input thô, payload hash hay binding nội bộ trong DTO.
- `apps/api-v2/sql/phase05-checkout.sql` là DDL additive, không được app tự chạy. DBA phải apply staging trước; chưa chạy migration production.

## Kiểm thử

- Phase 5 PostgreSQL integration: **2/2 PASS**. Bao gồm disabled boundary, auth/ownership/IDOR, quote tamper/expiry, stale price/version, SumiStore/CanBoSo/Vuavia gate, concurrent same-key, immutable snapshot, rollback constraint/audit và không side effect V1.
- V2 full suite: **22/22 PASS**.
- V2 lint và typecheck: PASS.
- Workspace typecheck: PASS.
- V1 regression: **133/133 PASS**; smoke: **11/11 PASS**.
- V1 preservation verifier: 17 protected paths, scripts và lock graph không đổi.
- Docker image `phostore-api-v2:phase05-final` build PASS; chạy UID100, rootfs read-only, cap-drop ALL, health `200` PASS.

## Còn tắt và điều kiện Phase 6

Phase 5 chưa tạo payment link/QR, chưa nhận webhook, chưa đặt hàng supplier, chưa giữ tồn kho và chưa chuyển UI/BFF/Bot. `API_V2_CHECKOUT_ENABLED` giữ `false` mặc định. Phase 6 chỉ bắt đầu sau khi có ownership routing payment/webhook, raw-body signature, inbox/outbox và phê duyệt riêng.

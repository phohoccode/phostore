# Báo cáo Phase 4 — Orders read-only

Ngày: 2026-11-20. Phase 4 thêm đọc đơn hàng và trạng thái fulfillment trên V2; không tạo đơn, không sửa trạng thái, không gọi payment/supplier/Telegram.

## Endpoint

- `GET /api/v2/admin/orders`: Admin/Owner đã xác minh; phân trang tối đa100, độ sâu tối đa10.000, tìm kiếm public code/title, lọc status/channel/date.
- `GET /api/v2/admin/orders/:id`: chi tiết đơn và timeline rút gọn.
- `GET /api/v2/customer/orders`: Supabase identity phải map tới `customer_identities` đã verified; phân trang tối đa50.
- `GET /api/v2/customer/orders/:id`: chỉ trả đơn thuộc customer đã xác minh.

DTO chỉ có public code, tên sản phẩm snapshot, quantity, giá bán/tổng VND, payment/purchase/fulfillment/refund state, channel và delivery evidence. Admin customer reference là hash ngắn; customer không nhận customer ID. Không trả cost, supplier order code, PayOS reference/token, delivery message ID, ciphertext/nonce/auth tag/key version, raw reason/provider metadata hoặc account credentials.

Trạng thái `DELIVERED` chỉ được coi là xác thực khi payment PAID, purchase PURCHASED, fulfillment DELIVERED/NONE refund và persisted delivery evidence hợp lệ theo policy V1. Nếu thiếu evidence, DTO trả `UNKNOWN`/`UNVERIFIED` và attention. Timeline chỉ giữ source/state/time trong tối đa100 event, đã loại reference/reason/message.

## Bảo vệ

- Cùng `DatabaseService.read`: transaction `REPEATABLE READ READ ONLY`, role non-superuser/non-bypassrls, không grants ghi, timeout và admission limit.
- Supabase user verification dùng cùng origin allowlist, response 64KiB, timeout3s, không redirect; Admin còn kiểm tra active OWNER/ADMIN. Customer identity được resolve trong cùng DB snapshot, không chấp nhận `customerId` từ query.
- GET/HEAD only; body/query strict; mutation dưới prefix bị chặn trước parser. Unknown/hidden/foreign order trả404 để không suy diễn existence cho customer.
- Admin list không hiển thị PII thật; Owner không có thêm delivery secret. `no-store`, request ID, safe errors và redacted logs giữ nguyên.

## Kiểm chứng

- Orders integration PostgreSQL thật: Admin role, customer ownership, foreign order404, pagination total/trang rỗng, status/attention, date/search filters, timeline redaction, delivery evidence fail-closed, no mutation và DB read-only.
- V2 Phase1–4 suite: **20/20 PASS**; orders integration **3/3 PASS** gồm parity evidence V1/V2, IDOR, status/filter/paging, timestamp range, unsafe integer, auth outage và read-only.
- V1 regression **133/133 PASS** và smoke **11/11 PASS**; chạy riêng bằng env test chính thức để tránh tranh chấp pool với V2.
- Workspace typecheck, V2 lint, V1 preservation **17 protected paths + old lock graph PASS**.
- Docker image `phostore-api-v2:phase04-final` build và smoke PASS: UID100, rootfs readonly, cap-drop ALL, health200, Admin/customer không bearer401.
- V1 source/deploy/shared packages/migrations/lock graph không đổi. Không production deploy, route proxy, UI/BFF cutover hay schema migration.

## Giới hạn

Phase4 chưa trả delivery content/download, customer payment QR, refund actions, order mutation hoặc fulfillment retry/manual review. Các phần đó thuộc Phase5+ và cần ownership/idempotency/CSRF hoặc customer session contract riêng.

Commit triển khai: `pending` trước khi commit/push Phase4. Không thay đổi V1 source/deploy/schema/consumer, production Compose/nginx, migration hay shared package.

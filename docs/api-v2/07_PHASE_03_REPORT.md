# Báo cáo Phase 3 — Admin CRUD an toàn

Ngày: 2026-11-20. Phase 3 mở rộng V2 với ba domain Admin: catalog draft/pricing, settings override và promotion/discount. Các mutation vẫn tắt mặc định.

## Contract đã triển khai

- `GET /api/v2/admin/catalog/products`, `GET/PATCH /api/v2/admin/catalog/products/:id`: Admin đọc; OWNER sửa title/description/giá VND của draft chưa publish. Payload bắt buộc `version`; CAS trên `store_products.version`. Sản phẩm đã publish chỉ đọc; không có create/delete/publish trong V2.
- `GET/PATCH /api/v2/admin/settings`: Admin đọc override được allowlist; OWNER ghi với hash revision. Đây là dữ liệu persisted, không phải effective config suy ra từ env V1. Nếu bật writes rồi đổi payment/purchase/Bot override, V1 có thể đổi hành vi theo override đó; trong task này chỉ kiểm thử local với các cờ này false, không đổi production.
- `GET/POST /api/v2/admin/discount-codes`, `GET/PUT/PATCH/DELETE /api/v2/admin/discount-codes/:id`: Admin đọc; OWNER tạo/thay đổi/tắt mã. Revision bắt buộc khi thay đổi; POST cần UUID resource do client chọn. DELETE là archive (`is_active=false`), không xóa lịch sử.

## Bảo vệ ghi

- `API_V2_ADMIN_WRITES_ENABLED=false` mặc định. Khi tắt, mutation bị từ chối trước body parsing.
- Khi bật, phải có `API_V2_ADMIN_WRITE_DATABASE_URL` khác role đọc; pool riêng, non-superuser/non-bypassrls, transaction READ WRITE chỉ sau khi role grant được allowlist kiểm tra.
- Mutation chỉ nhận bearer server-to-server, JSON, không Origin/cookie/Sec-Fetch-Site/query string/content encoding. ADMIN chỉ đọc; OWNER mới ghi.
- Catalog dùng version CAS và khóa draft; settings dùng SERIALIZABLE + revision hash để đồng bộ với upsert V1; promotion dùng revision và trigger không cho sửa rule sau reservation.
- Mọi ghi đều có `audit_logs` trong cùng transaction. Audit lỗi, kiểm tra OWNER không đạt, conflict hoặc SQL constraint đều rollback toàn bộ. Quyền được xét trong snapshot transaction, không tuyên bố hủy được request đã chạy khi quyền vừa bị thu hồi.
- Không có route ghi order/payment/supplier purchase/fulfillment; không dual-write consumer, webhook, queue, scheduler hay migration.

## Kiểm thử

- Admin CRUD integration với PostgreSQL thật: role/grant kiểm tra, Owner/Admin, revoke membership, Origin/cookie/strict JSON, CAS race V1/V2, settings conflict, promotion scope/revision/archive, audit rollback và redaction.
- Phase 3 test: 3/3 pass, gồm parity validation discount với schema V1; reservation thật khóa rule, archive giữ usage; row-lock timeout rollback.
- V2 toàn bộ Phase1–3: **17/17 PASS**. Lần chạy đầu có1 failure do parity fixture lấy thời gian Windows so với PostgreSQL; đã sửa test dùng clock PostgreSQL (không sửa stock runtime), toàn bộ suite pass.
- V1 regression: build PASS, **133/133 PASS**, chạy với NODE_ENV/APP_ENV test và purchase/payment disabled như runner chính.
- V1 smoke: **11/11 GET PASS**; V1 preservation so với `d5c12bd`:17 protected paths cùng toàn bộ graph lockfile/scripts cũ không đổi.
- V2 lint, workspace typecheck18 projects và git diff check PASS. Không thêm dependency, migration hay chỉnh shared package.
- Image `phostore-api-v2:phase03-final` build PASS. Docker smoke với UID100, readonly rootfs, drop ALL capability: health200, Admin thiếu bearer401. Container smoke đã dừng/xóa; Compose local có thêm2 biến ghi, production Compose không đổi.

## Vận hành

Không bật `API_V2_ADMIN_WRITES_ENABLED` trên production trong phase này. DBA phải provision role ghi riêng theo các bảng/cột trong source `admin-write-database.service.ts`, test staging với backup và rollback. UI/BFF vẫn gọi V1; chưa cutover.

Pool đọc mặc định tối đa3 connection; pool ghi tùy chọn tối đa1, active/waiting mutation tối đa2. Tất cả session mặc định READ ONLY, transaction mutation mở READ WRITE rõ ràng; settings dùng SERIALIZABLE, các domain khác READ COMMITTED + CAS. Lỗi/timeout/commit không rõ kết quả không tự retry. Client phải GET lại revision/resource ID trước khi tiếp tục. Đọc `/ready` không chứng nhận grants hay schema cho ba domain.

Settings V1 chưa có CAS client, nên người dùng V1 vẫn có thể lưu form cũ sau khi V2 đã commit; trước cutover phải chọn một đường ghi Admin. Thay đổi V1 đã commit trước V2 sẽ làm revision hash khác; overlap bị khóa/serialization xử lý fail-closed. Không dùng dual-write từ frontend hoặc chạy đồng thời scheduler/business engine trong V2.

Implementation commit: `d291c7f`. File mới tập trung dưới `src/common/auth`, `src/common/database`, `src/modules/admin-catalog`, `admin-settings`, `admin-promotions` và `test/admin-crud.test.mjs`. Config/logger/bootstrap/composition root, env/Compose local và test scripts V2 được cập nhật. Bằng chứng regression local ignored: `.qa-artifacts/api-v2/phase03-v1.log`, `phase03-smoke.log`.

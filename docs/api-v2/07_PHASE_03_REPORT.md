# Báo cáo Phase 3 — Admin CRUD an toàn

Ngày: 2026-11-20. Phase 3 mở rộng V2 với ba domain Admin: catalog draft/pricing, settings override và promotion/discount. Các mutation vẫn tắt mặc định.

## Contract đã triển khai

- `GET/PATCH /api/v2/admin/catalog/products` và `/:id`: Admin đọc; OWNER sửa draft chưa publish. Payload bắt buộc `version`; CAS trên `store_products.version`. Sản phẩm đã publish chỉ đọc.
- `GET/PATCH /api/v2/admin/settings`: Admin đọc các override vận hành được allowlist; OWNER ghi với hash revision. Payment, purchase và Bot chỉ lưu override, không tự bật runtime V1.
- `GET/POST/PUT/PATCH/DELETE /api/v2/admin/discount-codes`: Admin đọc; OWNER tạo/thay đổi/tắt mã. Revision bắt buộc; DELETE là archive (`is_active=false`), không xóa lịch sử.

## Bảo vệ ghi

- `API_V2_ADMIN_WRITES_ENABLED=false` mặc định. Khi tắt, mutation bị từ chối trước body parsing.
- Khi bật, phải có `API_V2_ADMIN_WRITE_DATABASE_URL` khác role đọc; pool riêng, non-superuser/non-bypassrls, transaction READ WRITE chỉ sau khi role grant được allowlist kiểm tra.
- Mutation chỉ nhận bearer server-to-server, JSON, không Origin/cookie/Sec-Fetch-Site/query string/content encoding. ADMIN chỉ đọc; OWNER mới ghi.
- Catalog dùng version CAS và khóa draft; settings dùng SERIALIZABLE + revision hash để đồng bộ với upsert V1; promotion dùng revision và trigger không cho sửa rule sau reservation.
- Mọi ghi đều ghi `audit_logs` trong cùng transaction. Audit lỗi, mất quyền Owner, conflict hoặc SQL constraint đều rollback toàn bộ.
- Không có route ghi order/payment/supplier purchase/fulfillment; không dual-write consumer, webhook, queue, scheduler hay migration.

## Kiểm thử

- Admin CRUD integration với PostgreSQL thật: role/grant kiểm tra, Owner/Admin, revoke membership, Origin/cookie/strict JSON, CAS race V1/V2, settings conflict, promotion scope/revision/archive, audit rollback và redaction.
- Phase 3 test: 3/3 pass.
- Phase 2 regression và V1 regression phải chạy lại trước commit/push.

## Vận hành

Không bật `API_V2_ADMIN_WRITES_ENABLED` trên production trong phase này. DBA phải provision role ghi riêng theo các bảng/cột trong source `admin-write-database.service.ts`, test staging với backup và rollback. UI/BFF vẫn gọi V1; chưa cutover.

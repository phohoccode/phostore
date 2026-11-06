# Thay đổi triển khai

- supabase/migrations/0020_zip_delivery.sql: metadata catalog, immutable order format/snapshot, part_kind. Không sửa migration đã áp dụng; không sửa state/job/message_id cũ.
- packages/fulfillment/src/zip-delivery.ts: đóng ZIP memory-only, thông tin đơn tiếng Việt và validation.
- packages/fulfillment/src/delivery.ts: document union thêm ZIP bytes; multipart protected private upload, giữ ACK/classification cũ.
- packages/fulfillment/src/index.ts: chọn planner theo immutable format, lưu kind, dùng cùng planner cho evidence reconciliation. Packaging invalid được escrow/reconciliation trước outbox. TEST P05 vẫn giữ facade cũ.
- packages/catalog/src/repository.ts, packages/contracts/src/catalog.ts: hai field metadata tùy chọn và validation/API DTO; không redesign Dashboard.
- apps/worker/src/fulfillment-runtime.ts: fail closed khi chưa có schema P09.
- packages/fulfillment/src/testing.ts: fixture metadata tùy chọn, chỉ isolated schema.
- apps/worker/src/fulfillment-runtime.test.ts: suite P08 dùng default P08 trong schema test; giữ nguyên kiểm tra legacy.
- Hai zip-delivery.test.ts: unit ZIP/transport và isolated production adapters, migration/cutover, snapshot, failure/race coverage.
- fflate 0.8.3 pin trong fulfillment; dev dependency worker để kiểm tra unzip. Audit phát hiện 0.8.2 có GHSA-px8p-9vwx-vf98 nên đã nâng bản vá trước nghiệm thu. pnpm-lock.yaml cập nhật. Không thêm ENV.

Backward compatibility: mọi đơn tồn tại tại migration vẫn P08 dù chưa PURCHASED. Không chuyển đơn đã giao text sang ZIP. Migrations chỉ chạy isolated schema trong QA; chưa áp dụng runtime database. Rollback không được chạy binary P08 trên queued ZIP orders; xem runbook.

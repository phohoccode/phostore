# Implementation và migrations

## Kiến trúc

Admin lưu `catalog_sync_interval_seconds` trong PostgreSQL. Worker dùng `node-cron` làm wakeup 10 giây; cron không chứa state. Mỗi tick đọc DB, dùng advisory lock, tạo một `CATALOG_SYNC` durable job và run history. Runner claim job bằng lease, `CatalogSync.executeQueued()` chạy Partner API GET, transaction upsert và hoàn tất job. Unique index và advisory lock coalesce các trigger trùng.

## Thay đổi chính

- `0013_catalog_scheduler.sql`: trigger source, counters, settings, `CATALOG_SYNC`, unique queued/running index.
- `0014_preserve_catalog_disabled.sql`: giữ trạng thái tắt của cài đặt cũ chưa từng được Admin lưu.
- `packages/catalog/src/sync.ts`: enqueue/execute queued, idempotent counters, lock và run metadata.
- `apps/worker/src/catalog-scheduler.ts` và `apps/worker/src/index.ts`: scheduler/handler thực tế.
- API/Admin contracts và Settings select: `0, 300, 600, 900, 1800, 3600` giây. Mức 60 giây không cho phép vì quota Partner API chưa được xác minh.
- Production Compose truyền các biến Supplier read-only và Worker lease; không thêm Redis, không thêm purchase/payment flow.

Worker thiếu credential/consent giữ API/Admin hoạt động và báo `UNAVAILABLE`; không fallback mock trong runtime.


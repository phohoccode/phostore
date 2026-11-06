# Audit hiện trạng đồng bộ catalog

Ngày audit: 2026-11-06

| Thành phần | Đã tồn tại | Tự động thật trước thay đổi | Bằng chứng | Quyết định |
|---|---:|---:|---|---|
| Manual Sync API → Supplier GET → DB | Có | Không | `apps/api/src/catalog-routes.ts`, `packages/catalog/src/sync.ts`, `packages/sumistore/src/index.ts` | REUSE |
| Normalize/pagination/retry/timeout | Có | Chỉ khi manual | `CatalogSync.execute`, `SumistoreClient.get` | REUSE |
| Supplier/admin field separation | Có | Có trong manual | `supplier_products` và `store_products`, `CatalogSync.persist` | REUSE |
| Catalog run history/advisory lock | Có | Không có trigger nền | migration `0004_catalog.sql` | REUSE/FIX |
| Durable worker queue/lease | Có | Worker chưa đăng ký catalog handler | `packages/database/src/queue.ts`, `apps/worker/src/runner.ts` | REUSE/FIX |
| Scheduler | Có helper ENV `setInterval` cũ | Không phù hợp production | `packages/catalog/src/scheduler.ts` | REPLACE bằng Worker wakeup + DB queue |
| Admin cycle setting | UI chỉ hiển thị ENV | Không | Settings page và API settings ban đầu | IMPLEMENT DB setting + status |
| Bot/Admin read model | Có | Đọc PostgreSQL thật | `packages/customer/src/index.ts`, `CatalogRepository` | REUSE |
| Purchase/payment trong catalog sync | Không gọi | Không | adapter catalog chỉ có GET; purchase bị fail-closed | GIỮ NGUYÊN |

`SUPPLIER_DATA_MAX_AGE_SECONDS=60` là freshness guard, không phải chu kỳ gọi API. Trước thay đổi, việc đổi nhãn/ENV không tạo scheduled job, không ghi `trigger_source=scheduled`, và Worker dùng `handlers: {}`.


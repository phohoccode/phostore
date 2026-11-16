# P01 — Audit hiện trạng multi-supplier

Ngày audit: 2026-11-16. Repository thực tế: `E:\Project\phohoccodeshop_bot`. Git ở trạng thái sạch trước khi sửa.

## Dependency map thực tế

```text
apps/api ── packages/catalog ── packages/sumistore (SumistoreClient + LiveCatalogSource)
        └─ packages/payments ── packages/sumistore (stock preflight)
apps/worker ── packages/fulfillment ── packages/sumistore (LivePartnerPurchaseProvider)
apps/bot / apps/admin ── API contracts/read models ── PostgreSQL/Supabase
```

- `packages/sumistore/src/index.ts` chứa transport Partner API v1, bounded I/O, retry/circuit-breaker, `X-Partner-API-Key` server-only và read-only consent.
- `packages/sumistore/src/schema.ts` chuẩn hoá catalog/category/balance qua Zod; `LiveCatalogSource` được tạo trực tiếp trong `packages/catalog/src/runtime.ts`.
- `packages/sumistore/src/purchase.ts` chứa `PartnerPurchaseProvider`, `LivePartnerPurchaseProvider`, parser entitlement account/key/file/ZIP và phân loại `CONFIRMED`/`DEFINITIVE_FAILURE`/`AMBIGUOUS`. `apps/worker/src/fulfillment-runtime.ts` khởi tạo provider này cho `FulfillmentEngine`.
- `packages/fulfillment/src/index.ts` giữ lease, `purchase_attempts`, `purchase_events`, reconciliation, encrypted fulfillment và delivery channel. Worker không retry mù khi outcome không rõ.
- `packages/catalog/src/sync.ts` ghi catalog vào `supplier_products`/`store_products`, giữ sale price override và kiểm tra pagination/cache/stock.
- `packages/payments/src/index.ts` dùng `createSupplierAdapter` cho stock preflight; checkout snapshot giữ giá vốn/giá bán.

## Bảng và bất biến đã xác nhận

Các migration `0001_foundation.sql`, `0003_cross_state_constraints.sql`, `0004_catalog.sql` và các migration P05/P08 tạo `supplier_products`, `store_products`, `orders`, `supplier_purchases`, `purchase_attempts`, `worker_jobs`, `fulfillments`, `delivery_attempts`, `purchase_events`, `reconciliation_cases`. `supplier_products` hiện có `supplier='SUMISTORE'` và unique `(supplier, supplier_product_id)`; record cũ vì vậy suy ra SumiStore. Order snapshot và các trigger P05/P08 bảo vệ giá, product, owner và state transition.

## Rủi ro / giả định chưa kiểm chứng

- Namespace nguồn vẫn nằm ở cột legacy `supplier` với CHECK chỉ cho `SUMISTORE`; chưa có registry canonical dùng chung giữa API, worker và bot.
- `partner_ref` SumiStore chưa được chứng minh là idempotency server-enforced. Timeout/socket-after-commit được giữ `AMBIGUOUS`/reconciliation; không POST lại tự động.
- Schema response đầy đủ của Partner API v1 và hành vi lịch sử order chưa được xác minh ngoài parser hiện có và test mock network.
- CanBoSo Buyer API v2 chưa được gọi trong P01; idempotency, pending order và fulfillment thủ công cần kiểm chứng live ở P02.

## Phạm vi thay đổi tối thiểu

1. Thêm typed supplier core + registry vào package supplier hiện hữu, bọc `SumistoreClient` thay vì copy HTTP client.
2. Đăng ký SumiStore tại catalog/worker runtime bằng registry; không thay đổi API V1, UI, payment ownership hay fulfillment parser.
3. Thêm migration additive cho supplier registry/offer namespace và binding supplier của purchase; backfill mặc định `sumistore`, không drop/rename cột.
4. Ghi contract P02 cho CanBoSo, chưa thêm env/key/live adapter.

## Regression gates

Giữ các test parser, catalog sync, fulfillment lease/idempotency, payment webhook và encrypted delivery hiện hữu. Test mới chỉ kiểm tra registry, supplier namespace, disabled/unknown adapter và CanBoSo contract; không mở socket vendor.

## Sau triển khai P01

- `packages/sumistore/src/core/*` cung cấp `SupplierAdapter`, capabilities, typed `SupplierError` và `SupplierRegistry`.
- `packages/sumistore/src/sumistore.adapter.ts` bọc `LiveCatalogSource` và `LivePartnerPurchaseProvider`; parser/HTTP behavior cũ được tái sử dụng.
- `packages/catalog/src/runtime.ts` và `apps/worker/src/fulfillment-runtime.ts` đăng ký SumiStore explicit. Không có fallback sang nguồn khác.
- `supabase/migrations/0048_supplier_abstraction.sql` thêm `suppliers`, `supplier_offers`, supplier binding/operation key cho purchase; backfill idempotent từ SumiStore.
- `packages/sumistore/src/core/supplier.registry.test.ts` khóa hành vi unknown/disabled/duplicate.

Các giới hạn còn lại: purchase orchestration vẫn là entry point duy nhất; `lookupPurchase` SumiStore giữ trạng thái chưa xác minh; migration chưa chạy remote.

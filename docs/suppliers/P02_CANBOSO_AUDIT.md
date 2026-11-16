# P02 — Audit trước triển khai

Workspace thực tế: `E:\Project\phohoccodeshop_bot`; branch `main`, HEAD P01 `69b8f28`, working tree sạch khi bắt đầu. User yêu cầu commit khi hoàn tất; chỉ dẫn này thay thế giới hạn không commit trong tài liệu đính kèm. Không push/deploy/migration remote.

## P01 đã xác minh

- `packages/sumistore/src/core/supplier.registry.ts`: registry version 1, unknown/disabled fail closed, purchase chỉ qua optional `purchaseProvider`.
- `supplier.contracts.ts`/`supplier.types.ts`: catalog và balance legacy cố định VND; chưa có canonical decimal/multi-currency read model. Cần mở rộng core hiện hữu, không tạo registry thứ hai.
- `packages/catalog/src/runtime.ts`: đăng ký SumiStore; `sync.ts` ghi `supplier_products`/`store_products`, tự tạo store row ẩn và giữ Admin overrides. Không dùng sync legacy cho CanBoSo vì sẽ trộn namespace/category/balance VND.
- Migration `0048_supplier_abstraction.sql`: namespace `(supplier_id, external_product_id)` trong `supplier_offers`, mặc định disabled offer; order/purchase binding bất biến. Bảng legacy vẫn chỉ dành SumiStore.
- `apps/worker/src/fulfillment-runtime.ts` chỉ đăng ký SumiStore. `FulfillmentEngine.providerFor()` đòi `purchaseProvider`; không có đường purchase CanBoSo. P02 giữ nguyên worker.
- API Admin hiện có trong `apps/api/src/server.ts`: auth/session/origin controls bao quanh catalog/supplier wallet. Supplier history phải có route riêng, không trộn customer `/orders`.
- SumiStore transport có throttle/retry/circuit/bounded body; auth header, schema và endpoint khác CanBoSo nên giữ nguyên transport này. CanBoSo dùng dependency `zod`, native fetch/AbortSignal/crypto đã có; không thêm HTTP library.

## Swagger trực tiếp

Public GET `https://canboso.com/api/swagger/` và `swagger-ui-init.js` thành công ngày 2026-11-16. Spec nhúng `swaggerDoc`, OpenAPI 3.0.3 / Buyer API 2.2.0, 4 paths; không tìm thấy JSON ở các URL gốc phổ biến. Snapshot sẽ trích JSON bằng parser, không thực thi JS remote. Products/balance dùng query `key`; orders hỗ trợ `x-buyer-key`, exact `orderCode`, tối đa 10 recent, không pagination. Purchase body `key` + header `Idempotency-Key`, chỉ contract tests. Chưa có authenticated GET, chưa có live POST và sẽ không gửi POST.

## Thay đổi thực tế

1. Core read model offer/wallet/history riêng supplier, giữ legacy catalog VND nguyên shape.
2. `packages/sumistore/src/canboso/*`: GET-only client, exact-decimal schemas/mappers, quota/coalescing, registry adapter không có purchase provider; pure purchase contract không transport live.
3. Migration `0049_canboso_read_only.sql` additive cho offer metadata, read state/quota và immutable P03 idempotency identity; không tạo customer/store order hoặc entitlement.
4. `CanbosoReadService` atomic projection chỉ vào `supplier_offers` disabled; lỗi giữ rows cũ và đánh dấu stale/error; Admin-only routes, không scheduler tự chạy.
5. Optional server config, OpenAPI snapshot/evidence, redacted mapping, P03 handoff và automated HTTP/local PostgreSQL regression tests.

## Rủi ro và rollback

Auth query có thể lọt URL nếu log raw: client không log URL/body/error cause; chỉ log endpoint enum/correlation/status. Decimal USD không đi qua arithmetic floating point. CanBoSo không publish, không có store mapping/offer enable hay live purchase. Disable read-only flag để ngừng GET; rollback application giữ schema additive. Multi-process quota phải dùng shared DB gate tại runtime; test transport chỉ dùng isolated fake network. Live GET NOT_VERIFIED nếu không có rotated key và explicit operator consent. Key cũ đã chia sẻ cần operator rotate; không đọc hoặc sử dụng key đó.

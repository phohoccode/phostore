# Catalog publish audit

Ngày kiểm tra: 2026-11-06 (UTC)

## Kết luận

Lỗi bật bán không phải do giá `38.000` hay do PayOS. Bản ghi local của `GPT GMAIL RANDOM OFFER CSLIVE - KBH` đã có lúc `version=1`, `sellable=false`, giá vốn `30.000`, tồn kho dương, supplier active nhưng dữ liệu supplier quá TTL `SUPPLIER_DATA_MAX_AGE_SECONDS=60`. `effectiveSellable=false` vì `SUPPLIER_DATA_STALE`, nên `false -> true` bị trả HTTP 422 đúng quy tắc an toàn.

Sau khi chạy refresh supplier thật bằng luồng GET được cấp consent, refresh `PRODUCT` thành công. Gửi lại payload gốc qua Admin BFF với tài khoản OWNER trả HTTP 200; PostgreSQL ghi giá `38.000`, `sellable=true`, version tăng và DTO trả `effectiveSellable=true`. Projection CustomerRepository (đường mà Telegram dùng) có sản phẩm trong listing và `canPreview=true`.

Request ID lịch sử `ca9f9544-dca9-4f8f-98f5-33d4ac035943` không xuất hiện trong log local hiện còn lưu, nên không gán ngược chính xác request cũ cho một điều kiện cụ thể. Dữ liệu và reproduction hiện tại chứng minh điều kiện stale là nguyên nhân xảy ra trong môi trường local.

## Thay đổi

- `packages/catalog/src/repository.ts`: tách lỗi publish thành `CatalogPublishValidationError`, chỉ chặn kích hoạt thực `false -> true`; chỉnh sửa `true -> true` vẫn ghi được title/description/price, nhưng `effectiveSellable` không bị ép thành `true`.
- `apps/api/src/catalog-routes.ts`: log cấu trúc an toàn khi từ chối (request ID, hash sản phẩm, reason codes và cờ dữ liệu), trả `reasonCodes` đã allowlist; không trả payload supplier/secret.
- `packages/admin-server/src/index.ts`, `apps/admin/src/lib/server/client.ts`: truyền cùng correlation ID từ BFF xuống API; không retry PATCH; giữ reason codes an toàn.
- `apps/admin/src/app/api/admin/[...path]/route.ts`: giữ một request ID xuyên BFF/API và chuyển reason codes an toàn.
- `apps/admin/src/lib/admin-data-provider.ts`, `apps/admin/src/lib/catalog-publish-message.ts`, `apps/admin/src/app/products/page.tsx`, `apps/admin/src/components/ProductPriceDrawer.tsx`: hiển thị hướng xử lý ngắn gọn khi publish bị chặn, không lặp request và không đảo trạng thái.
- Regression tests trong catalog, API, admin-server, admin BFF và customer projection.

Không thay đổi payment, fulfillment, auth, margin policy, supplier purchase hay production configuration.

## Bằng chứng kiểm thử

| Kiểm tra | Kết quả | Loại |
|---|---|---|
| Catalog unit/integration: 13 tests | PASS | DB schema cô lập |
| Customer projection: 9 tests | PASS | DB schema cô lập |
| API: 32 tests | PASS | DB schema cô lập |
| Admin-server: 11 tests | PASS | HTTP fixture |
| Admin BFF: 34 tests | PASS | HTTP fixture, không gọi supplier |
| Typecheck catalog/API/admin-server/admin | PASS | local |
| Admin production build | PASS | local |
| Supplier `PRODUCT` refresh cho product thật | PASS | local PostgreSQL + supplier GET thật |
| Admin login + PATCH payload gốc | PASS | local API/BFF/DB thật |
| Bot projection sau refresh | PASS | CustomerRepository + DB thật |
| Thanh toán mới, order mới, supplier purchase | SKIP | bị cấm trong QA; không gọi |

Kiểm tra fail-closed có kiểm soát cũng đã chạy: ép bản ghi supplier stale làm `false -> true` trả `422 PUBLISH_VALIDATION_FAILED` với `reasonCodes:["SUPPLIER_DATA_STALE"]`; DB version/audit không đổi; bot listing rỗng và `canPreview=false`. Sau refresh lại, sản phẩm xuất hiện và `canPreview=true`.

## Trạng thái hiện tại

Lần refresh cuối cho sản phẩm thật thành công. Bản ghi đang `sellable=true`, giá bán `38.000`, giá vốn `30.000`, tồn kho dương, supplier active, dữ liệu fresh và `effectiveSellable=true`; bot projection đang cho phép preview. Không có supplier purchase do audit tạo ra. Một payment LIVE `PAYMENT_EXPIRED` đã tồn tại trong DB trước lần kiểm tra cuối; audit không tạo checkout/payment/order mới.


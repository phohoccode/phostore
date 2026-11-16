# P02 — CanBoSo Buyer API v2 contract (thiết kế, chưa live)

P01 chỉ giữ các điểm cần xác minh lại tại `https://canboso.com/api/swagger/` (Swagger 2.2.0). Không có API key, không có request xác thực và không bật adapter trong runtime.

## Contract dự kiến

- `supplier_id`: `canboso`; external product ID chỉ hợp lệ trong namespace `(supplier_id, external_product_id)`.
- Read operations: `GET /api/v2/telegram-buyer/products`, `/orders`, `/balance` với pagination/response schema phải xác minh lại.
- Purchase: `POST /api/v2/telegram-buyer/purchase`, buyer key server-only và bắt buộc `Idempotency-Key`. Cùng key chỉ được dùng lại với payload byte-for-byte tương đương; cần lưu request fingerprint và correlation ID.
- Product types có thể yêu cầu `customer_email`, `slot_months`, `customer_accounts`; không ép vào `quantity` בלבד. Cần provider-specific request builder.
- HTTP 200/201 không mặc nhiên là đã giao. Domain phải tách payment-to-supplier (`completed`/`paid`/`processing`/`unknown`) và delivery-to-customer.
- 409 in-progress/conflict, 429 `Retry-After`, 503 protection unavailable cần map thành typed error/backoff; không retry storm. Nếu lookup order không được hỗ trợ thì trả `NOT_SUPPORTED`.

## Việc P02 phải kiểm chứng

1. Header/key placement, request/response schema, currency và product type matrix.
2. Idempotency retention window, conflict semantics và order lookup theo buyer key.
3. Pending/manual fulfillment payload, pagination, rate limit và retry-after thực tế.
4. Parser account/key/text/url/file/ZIP riêng, encryption và evidence đối soát.

## Cách tích hợp

Tạo `CanbosoAdapter` implement core `SupplierAdapter`, đăng ký explicit trong registry khi `CANBOSO_ENABLED=true` và có secret hợp lệ. Purchase chỉ đi qua orchestration/worker hiện hữu; controller không gọi adapter trực tiếp. Không thay đổi public API V1 hay tự động failover nguồn.

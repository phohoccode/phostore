# P09: kiểm tra source

Ngày 2026-11-07, Asia/Ho_Chi_Minh. Không tìm thấy AGENTS.md trong workspace hoặc E:/.
Đã đọc yêu cầu đính kèm, docs/P08 (00–07), P08_* và luồng source liên quan trước chỉnh sửa. Bảng thiết kế đã trình bày trong phiên trước triển khai.

| AS-IS → TO-BE | Vị trí baseline | Quyết định |
|---|---|---|
| Webhook signed → PAID/PURCHASE giữ nguyên | packages/payments/src/index.ts:503, :666 | Không thay checkout, amount/signature, maintenance hoặc supplier POST |
| Text/JSON/TXT riêng lẻ → info + ZIP cho đơn mới | packages/fulfillment/src/delivery.ts:94 | Giữ planner P08 cho đơn cũ |
| Outbox đánh số → thêm part_kind | supabase/migrations/0018_production_fulfillment.sql:13 | PRODUCT_INFO_MESSAGE, CREDENTIAL_ZIP_DOCUMENT, LEGACY |
| Mô tả catalog → snapshot có duyệt | packages/customer/src/index.ts:76; packages/catalog/src/repository.ts:15 | Chỉ description có STORE_PRODUCT_UPDATED audit; thêm usageInstructions/warrantyPolicy |
| Đơn cũ không có phiên bản → P08; đơn mới ZIP_V1 | supabase/migrations/0006_payment_foundation.sql:17 | Migration 0020, không replay/cập nhật trạng thái |
| Multipart file → thêm application/zip bytes | packages/fulfillment/src/delivery.ts:166 | Giữ transport HTTP có bounded response và ACK private chat |

Call graph: PaymentEngine.webhook/drain → worker_jobs PURCHASE → apps/worker/src/index.ts/createFulfillmentRuntime → claimPurchase/processPurchase → LivePartnerPurchaseProvider → SumistoreClient.purchaseOnce → AES-GCM fulfillments + parts + DELIVERY → processDelivery → TelegramPrivateTransport → ACK từng part → DELIVERED.

Nguồn thật: orders.public_code, product_title_snapshot, quantity, total_snapshot_vnd, created_at, owner_telegram_snapshot. created_at là thời gian tạo đơn bất biến; tin nhắn ghi rõ “Tạo đơn”, không giả thành thời gian trả tiền. payments.received_at tồn tại nhưng không cần đưa vào contract mới.

Supplier: HTTP 200/201 ORDER_COMPLETED với order.accounts/account_items hoặc data.items. raw/key text, JSON object/array ở dạng string, email/password/optional two_factor đều đi qua normalizer P08. Structured account được chuẩn hóa pipe-separated theo contract P08; không phát minh schema JSON mới hay tải URL/file supplier. Yêu cầu đúng partner_ref, SKU, tiền, qty, index và đủ N item không trùng. Payload tối đa 64 KiB/item, 100 item; shared supplier response tối đa 256 KiB.

AES-256-GCM và AAD `${orderId}:${ownerId}` được giữ nguyên; fingerprint HMAC-SHA256 theo khóa hiện tại. read.ts/contracts/fulfillment.ts và API owner-only retry vẫn chỉ trả DTO redacted. Bot/presenters chỉ hiển thị đơn và thông báo thanh toán; worker sở hữu gửi credential.

SDK cài đặt: grammY 1.46.0, @grammyjs/types 5.0.0. methods.d.ts:91 giới hạn text 4096; :372–388 sendDocument 50 MB/caption 1024, có protect_content. Worker P08 dùng fetch multipart, không dùng grammY InputFile; tiếp tục upload bytes Blob/FormData tương đương, không thêm sender. Giới hạn ứng dụng: text 3500 UTF-16 units, caption 1000, ZIP 8 MiB, tên filename cố định ngắn.

Rủi ro: Telegram không có idempotency key. SEND_UNKNOWN không tự resend. Cần dừng worker khi migrate; không chạy worker P08 cũ trên đơn ZIP_V1. Mô tả/hướng dẫn là dữ liệu shop quản lý, không phải nội dung supplier tự động. ZIP thường không có mật khẩu; protect_content không chống sao chụp tuyệt đối.

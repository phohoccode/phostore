# Implementation diff và payment contract

## Thay đổi

| File | Before | After |
|---|---|---|
| `packages/payments/src/index.ts` | live + TELEGRAM_QR trả DisabledQrPayosPort | Live factory dùng cùng LiveQrPayosAdapter cho WEBSITE và TELEGRAM_QR; channel vẫn có policy metadata |
| `packages/payments/src/index.ts` | TEST có thể rơi vào WEBSITE | TEST × WEBSITE fail-closed `PAYMENT_TEST_CHANNEL_UNSUPPORTED`; TEST × TELEGRAM_QR vẫn synthetic |
| `packages/payments/src/index.ts` | Kiểm tra response chưa đối chiếu description/HTTPS đầy đủ | Đối chiếu description, cấm marker synthetic LIVE, giới hạn byte QR, HTTPS checkout URL |
| `packages/payos/src/p04.ts` | Port không yêu cầu description; checkout URL chỉ URL syntax | Port/adapter yêu cầu description khớp request và URL HTTPS; SDK signature vẫn bắt buộc |
| `apps/bot/src/payments.ts`, `apps/bot/src/bot.ts` | Photo lỗi chỉ hướng kiểm tra | Thêm `payqr:<token>`/Gửi lại QR, dùng intent cũ |
| `apps/bot/src/presenters.ts` | Copy nói chưa kích hoạt/Stars | Copy trung tính theo trạng thái; không gọi payOS là tuân thủ Telegram |
| `apps/bot/src/p03.test.ts` | TEST QR pipeline | LIVE fixture quantity 1/2/3/5/10, concurrency, retry, owner, signed webhook, notification |
| `packages/payments/src/runtime.test.ts` | Thiếu factory matrix | disabled/test/live × WEBSITE/TELEGRAM_QR, config fail-closed, no fallback |
| `packages/payments/src/index.test.ts`, `packages/payos/src/p04.test.ts` | Thiếu maintenance/response checks | DB-over-ENV gate và amount/order/description/QR/URL/signature checks |
| `apps/api/src/quantity-checkout.test.ts` | Website fixture | Signed Telegram webhook qua cùng API route và PAID outbox |
| `.env.example` | Nêu Telegram live bị guard chặn | Nêu wiring live tồn tại nhưng policy/risk vẫn hiển thị |
| `apps/api/src/server.ts`, `apps/api/src/server.test.ts`, `deploy/nginx.production.conf` | Return/cancel URL configured nhưng trả 404 | Thêm GET `/payment/success`, `/payment/cancel` và proxy API; chỉ thông tin, không đổi trạng thái |
| `packages/database/src/queue.test.ts` | Queue tests cùng schema runtime nên có thể bị worker đang chạy recover trước | Dùng isolatedTestDatabase/schema riêng; runtime queue không đổi |

## Contract bất biến

1. Một `DATABASE_URL`; không dùng Supabase Auth URL làm PostgreSQL connection.
2. Draft giữ owner/chat/revision/TTL/CAS. Engine duy nhất là `PaymentEngine.checkout(..., expectedDraft?)`.
3. Server lock catalog, tính `BigInt`, snapshot unit price, quantity, total, currency, order/payment/intent IDs, expiry và payOS order code.
4. Advisory lock + idempotency ngăn duplicate POST; quantity khác không dùng QR cũ.
5. LIVE chỉ dùng `qrCode` từ response SDK đã verify; không sinh bank QR, không gửi `TEST_ONLY` LIVE.
6. Webhook giữ signature, inbox dedupe, amount/link/order/currency/reference/expiry checks; chỉ signed webhook chuyển PAID.
7. Retry ảnh đọc token cũ; không có nút tự đánh dấu PAID.
8. PURCHASE job enqueue sau PAID nhưng production worker chưa có purchase/delivery handler.

Không sửa `apps/admin/**`, không tạo payment engine/database/checkout endpoint thứ hai, không thêm ENV mới, không sửa migration history, không supplier POST QA.

Local operations: khởi động Cloudflare Quick Tunnel PID 19004 (ẩn window), đăng ký đúng URL `/webhooks/payos` bằng `sdk.webhooks.confirm()` thành công; sửa riêng ba URL `PAYOS_WEBHOOK_URL`, `PAYMENT_RETURN_URL`, `PAYMENT_CANCEL_URL` trong `.env` ignored để dùng hostname mới. Không đổi credentials/mode/maintenance. Tunnel hiện còn chạy, log/PID trong `.qa-artifacts/telegram-payos-qr-final-integration/`; đây không phải deployment production. Nginx source được `nginx -t` trong container cô lập; public local tunnel đi thẳng API 3001.

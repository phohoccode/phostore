# Live readiness

## Runtime và kênh

| Thành phần | Trạng thái source/runtime hiện tại |
|---|---|
| Website payOS | `createPaymentRuntime(... channel='WEBSITE')` có thể chọn `LiveQrPayosAdapter` khi credentials, HTTPS return/cancel URL hợp lệ và `PAYMENT_RUNTIME_MODE=live`; `publicWebsiteCheckoutEnabled=true` chỉ khi engine enabled/mode LIVE/channel WEBSITE |
| Telegram payOS QR | `createPaymentRuntime(... channel='TELEGRAM_QR')` trả engine disabled + `PLATFORM_COMPLIANCE_BLOCKED`; Bot không phát live QR và confirmation không có nút thanh toán |
| Telegram TEST QR | Chỉ synthetic provider, allowlist `BOT_TEST_MODE` + `BOT_TEST_USER_IDS`; caption/QR ghi rõ TEST_ONLY, không phải chuyển khoản |
| Telegram Stars | Chưa có adapter XTR/invoice/pre-checkout/successful payment/refund; không được suy diễn từ payOS VND |
| Webhook | API `POST /webhooks/payos`; Nginx exact location chuyển thẳng API, body/path giữ nguyên; adapter verify chữ ký trước ingest |
| Worker | Catalog scheduler/queue only trong production entry; purchase/delivery handler live chưa được wiring |

## Cấu hình đã kiểm tra (giá trị được redacted)

Local `.env` có các key payOS, `PAYOS_WEBHOOK_URL`, `PAYMENT_RETURN_URL`, `PAYMENT_CANCEL_URL`, `DATABASE_URL`, Telegram token và `BOT_POLLING_ENABLED`; giá trị bí mật không ghi vào report. Tại thời điểm audit:

- `PAYMENT_RUNTIME_MODE=live`, `PURCHASE_RUNTIME_MODE=live`, `BOT_POLLING_ENABLED=true`, `TELEGRAM_UPDATE_MODE=polling`.
- `SALES_MAINTENANCE=true`, nên live create hiện bị chặn ở business maintenance trước provider POST.
- `PAYOS_WEBHOOK_URL` có dạng `https://<configured-public-host>/webhooks/payos`; `deploy/nginx.production.conf` có exact route này.
- Compose truyền payment mode, credentials, webhook và return/cancel URL vào API; không tự đăng ký webhook khi startup.

Read-only runtime-factory check (`node --import tsx .qa-artifacts/telegram-quantity-payos/readiness.mjs`) ghi nhận: `PAYMENT_RUNTIME_MODE=live`, `PURCHASE_RUNTIME_MODE=live`, `SALES_MAINTENANCE=true` ở cả ENV và DB, `bot_quantity_drafts=true`, website engine `enabled=true/reason=null`, Telegram engine `enabled=false/reason=PLATFORM_COMPLIANCE_BLOCKED`. Check này chỉ mở DB local và khởi tạo adapter; không gọi payOS/provider.

Không dùng các giá trị này để chạy giao dịch. Host/tunnel có thể thay đổi và phải được owner xác nhận lại.

## Các điều kiện trước website live

1. Owner xác nhận merchant payOS, credentials và quyền bán sản phẩm; không dùng test/synthetic QR.
2. Deploy HTTPS public route `/webhooks/payos` đến API, kiểm tra proxy không sửa body; xác nhận return/cancel endpoint thực sự tồn tại và hiển thị kết quả an toàn.
3. Xác nhận `PAYOS_WEBHOOK_URL` đúng URL đang đăng ký trên merchant payOS; source không tự cập nhật merchant dashboard.
4. Tắt `SALES_MAINTENANCE` chỉ sau review vận hành, chạy smoke có kiểm soát và chuẩn bị rollback; không thử chuyển khoản trong QA này.
5. Wire một fulfillment worker production đã review riêng. Hiện payment PAID chỉ enqueue job; `apps/worker/src/index.ts` chưa xử lý purchase/delivery.

## Giới hạn Telegram

Tài liệu chính thức Telegram Stars xác định mọi digital goods/services trong Telegram apps phải thanh toán bằng Telegram Stars (`XTR`) và không cho thay thế bằng third-party provider. Vì vậy báo cáo này không gọi payOS QR VND trong Bot là compliant, không xóa guard policy, không tạo workaround, và không tự thêm Stars conversion. Hướng tách đúng là dùng website payOS cho luồng VND ngoài Telegram hoặc thực hiện một phase Stars riêng với contract đã review.

## Không có bằng chứng live

Chưa có bằng chứng cho live payment link/QR ngân hàng, webhook merchant thật, Telegram private-chat transcript hoặc supplier delivery. `LiveQrPayosAdapter` và website route đã có contract test controlled; điều đó không thay thế acceptance của provider/owner.


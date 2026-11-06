# Final summary

## Đã làm được

- Đọc và đối chiếu source thật của Bot, customer/shopping, payment engine, payOS adapter, API, migrations và Worker.
- Xác nhận quantity là server-side state có owner/chat/product/revision/TTL; callback không mang giá hoặc supplier ID.
- Xác nhận server revalidate current price/stock/version, snapshot `sale_price_snapshot_vnd`, `quantity`, `total_snapshot_vnd`, liên kết order/payment intent/provider order code/idempotency và chống overflow.
- Giữ nguyên một payment engine/payOS adapter và một webhook path. QR presentation lấy nguyên provider payload; không tự dựng bank QR và không đánh dấu PAID từ ảnh.
- Bổ sung `unitPriceVnd` vào `PaymentView` và caption thanh toán để Bot hiển thị đủ tên, đơn giá, quantity, tổng tiền, mã đơn, trạng thái và expiry.
- Thêm controlled website quantity integration test: amount 1/2/3/5/10, invalid input, stock/price change, spam/dedupe, signed webhook, wrong amount/replay/expiry.
- Không sửa UI Dashboard/Admin và không thêm ENV mới.

## Chưa hoàn tất và không được tuyên bố hoàn tất

- **Telegram live payOS QR: BLOCKED.** Runtime factory vẫn trả `PLATFORM_COMPLIANCE_BLOCKED` cho `LIVE + TELEGRAM_QR`; đây là external platform restriction. Nút thanh toán Bot vẫn ẩn khi engine disabled.
- **Telegram Stars/XTR: BLOCKED.** Chưa có price table/invoice/pre-checkout/successful-payment/refund/idempotency adapter.
- **Live payOS transaction: NOT_RUN.** Không tạo tiền thật, không gửi QR ngân hàng thật, không yêu cầu chuyển khoản.
- **Supplier purchase/delivery production: NOT_RUN/BLOCKED.** Worker entry hiện chỉ catalog sync; P05 fulfillment là synthetic TEST riêng.
- **Telegram private-chat E2E:** chưa chạy client/transcript thật, nên không ghi PASS.

## Bằng chứng chính

- Customer 9/9, Payments 15/15, Bot 32/32, API 36/36 dưới runtime safety override: PASS.
- Typecheck, focused build, targeted ESLint và full `pnpm lint` sau fix browser test: PASS.
- Website quantity adapter test 2/2: PASS bằng controlled signed HTTP fixture; QR fixture không phải bank QR.

## Việc owner/Admin cần quyết định

1. Nếu cần thanh toán VND/payOS, dùng website checkout và hoàn thiện HTTPS return/cancel, webhook registration, maintenance/ops review và live acceptance riêng.
2. Nếu cần thanh toán trực tiếp trong Telegram cho digital goods, phê duyệt một phase Stars/XTR riêng; không chuyển đổi VND→XTR tùy ý.
3. Phê duyệt và triển khai fulfillment worker production sau payment PAID, với supplier credentials, lease/reconciliation và delivery transport được review.
4. Chỉ sau các bước trên mới có thể gọi là production-ready; hiện chưa thể kết luận “hoàn tất thanh toán LIVE trong Telegram”.


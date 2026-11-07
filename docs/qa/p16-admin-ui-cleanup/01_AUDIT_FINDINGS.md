# P16 audit findings

## P0

- Dashboard lặp title/subtitle và mô tả “5 giao dịch gần đây nhất được ghi nhận trong hệ thống”; giảm thành `Hôm nay` và `5 đơn gần nhất` để ưu tiên số liệu.
- Ví dùng nhiều lớp diễn giải về API, quỹ, ngưỡng và worker; giữ số dư, freshness, threshold, lỗi và hành động, rút phần giải thích thành một câu.
- Payment/Fulfillment drawer hiển thị thuật ngữ HMAC SHA-256, CHECKSUM_KEY, idempotency và encrypted-at-rest như nội dung chính; giữ trạng thái xác minh và rủi ro mua/giao, đưa chi tiết kỹ thuật vào nhãn ngắn.

## P1

- Empty state ở đơn, sản phẩm, thanh toán, fulfillment và khách hàng chứa câu mô tả hệ thống dài; chuyển thành câu trạng thái + hành động lọc khi cần.
- Settings mô tả runtime bằng nhiều câu về credential/API/POST/long-polling; đây là thông tin vận hành cần giữ nhưng có thể quét nhanh hơn.
- Bot content lặp hướng dẫn Lưu/Đồng bộ và danh sách lệnh cũ; giữ khác biệt thao tác, bỏ chi tiết triển khai Telegram API.

## Evidence

Source audit bằng `rg` trên toàn `apps/admin/src`; browser QA dùng schema cô lập và Playwright. Screenshot/evidence: `.qa-artifacts/sequential-route-qa/p16-admin-ui-cleanup/`. API 403/404/422/503 và network failure được intercept, không ghi đè backend và không gọi live supplier/payment.

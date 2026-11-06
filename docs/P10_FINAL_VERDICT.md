# P10 trạng thái nghiệm thu

**IN_PROGRESS — chưa nghiệm thu toàn bộ.**

| Tiêu chí | Trạng thái hiện tại |
|---|---|
| Bot có “Mở đơn”? | Source có text_link tương ứng từng order, test Bot/presenter PASS; live chưa reload |
| Mở website first-party đúng order? | Browser isolated PASS; production HTTPS frontend, development mặc định localhost:3000 |
| Owner check? | Session/grants + customer/Telegram snapshot kiểm tra mọi detail/download; bearer-link sharing risk được ghi rõ |
| ZIP khi DELIVERED? | Handler và browser isolated PASS trên P09 encrypted payload, không repurchase |
| Browser QA? | PASS: fixture Telegram → Next thật → redeem → detail/reload → ZIP, mobile/desktop, replay 410, anonymous 401 |
| Live purchase/Telegram gửi thật? | NOT_RUN; không cần cho route-read QA và không được thực hiện |

Đã có docs/P10_SOURCE_AUDIT.md, contract chốt trước UI và docs/P10_SECURITY_AND_QA.md. Code phía Bot, access/session/migration/Next API đang qua các checks; chưa tuyên bố hoàn tất khi còn UI/browser integration.

Backend checks: typecheck/lint/workspace build PASS; full regression 286/286; final access checks 9/9. Build hiện tại chứng minh route handlers, chưa chứng minh hai customer pages. Giữ nguyên thay đổi đồng thời ở apps/admin/src/lib/server/session.ts theo xác nhận của chủ repo; không coi đó là thay đổi P10 của Codex.

## Kiểm tra bổ sung 07/11/2026

- Đã bỏ log CSRF cookie/token và debug request body theo xác nhận của chủ repo.
- Sửa root loading boundary gọi AdminShell khi customer route không có AdminAuthProvider. Browser không còn pageerror này.
- Link lỗi 410 hướng dẫn lấy `/donhang` mới nhất, không hiện nút thử lại link đã vô hiệu. Lỗi gateway không còn mặc định gán LINK_EXPIRED.
- Bot ghi rõ TTL 10 phút, dùng một lần và việc danh sách mới thay thế link cũ. Đọc DB chỉ lấy số lượng tổng hợp: 100 link/24h, 89 revoked, 1 consumed, 10 usable tại thời điểm kiểm tra; không kết luận trạng thái của token trong ảnh.
- Kiểm tra mới: access 11/11, Bot 37/37, UI/client 6/6, Admin typecheck và lint các file sửa PASS. Các số regression/build ở trên là lần chạy trước, chưa chạy lại toàn workspace trong lượt sửa này.
- Browser test dùng schema cô lập và dữ liệu giả, không gửi Telegram hoặc mua supplier thật. Screenshot `.qa-artifacts/p10/customer-mobile.png` và `customer-desktop.png`.
- Localhost vẫn chỉ dùng trên máy chạy frontend; Telegram từ chối URL thì fallback sao chép. Muốn “Mở đơn” clickable cần CUSTOMER_WEB_BASE_URL HTTPS frontend cổng 3000, không dùng tunnel API. Chưa kiểm chứng trên Telegram thật, chưa nghiệm thu triển khai public.

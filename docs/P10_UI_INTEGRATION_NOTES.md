# Ghi chú tích hợp dành cho Gemini

Backend contract giữ nguyên. Typecheck/lint/build và regression backend hiện PASS. Hai page chưa có tại thời điểm ghi chú; browser harness `tests/p10-browser.mjs` đã sẵn sàng, chỉ dùng DB isolated/dummy và intercepted Telegram.

Các điểm cần lưu ý khi hoàn thiện UI:

1. DELIVERED nhưng zipAvailable=false là trường hợp hợp lệ (P08 đã giao text/JSON riêng hoặc ZIP không khả dụng). DeliveryZipCard không nên nói “Sản phẩm đang được chuẩn bị” hoặc hứa ZIP sẽ xuất hiện cho trường hợp này. Hiển thị “Đơn đã giao; tệp ZIP không khả dụng trên web. Kiểm tra Telegram hoặc liên hệ hỗ trợ.”
2. CUSTOMER_STATUS_CONFIG.DELIVERED không nên mặc định hứa tải ZIP; dùng lời chung về đơn đã giao, quyền tải lấy từ zipAvailable. statusLabel chính thức đến từ backend.
3. Không cam kết hỗ trợ xử lý “ngay” nếu không có chính sách trong snapshot/supportText.
4. Landing đọc và xóa hash đúng một lần, cần guard useRef cho React StrictMode effect chạy lại; không tự redeem trong effect, chỉ click POST. Reload trước redeem sẽ mất token trong RAM và cần lấy link mới, đây là chủ ý tránh persist secret.
5. Không lưu token vào storage, không echo lỗi raw token/API response. Dynamic customer layout/RouteProviders và API handlers do Codex tích hợp; giữ nguyên AdminShell/SSR.
6. Browser harness sẽ tìm nút landing theo /Mở đơn/i và Download theo /Tải.*ZIP|Download/i, rồi kiểm tra detail URL, reload, ZIP bytes, no Admin auth requests, no token trong request URL/referrer/server log. Đây là intercepted Telegram fixture click trong Chromium, không phải live Telegram app.

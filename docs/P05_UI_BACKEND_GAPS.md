# P05 Frontend-Backend Contract & Gap Analysis

**Ngày lập:** 14/11/2026  
**Dự án:** PhoStore — Customer Purchases & Fulfillment (Phase P05)  
**Phụ trách:** Gemini (Frontend UI/UX)  
**Gửi tới:** Codex (Backend Fastify API V1)

---

## 1. Tình trạng Tích hợp Hiện tại

Frontend đã hoàn tất tích hợp và kiểm thử 100% với các endpoint được quy định trong `docs/P05_WEBSITE_FULFILLMENT_API_CONTRACT.md`:

| Endpoint Fastify API V1 | Phương thức | Mục đích sử dụng trên Frontend | Trạng thái tích hợp |
|---|:---:|---|:---:|
| `/customer/orders` | `GET` | Hiển thị danh sách sản phẩm đã mua tại `/account/purchases` và lịch sử đơn hàng tại `/account/orders`. Hỗ trợ lọc theo `channel` (`WEBSITE`, `TELEGRAM_QR`) và `status` (`DELIVERED`, `PROCESSING`, `ATTENTION`, v.v.). | ✅ Hoàn tất |
| `/customer/orders/:id` | `GET` | Xem chi tiết đơn hàng, metadata sản phẩm, hướng dẫn kích hoạt (`usageGuide`), bảo hành (`warranty`) tại `/account/orders/[id]`. | ✅ Hoàn tất |
| `/customer/orders/:id/delivery` | `GET` | Kiểm tra khả năng truy cập tệp bàn giao (`access`: `AVAILABLE`, `PROCESSING`, `REVIEW`, `UNAVAILABLE`) trước khi hiển thị nút tải xuống. | ✅ Hoàn tất |
| `/customer/orders/:id/download` | `POST` | Tải xuống tệp `application/zip` chứa mã bản quyền/tài khoản được niêm phong AES-256-GCM qua BFF proxy bodyless có kiểm tra CSRF. | ✅ Hoàn tất |

---

## 2. Đánh giá Khuyết thiếu & Đề xuất Nâng cấp (Non-blocking Gaps & Recommendations)

Hiện tại **không có blocker kỹ thuật nào** cản trở giao diện P05 hoạt động. Dưới đây là các đề xuất tối ưu hóa cho các giai đoạn tiếp theo:

### 1. Endpoint chuyên biệt cho Sản phẩm đã mua (`GET /customer/purchases`)
- **Hiện trạng:** Trang `/account/purchases` hiện đang tái sử dụng `GET /customer/orders?status=...&channel=...` để liệt kê các đơn hàng đã thanh toán/đã bàn giao.
- **Đề xuất:** Khi số lượng đơn hàng tăng cao, một endpoint chuyên biệt trả về danh sách các tệp artifact hợp lệ kèm trạng thái bàn giao trực tiếp sẽ giúp giảm bớt số lượng request kiểm tra delivery status riêng lẻ.

### 2. Tải xuống theo từng Item khi hỗ trợ Giỏ hàng đa sản phẩm (Multi-SKU Cart)
- **Hiện trạng:** Gói ZIP hiện tại gộp toàn bộ sản phẩm của 1 đơn hàng vào 1 tệp (`SumiStore_<publicCode>.zip`).
- **Đề xuất:** Trong tương lai khi hệ thống hỗ trợ đơn hàng gồm nhiều SKU khác nhau, backend có thể bổ sung tham số chọn lọc `item_id` trong download request nếu khách hàng muốn tải riêng từng tệp bản quyền.

### 3. Webhook / SSE Thông báo hoàn tất mua nguồn trong thời gian thực
- **Hiện trạng:** Khi đơn hàng ở trạng thái `PROCESSING`, khách hàng bấm nút "Làm mới tiến trình" trên giao diện để cập nhật lại dữ liệu từ server.
- **Đề xuất:** Có thể cân nhắc bổ sung Server-Sent Events (SSE) hoặc polling thông minh với backoff để tự động chuyển sang `AVAILABLE` mà khách hàng không cần bấm làm mới.

---

## 3. Kết luận

- **Blocker phía Frontend:** 0
- **Khả năng tương thích:** Tương thích hoàn toàn với Fastify API V1 và Supabase Auth SSR.

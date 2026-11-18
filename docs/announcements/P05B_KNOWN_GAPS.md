# PhoStore P05B: Known Gaps & Future Considerations

> **Giai đoạn**: Phase P05B (Admin Announcements + Customer Placements)  
> **Mục tiêu**: Liệt kê các ranh giới phạm vi kỹ thuật, điểm thiết kế chủ đích và các hướng phát triển nâng cao trong tương lai.

---

## 1. Ranh giới Phạm vi Kỹ thuật Đã xác lập (Out of Scope by Design)

1. **Không tạo hệ thống thông báo trạng thái đơn hàng cá nhân**:
   - P05A/P05B chỉ tập trung vào hệ thống Thông báo Chung (Broadcast Announcements) từ Admin đến toàn thể khách hàng truy cập website.
   - Các thông báo đơn hàng theo từng tài khoản (ví dụ: đơn hàng đã thanh toán, đơn hàng đã bàn giao tài khoản) vẫn được quản trị riêng biệt qua bảng đơn hàng và không dùng chung bảng hay endpoint của thông báo hệ thống.
2. **Không sử dụng WebSocket / SSE (Server-Sent Events)**:
   - Hệ thống dùng polling nhẹ nhàng (mỗi 90 giây khi tab ở trạng thái active) và revalidation khi tab chuyển focus/foreground.
   - Thiết kế này giảm thiểu tải server và chi phí duy trì kết nối liên tục, đồng thời đủ nhanh cho các thông báo hệ thống/khuyến mãi/bảo trì.
3. **Không tích hợp trình soạn thảo HTML Rich Text / WYSIWYG**:
   - Nhằm phòng chống tuyệt đối lỗ hổng bảo mật XSS (Cross-Site Scripting), nội dung thông báo (`body`) được quy định là Plain Text thuần túy.
   - Nút kêu gọi hành động CTA chỉ chấp nhận đường dẫn nội bộ an toàn (`/products`, `/about`, v.v.), loại trừ các thẻ HTML hoặc script injection.
4. **Trạng thái Đã xem / Đã đóng lưu ở Trình duyệt Client (Local)**:
   - Trạng thái đã xem hoặc đã đóng thông báo được lưu trữ an toàn trong `localStorage` của trình duyệt khách hàng theo cặp `(id, revision)`.
   - Hệ thống không tạo bảng lưu trữ `customer_notification_reads` trên database PostgreSQL nhằm giữ tốc độ truy xuất cực nhanh và cho phép khách vãng lai (Anonymous Guests) cũng có trải nghiệm cá nhân hóa mà không cần đăng nhập.

---

## 2. Các điểm Cân nhắc Nâng cấp Tương lai (Future Enhancements)

1. **Bộ lọc theo Danh mục Sản phẩm hoặc Phân khúc Khách hàng**:
   - Hiện tại: Thông báo được phát sóng đến tất cả khách hàng.
   - Tương lai: Bổ sung trường `targetAudience` (ví dụ: chỉ khách hàng mới, hoặc chỉ khách truy cập mục ChatGPT/AI).
2. **Thống kê Lượt xem & Click CTA (Analytics Integration)**:
   - Ghi nhận số lượt hiển thị (Impressions) và số lượt nhấp vào liên kết CTA (Click-throughs) để Admin đánh giá hiệu quả của các chương trình khuyến mại.
3. **Hỗ trợ Đa ngôn ngữ (i18n)**:
   - Bổ sung trường ngôn ngữ (`vi`, `en`) để phục vụ khách hàng quốc tế truy cập PhoStore.

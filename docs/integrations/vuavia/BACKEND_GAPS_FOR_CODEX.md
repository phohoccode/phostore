# PhoStore — Danh Sách Lưu Ý Kỹ Thuật Cho Backend / Codex (Backend Gaps & Collaboration)

**Ngày lập**: 19/11/2026 (Asia/Saigon)
**Tác giả**: Gemini (Frontend UI/UX Role)
**Đối tác**: Codex (Backend, Fastify API V1, DB & Worker Role)

---

## 1. Tình trạng Phối hợp Hiện tại

Frontend đã hoàn thành việc tích hợp toàn diện các hợp đồng API/BFF do Codex công bố trong `IMPLEMENTATION_REPORT.md` (bao gồm status, balance, products, sync, orders, fulfillment, reconciliation reference binding). Toàn bộ tests và build Next.js đã PASS.

Dưới đây là một số điểm cần lưu ý và phối hợp kỹ thuật trong các giai đoạn tiếp theo:

---

## 2. Các Điểm Lưu Ý Kỹ Thuật

### 2.1. Đơn vị Tiền tệ Số dư Ví (`GET /admin/suppliers/vuavia/balance`)
- **Đã xác nhận**: Chủ dự án đã kiểm tra API Vuavia và xác nhận số dư ví là VND. Adapter và GET snapshot trả `money.currency='VND'`, kể cả snapshot ví cũ; UI hiển thị ký hiệu `₫`. Không đổi amount hoặc freshness, không cần migration. Chi tiết ở `IMPLEMENTATION_REPORT.md`, mục 10.
- **Phê duyệt mua vẫn độc lập**: Xác nhận đơn vị hiển thị không thay đổi purchase control. Owner vẫn cần xác nhận integer VND và chấp thuận mua thật qua công tắc bán hàng; các điều kiện runtime, Worker, snapshots và offer giữ nguyên.

### 2.2. Kiểm soát Bật Bán Hàng (`POST /admin/catalog/suppliers/vuavia/sales`)
- **Đã triển khai**: `/admin/settings` có công tắc Vuavia cạnh hai nguồn cũ và hộp thoại phê duyệt lần đầu cho OWNER. OWNER được bật; ADMIN/OWNER được tắt. API kiểm tra runtime live, key, Worker và snapshots trước khi bật; thiếu phê duyệt trả `VUAVIA_APPROVAL_REQUIRED`.
- **Contract và kiểm thử**: Xem [IMPLEMENTATION_REPORT.md, mục 9](./IMPLEMENTATION_REPORT.md#9-bổ-sung-công-tắc-vuavia-theo-yêu-cầu-tiếp-theo). Bật/tắt không gọi POST mua hàng; chưa tự phê duyệt hoặc bật mua thật.

### 2.3. Chi tiết Đơn Hàng Nguồn Thực tế (`GET /admin/suppliers/vuavia/orders/:id`)
- **Hiện trạng**: Do tài khoản tích hợp Vuavia ban đầu chưa có lịch sử đơn hàng phát sinh, Codex đã kiểm thử GET detail thông qua test doubles (mock/stub trong test schema).
- **Phối hợp**: Khi hệ thống có các giao dịch mua thử nghiệm được phê duyệt trong môi trường sandbox của Vuavia, Frontend sẽ cùng Codex rà soát lại cấu trúc `deliveredCount` để đảm bảo trải nghiệm hiển thị tiến trình giao hàng cho Quản trị viên đạt độ mượt mà cao nhất.

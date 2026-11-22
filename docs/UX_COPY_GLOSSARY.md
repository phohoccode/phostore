# PHOSTORE — UX COPY GLOSSARY & TỪ ĐIỂN CHUẨN HÓA
> Dự án: PhoStore (PhoHocCode Shop)
> Ngày cập nhật: 2026-11-22
> Áp dụng: Toàn bộ hệ thống PhoStore (Customer Web, Admin Dashboard, Bot Telegram)

---

## 1. Giọng điệu & Nguyên tắc Xưng hô (Tone of Voice)

| Kênh / Ngữ cảnh | Cách xưng hô chuẩn | Giọng điệu (Tone of Voice) | Ví dụ chuẩn | Cấm sử dụng |
|---|---|---|---|---|
| **Customer Website** | **"bạn"** (ngôi thứ hai) | Thân thiện, tôn trọng, hướng dẫn rõ ràng, không hứa hẹn sai | *"Bạn vui lòng đăng nhập để tiếp tục"* | "quý khách", "khách", "người dùng", "user" |
| **Admin Dashboard** | **Trung tính, khách quan** | Ngắn gọn, chính xác, phục vụ vận hành và đối soát | *"Cần kiểm tra đối soát trước khi duyệt"* | Ngôn ngữ suồng sã, viết tắt vô nghĩa |
| **Telegram Bot** | **"bạn"** / *"PhoStore"* | Trực tiếp, hỗ trợ nhanh 24/7, định dạng tin nhắn dễ đọc | *"PhoStore đã nhận thanh toán cho đơn #..."* | "tôi", "em", "admin", "bác" |

---

## 2. Nguyên tắc CTA (Call to Action)
1. **Ngắn gọn (2–4 từ)**: Bắt đầu bằng động từ hành động cụ thể (`Thử lại`, `Sao chép`, `Làm mới`, `Xem đơn hàng`, `Tải xuống`, `Liên hệ hỗ trợ`).
2. **Không hứa hẹn mơ hồ**: Không dùng `Bấm vào đây`, `Xem thêm` mà không có ngữ cảnh.
3. **Đúng thực tế chức năng**: Chỉ hiển thị nút khi hành động tương ứng đã có API/luồng xử lý thật (không thêm CTA giả).
4. **Kênh hỗ trợ chính thức**: Khi cần liên hệ hỗ trợ người thật, dùng link Telegram chính thức: `https://t.me/phohoccode`.

---

## 3. Danh sách Thuật ngữ CẤM lộ ra Customer Website (Blacklist Jargon)

| Thuật ngữ kỹ thuật / backend | Tuyệt đối KHÔNG hiển thị cho khách | Copy chuẩn thay thế cho Customer |
|---|---|---|
| `RECONCILING` / `reconcile` / `đối soát` | "Đang đối soát", "Hồ sơ đối soát" | **"Đang kiểm tra đơn hàng"** / **"Đang kiểm tra thanh toán"** |
| `ATTENTION` | "ATTENTION", "Cần chú ý" | **"Cần hỗ trợ"** / **"Đơn hàng cần hỗ trợ"** |
| `SUPPLIER` / `nhà cung cấp` / `CanBoSo` | "Nhà cung cấp đang xử lý", "Lỗi supplier" | **"Đơn hàng đang được xử lý"** / **"Đang chuẩn bị sản phẩm"** |
| `LEDGER` / `double-entry` / `sổ cái` | "Sổ cái giao dịch", "Bút toán nợ/có" | **"Lịch sử biến động số dư"** / **"Lịch sử giao dịch"** |
| `WEBHOOK` | "Webhook pending", "Webhook đã xác thực" | **"Đang xác nhận thanh toán"** / **"Đã xác nhận thanh toán"** |
| `IDEMPOTENCY` | "Khóa Idempotency", "Idempotency key" | **"Phiên làm việc"** / **"Cơ chế chống gửi trùng"** |
| `WORKER` / `QUEUE` / `JOB` | "Worker đang giữ lease job", "Worker bận" | **"Hệ thống đang xử lý tác vụ"** |
| `DELIVERY_UNCERTAIN` | "Giao bất định", "Gửi bất định" | **"Đang kiểm tra việc giao hàng"** |
| `PURCHASE_FAILED` | "Mua nguồn thất bại", "Lỗi mua sỉ" | **"Đơn hàng chưa thể hoàn tất"** / **"Cần hỗ trợ đơn hàng"** |
| `TOPUP_CREDIT` | "TOPUP_CREDIT", "Ghi có ví" | **"Nạp tiền vào ví"** |
| `WALLET_DEBIT` / `WALLET_PAYMENT` | "WALLET_DEBIT", "Ghi nợ ví" | **"Thanh toán đơn hàng"** / **"Thanh toán bằng ví"** |
| `WALLET_REFUND` | "WALLET_REFUND", "Ghi có hoàn tiền" | **"Hoàn tiền vào ví"** |
| `QUOTE_EXPIRED` | "Báo giá không hợp lệ", "Quote expired" | **"Giá tạm tính đã hết hạn"** |
| `HTTP 429` / `RATE_LIMITED` | "HTTP 429", "Rate limit exceeded" | **"Bạn đang thao tác quá nhanh. Vui lòng thử lại sau ít phút."** |
| `HTTP 500` / `INTERNAL_SERVER_ERROR`| "500 Internal Error", "Lỗi máy chủ nội bộ" | **"Hệ thống đang bận. Vui lòng thử lại sau giây lát."** |

---

## 4. Bảng Phân biệt Chuẩn Nghiệp vụ Tài chính & Đơn hàng

### 4.1 Trạng thái Thanh toán (Payment States)
| Mã Trạng thái | Copy Hiển thị Khách hàng | Copy Hiển thị Admin | Ý nghĩa nghiệp vụ |
|---|---|---|---|
| `PENDING_PAYMENT` | **Chờ thanh toán** | **Chờ thanh toán** | Khách chưa thanh toán hoặc chưa quét QR. |
| `PAID` | **Đã thanh toán** | **Đã thanh toán** | Tiền đã vào tài khoản, chữ ký/sao kê hợp lệ. |
| `PAYMENT_RECONCILING` / `CREATE_UNKNOWN` | **Đang kiểm tra thanh toán** | **Cần đối soát thanh toán** | Giao dịch cần đối chiếu ngân hàng. Khách không cần chuyển thêm. |
| `EXPIRED` | **Hết hạn thanh toán** | **Hết hạn thanh toán** | Mã QR thanh toán đã quá thời hạn (15 phút). |
| `CANCELED` | **Đã hủy** | **Đã hủy** | Yêu cầu thanh toán đã bị hủy. |
| `FAILED` | **Thanh toán thất bại** | **Thất bại** | Giao dịch ngân hàng từ chối hoặc lỗi khởi tạo. |

### 4.2 Trạng thái Xử lý & Giao hàng (Fulfillment States)
| Mã Trạng thái | Copy Hiển thị Khách hàng | Copy Hiển thị Admin | Ý nghĩa nghiệp vụ |
|---|---|---|---|
| `QUEUED` | **Đang chuẩn bị sản phẩm** | **Chờ mua (Xếp hàng)** | Đã nhận tiền, đang đợi xử lý tự động. |
| `PURCHASING` | **Đang chuẩn bị sản phẩm** | **Đang mua từ nguồn** | Hệ thống đang tạo key/tài khoản bản quyền. |
| `PURCHASED` | **Đang chuẩn bị giao** | **Đã mua thành công** | Key đã sẵn sàng, chuẩn bị đóng gói. |
| `DELIVERING` | **Đang giao sản phẩm** | **Đang giao hàng** | Đang gửi file hoặc gửi tin nhắn Telegram. |
| `DELIVERED` | **Đã giao** | **Đã giao thành công** | Khách hàng đã có link tải file ZIP hoặc nhận tin nhắn. |
| `DELIVERY_UNCERTAIN` | **Đang kiểm tra việc giao hàng** | **Chưa xác nhận kết quả gửi** | Timeout hoặc chưa rõ bot đã gửi tin chưa. Tránh gửi đè key mới. |
| `ATTENTION` | **Đơn hàng cần hỗ trợ** | **Cần xử lý thủ công** | Đơn hàng phát sinh tình huống cần nhân viên kiểm tra. |

### 4.3 Trạng thái Ví Khách hàng (Customer Wallet States)
| Mã Trạng thái / Thao tác | Copy Hiển thị Khách hàng | Copy Hiển thị Admin | Ý nghĩa nghiệp vụ |
|---|---|---|---|
| `TOPUP_CREATED` / `PENDING` | **Chờ chuyển khoản nạp ví** | **Chờ thanh toán VietQR** | Đang hiển thị QR nạp tiền ví. |
| `PAID_CREDITED` | **Đã nạp thành công** | **Đã ghi có ví thành công** | Tiền đã vào số dư ví khả dụng của khách. |
| `RECONCILIATION_REQUIRED` | **Cần hỗ trợ nạp tiền** | **Cần đối soát giao dịch nạp** | Chuyển khoản sai nội dung/thừa/thiếu, cần kiểm tra. |
| `WALLET_PAYMENT` | **Thanh toán đơn hàng** | **Bút toán trừ tiền mua đơn** | Trừ số dư ví để thanh toán đơn hàng. |
| `WALLET_REFUND` | **Hoàn tiền vào ví** | **Bút toán hoàn tiền ví** | Tiền đơn hàng được hoàn lại vào ví. |
| `REFUND_PENDING` | **Đang xử lý hoàn tiền** | **Chờ duyệt hoàn tiền** | Đơn hàng đang được xem xét hoàn tiền, tiền chưa vào ví/ngân hàng. |

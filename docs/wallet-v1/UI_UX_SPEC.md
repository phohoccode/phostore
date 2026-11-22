# PhoStore V1 Customer Wallet — UI/UX Specification

## 1. Overview & Principles
- **Mục tiêu**: Cung cấp giao diện khách hàng và Admin để quản lý số dư tài khoản (Customer Wallet), nạp tiền qua payOS VietQR và thanh toán đơn hàng bằng số dư ví song song với luồng quét mã payOS VietQR truyền thống.
- **Phiên bản backend**: Fastify API V1 (`WALLET_ENABLED=false` mặc định, bật cờ cấu hình khi sẵn sàng). Không gọi hay sửa NestJS API V2.
- **Phong cách thiết kế**: Modern Flat UI / Open Layout của PhoStore:
  - Không bọc lồng card-in-card thừa thãi.
  - Sử dụng typography rõ ràng, spacing `space-y-*`, divider `border-slate-200/80`.
  - Phù hợp di động (Mobile-first, touch targets $\ge 44\text{px}$).
  - Đơn vị tiền tệ hiển thị: VND integer, định dạng `vi-VN` (ví dụ `250.000 ₫`). Không tính toán số học tiền tệ bằng floating-point trên client.
  - Mọi thao tác tải lại, đối soát, phân trang, hủy nạp, hoàn tiền đều có trạng thái loading, skeleton, disabled và thông báo lỗi thân thiện tiếng Việt.

## 2. Customer Pages & Components
1. **Ví & Số dư tài khoản (`/account/wallet`)**:
   - `WalletBalanceCard`: Hiển thị số dư khả dụng (`availableBalanceVnd`), nút nạp tiền nhanh (`+ Nạp tiền`), nút làm mới (`RefreshCw`).
   - `WalletTopupModal`: Hộp thoại nạp tiền qua payOS VietQR:
     - Presets: 50k, 100k, 200k, 500k, 1M, 2M.
     - Custom input: 10.000 ₫ đến 10.000.000 ₫.
     - Tạo mã QR VietQR canvas từ `qrPayload` do Fastify V1 trả về.
     - Hiển thị `payosOrderCode`, số tiền, nội dung chuyển khoản với nút sao chép tiện lợi.
     - Polling trạng thái nạp mỗi 3 giây, tự động cập nhật số dư khi nhận được `PAID_CREDITED`.
     - Cảnh báo rõ ràng khi giao dịch ở trạng thái `RECONCILIATION_REQUIRED`: "Giao dịch đang được đối soát. Vui lòng không thanh toán lại và liên hệ Telegram hỗ trợ."
   - `WalletTransactionsTable`: Bảng lịch sử biến động số dư (sổ cái minh bạch):
     - Thời gian, Loại giao dịch (Nạp tiền, Thanh toán đơn, Hoàn tiền), Số tiền (màu xanh lá khi Credit, màu ghi đậm khi Debit), Số dư sau giao dịch.
     - Phân trang cursor (`nextCursor`).
2. **Khung điều hướng khách hàng**:
   - `AccountShell`: Bổ sung tab "Ví PhoStore" (`/account/wallet`) với icon `Wallet`.
   - `CustomerHeader`: Bổ sung liên kết "Ví PhoStore" trong menu tài khoản desktop và drawer di động.
   - `AccountOverview`: Hiển thị widget số dư ví và liên kết nhanh đến nạp tiền.

## 3. Checkout Dual Payment Methods
- Tại `/checkout`:
  - Khách hàng chọn phương thức thanh toán qua Radio group:
    1. **Quét mã VietQR (payOS)**: Luồng mặc định, hoàn toàn tương thích ngược.
    2. **Số dư ví PhoStore (Customer Wallet)**:
       - Nếu chưa đăng nhập: Yêu cầu đăng nhập để sử dụng số dư ví.
       - Nếu đã đăng nhập: Hiển thị số dư hiện có.
       - Nếu số dư $\ge$ tổng tiền đơn hàng: Nút "Thanh toán bằng số dư PhoStore" sáng rõ, xác nhận trừ tiền ví tức thì.
       - Nếu số dư < tổng tiền đơn hàng: Hiển thị cảnh báo số tiền còn thiếu, vô hiệu hóa nút thanh toán ví, cung cấp nút "Nạp thêm tiền" mở trực tiếp modal nạp tiền.
  - Khi hoàn tất thanh toán ví: Đơn hàng lập tức đạt trạng thái `PAID`, chuyển tiếp đến trang chi tiết đơn hàng với huy hiệu "Thanh toán bằng số dư ví PhoStore" và nhận bản quyền sản phẩm mà không cần quét QR.

## 4. Admin Management (`/admin/customer-wallets`)
- Quản trị viên theo dõi:
  - Danh sách yêu cầu nạp tiền (`GET /admin/wallets`) với bộ lọc trạng thái.
  - Lịch sử sổ cái toàn hệ thống (`GET /admin/wallet-transactions`).
  - Danh sách đối soát ví (`GET /admin/wallet-reconciliation`).
  - Hoàn tiền đơn hàng ví (`POST /admin/wallet/orders/:id/refund`): Chỉ dành riêng cho vai trò `owner`, có lý do bắt buộc và hộp thoại xác nhận.

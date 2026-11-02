# Bàn giao Kỹ thuật Giao diện P04: Admin Dashboard PayOS Payments UI (UI-Only Handoff)

**Dự án:** SumiStore Telegram Auto Sales Bot  
**Người thực thi:** Gemini / Antigravity (UI/UX Engineering & Product Design)  
**Phạm vi ghi file:** `apps/admin/**` (Tuyệt đối không can thiệp backend, database, bot logic, webhook server, packages hoặc root config)  
**Giai đoạn:** P04 — Giao diện Quản trị Thanh toán payOS VietQR & Hộp thư Đối soát (UI Mock Shell)  
**Kết quả QA:**  
- Typecheck: **PASS (exit code 0)** (`tsc --noEmit`)  
- ESLint: **PASS (exit code 0, 0 errors, 0 warnings)** (`next lint`)  
- Next.js Production Build: **PASS (exit code 0, 11/11 static pages)** (`next build`)  

---

## 1. Ngữ cảnh Nghiệp vụ & Nguyên tắc Cốt lõi

1. **Phương thức Thanh toán Đã chọn:**
   - Chủ dự án đã chốt mô hình: Bot Telegram tạo và gửi trực tiếp ảnh mã QR payOS VietQR vào hội thoại chat, khách quét mã và thanh toán bằng **VND (₫)**.
   - Giao diện Admin phản ánh 100% dòng tiền VND thực tế của luồng này; không tự ý thay đổi sang Telegram Stars hay chuyển hướng sang trang web khác.

2. **Cảnh báo Tuân thủ Nền tảng (Platform Compliance Notice):**
   - Theo chính sách của Telegram, các bot/mini app kinh doanh nội dung số bắt buộc phải sử dụng Telegram Stars (XTR).
   - Do đó, giải pháp gửi mã QR payOS trực tiếp trong bot bị gắn cờ `PLATFORM_COMPLIANCE_BLOCKED` đối với việc go-live thương mại chính thức.
   - **Cam kết hiển thị trung thực trên UI:** Toàn bộ Dashboard Admin hiển thị rõ ràng nhãn **Thử nghiệm nội bộ (Test-Only / Sandbox)** và cảnh báo tuân thủ `PLATFORM_COMPLIANCE_BLOCKED`, tuyệt đối **không tô xanh "Production Ready"**.

3. **Tính chất Giai đoạn P04:**
   - Ưu tiên hoàn thiện trải nghiệm thị giác, bảng dữ liệu, bộ lọc, quy trình xác thực chữ ký số HMAC SHA-256 và slide-over chi tiết đơn thanh toán.
   - Không có giao dịch ngân hàng thật, không có dòng tiền thật và chưa thực hiện giao hàng thật (chu trình mua nhà cung cấp SumiStore và giao key thuộc về P05).
   - Kế thừa và mở rộng trên nền tảng P01/P02 đã ổn định; không làm gián đoạn các trang danh mục `/products` hay ví `/wallet`.

---

## 2. Chi tiết Triển khai Giao diện P04

### 2.1. Màn hình Quản lý Thanh toán (`/payments` — `apps/admin/src/app/payments/page.tsx`)
1. **Header & Chỉ báo Tuân thủ:**
   - Tiêu đề gọn gàng: *"Thanh toán payOS VietQR"*, mô tả ngắn về chu trình quét mã QR trong bot, chữ ký số Webhook và đối soát.
   - Banner cảnh báo `PLATFORM_COMPLIANCE_BLOCKED` nổi bật với icon `AlertOctagon`, giải thích chi tiết quy định Telegram Stars và nêu rõ môi trường thử nghiệm Sandbox.
2. **4 Thẻ Chỉ số Tài chính (KPI Cards — VND Only):**
   - **Chờ chuyển khoản**: Đếm số đơn đang trong thời hạn 15 phút quét mã VietQR kèm tổng số tiền VND đang chờ khách chuyển.
   - **Đã thanh toán (VND)**: Tổng tiền VND thu về từ các đơn đã xác thực webhook thành công và số lượng giao dịch `PAID`.
   - **Hết hạn / Đã hủy**: Số lượng đơn quá thời hạn 15 phút mà khách không chuyển khoản hoặc khách chủ động hủy trên bot.
   - **Cần đối soát**: Số lượng đơn bị treo do lệch tiền, sai chữ ký số HMAC SHA-256 hoặc mất kết nối timeout.
3. **Thanh Chuyển đổi Tab (All vs. Reconciliation):**
   - Tab **Tất cả giao dịch** (kèm tổng số lượng).
   - Tab **Hộp thư Đối soát (Reconciliation)** kèm badge số lượng nổi bật để quản trị viên truy cập ngay các trường hợp cần xử lý gấp.
4. **Bộ lọc, Tìm kiếm & Điều hướng:**
   - Tìm kiếm tức thì theo: Mã đơn công khai (`SMS-261102-...`), Username/ID Telegram khách (`@nam_tech`), Tên sản phẩm, Mã tham chiếu an toàn (`PAYOS-TX-...`).
   - Lọc theo 6 trạng thái: `ALL`, `PENDING_PAYMENT`, `PAID`, `PAYMENT_REVIEW`, `EXPIRED`, `CANCELED`, `FAILED`.
   - Lọc theo mốc thời gian: *Hôm nay (ICT)*, *7 ngày qua*, *30 ngày qua*, *Tất cả thời gian*.
5. **Chế độ Hiển thị Đa thiết bị (Responsive Design):**
   - **Desktop Table (1440px / 1024px)**: Cột Mã đơn & Tham chiếu, Khách Telegram (rút gọn), Sản phẩm, Số tiền (VND định dạng phân cách hàng nghìn `₫`), Thời gian tạo & Thời hạn (giờ ICT), Trạng thái (kèm lý do đối soát nếu có), Nút xem nhanh.
   - **Mobile Cards (768px / 375px)**: Bố cục dạng thẻ độc lập cho màn hình nhỏ, ưu tiên số tiền, khách hàng và trạng thái, loại bỏ thanh cuộn ngang gây ức chế.
6. **Bộ Giả lập Trạng thái UI (State Simulator):**
   - Nút chuyển đổi nhanh 4 chế độ: `Dữ liệu mẫu` | `Chế độ Tải (Skeleton)` | `Chế độ Trống (Empty)` | `Chế độ Lỗi (Error)`.
7. **Phân trang Client-side:**
   - Chia 8 dòng/trang, hỗ trợ nút Trước/Sau mượt mà.

---

### 2.2. Slide-over Chi tiết Thanh toán (`PaymentDetailDrawer.tsx`)
1. **Thông tin Định danh An toàn (Safe Identifiers):**
   - Mã đơn công khai, Mã tham chiếu an toàn (`safeTransactionRef`), Mã đơn payOS (`payosOrderCode`), ID liên kết thanh toán (`payosPaymentLinkId`).
   - Tên sản phẩm, Telegram khách hàng dạng rút gọn (không để lộ số điện thoại hay ID nhạy cảm).
   - Nút sao chép mã đơn và mã tham chiếu một chạm kèm thông báo phản hồi nhanh.
2. **Chỉ báo An toàn & Toàn vẹn Dữ liệu (Integrity & Security Badges):**
   - **Xác thực Chữ ký số Webhook (HMAC SHA-256)**: Phân biệt rõ giữa *Hợp lệ* (xác thực thành công với `CHECKSUM_KEY`) và *Chưa đạt / Sai lệch*.
   - **Khóa Idempotency**: Xác nhận giao dịch chỉ được xử lý đúng 1 lần duy nhất, chống ghi nhận trùng khi payOS gửi nhiều webhook.
3. **Cảnh báo Đối soát Khẩn cấp & Nguyên tắc Bất biến P00 (Invariant Notice):**
   - Khi đơn ở trạng thái `PAYMENT_REVIEW` hoặc `FAILED`, drawer hiển thị banner cảnh báo giải thích rõ nguyên nhân:
     - `UNRESOLVED_STATUS`: Timeout kết nối cổng thanh toán.
     - `AMOUNT_MISMATCH`: Khách chuyển thiếu/thừa tiền so với đơn.
     - `LATE_PAYMENT`: Khách chuyển tiền sau khi mã QR hết hạn.
     - `WEBHOOK_SIGNATURE_MISMATCH`: Chữ ký giả mạo hoặc sai `CHECKSUM_KEY`.
     - `DOUBLE_NOTIFICATION`: Nhận trùng webhook.
   - **Nguyên tắc vàng được trích dẫn:** *"Không thử mua lại mù quáng: Hệ thống tuyệt đối không tự ý gửi lại lệnh POST sang SumiStore khi chưa có xác nhận thanh toán rõ ràng, để tránh nguy cơ trừ tiền kép (double debit)."*
4. **Quy trình Thanh toán Chuẩn 5 Bước (Standard Timeline):**
   - Bước 1: Khách đặt hàng trên Bot Telegram.
   - Bước 2: Bot tạo mã QR payOS VietQR trong chat (Hạn 15 phút).
   - Bước 3: Webhook payOS gửi tín hiệu thanh toán.
   - Bước 4: Máy chủ xác thực chữ ký số SHA-256 & Khóa Idempotency.
   - Bước 5: Sẵn sàng chuyển giao P05 mua hàng nhà cung cấp SumiStore.
   - Toàn bộ mốc thời gian hiển thị chuẩn múi giờ Việt Nam ICT (`Asia/Ho_Chi_Minh`).
5. **Thao tác Mô phỏng & Chặn Nút Giả (Honest CTAs):**
   - Nút *"Mô phỏng: Xác nhận đối soát hợp lệ"* thay đổi trạng thái trong bộ nhớ demo cục bộ và hiển thị thông báo rõ ràng.
   - Nút *"Hủy & hoàn tiền"* bị vô hiệu hóa (disabled) có tooltip giải thích: *"Chờ Codex cung cấp endpoint hoàn tiền có chữ ký ở backend"*. Tuyệt đối không tạo nút giả vờ thành công.

---

### 2.3. Cập nhật trên Trang Đơn hàng (`/orders`) & Component Liên quan
1. **Bảng Đơn hàng (`OrdersTable.tsx`)**:
   - Thêm nhãn phương thức thanh toán `payOS VietQR` và tag `Test` ngay dưới mã đơn ở cả giao diện Desktop và Mobile.
2. **Chi tiết Đơn hàng (`OrderDetailDrawer.tsx`)**:
   - Thêm trường *Phương thức thanh toán*: `payOS VietQR (Trong Bot • Test-only)`.
   - Thêm trường *Mã tham chiếu thanh toán*: `PAYOS-TX-...`.
   - Thêm liên kết trực tiếp: *"Mở trang Thanh toán để đối soát Webhook & Chữ ký SHA-256"* (`/payments?search=<publicCode>`).
   - Cập nhật ghi chú chân drawer sang quy chuẩn P04.

---

### 2.4. Cập nhật trên Trang Tổng quan (`/` & `/dashboard`)
1. **Khối Widget Thanh toán & Giám sát payOS (Payment Connector Row):**
   - **Thẻ Cổng payOS VietQR**: Hiển thị trạng thái `Sandbox (Test-Only)` kèm nhãn *"Chưa Live"*.
   - **Thẻ Webhook payOS**: Hiển thị trạng thái `HMAC SHA-256 Sẵn sàng` kèm nhãn *"Đã kết nối"*.
   - **Thẻ Đối soát thanh toán**: Hiển thị số lượng đơn cần xử lý gấp (*3 đơn cần duyệt*) kèm nút chuyển nhanh tới tab đối soát.
2. **Banner Cảnh báo Tuân thủ Nền tảng:**
   - Cảnh báo rõ ràng về `PLATFORM_COMPLIANCE_BLOCKED` và quy định Telegram Stars đối với hàng hóa số.

---

### 2.5. Cập nhật trên Trang Cài đặt (`/settings`)
1. **Khối Giải thích Chính sách Tuân thủ:**
   - Nêu rõ sự khác biệt giữa quy định Telegram Stars và luồng thử nghiệm QR payOS.
2. **Khối Trạng thái Cổng Thanh toán & Tích hợp (Read-Only Flags):**
   - `Bot QR Checkout`: Bật (Test-Only).
   - `payOS Gateway SDK`: Đã kết nối SDK (Test / Sandbox).
   - `payOS Webhook Verification`: Sẵn sàng (HMAC SHA-256).
   - `Telegram Compliance`: `COMPLIANCE_BLOCKED`.
3. **Nguyên tắc An toàn Thông tin:**
   - Tuyệt đối không render `CHECKSUM_KEY`, `CLIENT_ID`, `API_KEY` hay raw webhook body trên giao diện quản trị.

---

### 2.6. Cập nhật Thanh Điều hướng (`AdminSidebar.tsx`)
- Thêm mục điều hướng **Thanh toán** (`/payments`) với icon `CreditCard`.
- Hiển thị badge số lượng đơn cần đối soát (`3`) màu cam để quản trị viên dễ dàng nhận diện từ bất kỳ trang nào.

---

## 3. Khớp nối Mô hình Dữ liệu với Codex (Data Contract Mapping)

Kiểm tra đối chiếu với hợp đồng backend `packages/contracts/src/payment.ts` do Codex xây dựng:

| Trường / Enum Codex (`packages/contracts`) | ViewModel UI Gemini (`apps/admin`) | Ý nghĩa & Quy tắc hiển thị |
| :--- | :--- | :--- |
| `PaymentStatus: 'PENDING'` | `PaymentState: 'PENDING_PAYMENT' \| 'PENDING'` | Khách đang quét mã QR VietQR trên bot |
| `PaymentStatus: 'CREATE_PENDING'` | `PaymentState: 'CREATE_PENDING'` | Đang gọi SDK payOS để khởi tạo payment link |
| `PaymentStatus: 'CREATE_UNKNOWN'` | `PaymentState: 'CREATE_UNKNOWN'` | Timeout/lỗi khi khởi tạo link thanh toán |
| `PaymentStatus: 'PAID'` | `PaymentState: 'PAID'` | Webhook đã xác thực thành công chữ ký số |
| `PaymentStatus: 'EXPIRED'` | `PaymentState: 'EXPIRED'` | Mã QR hết hạn sau 15 phút |
| `PaymentStatus: 'CANCELED'` | `PaymentState: 'CANCELED'` | Đơn bị hủy bởi khách hoặc hệ thống |
| `PaymentStatus: 'PAYMENT_REVIEW'` | `PaymentState: 'PAYMENT_REVIEW'` | Lệch tiền, sai chữ ký, cần đối soát thủ công |
| `PaymentStatus: 'FAILED'` | `PaymentState: 'FAILED'` | Cổng thanh toán từ chối hoặc chữ ký giả |
| `policy: 'PLATFORM_COMPLIANCE_BLOCKED'` | `complianceStatus: 'PLATFORM_COMPLIANCE_BLOCKED'` | Cảnh báo tuân thủ Telegram Stars |
| `mode: 'TEST'` | `isTestMode: true` | Khẳng định chế độ kiểm thử, không có tiền thật |
| `purchaseBlocked: true` | Khóa nút chuyển sang P05 | Không tự ý gọi mua hàng khi thanh toán chưa chuẩn |
| `PaymentMetrics.reviewCount` | `PaymentsSummary.reviewCount` | Số đơn cần đối soát trên KPI card |
| `PaymentMetrics.paidAmountVnd` | `PaymentsSummary.totalCollectedVnd` | Tổng tiền VND đã nhận qua cổng payOS |

---

## 4. Báo cáo Kết quả Kiểm thử & Đảm bảo Chất lượng (QA Verification)

1. **Kiểm tra Biên dịch & Kiểu dữ liệu (TypeScript):**
   ```bash
   pnpm --filter @sumistore/admin typecheck
   # Output: tsc --noEmit -> Exit code 0 (PASS)
   ```
2. **Kiểm tra Quy chuẩn Mã nguồn (ESLint):**
   ```bash
   pnpm --filter @sumistore/admin lint
   # Output: No ESLint warnings or errors -> Exit code 0 (PASS)
   ```
3. **Kiểm tra Đóng gói Bản phát hành (Next.js Build):**
   ```bash
   pnpm --filter @sumistore/admin build
   # Output: Generating static pages (11/11) -> Exit code 0 (PASS)
   ```
   *Danh sách 11 trang tĩnh:*
   - `/` (Tổng quan)
   - `/dashboard` (Tổng quan alias)
   - `/products` (Quản lý sản phẩm & giá P02)
   - `/orders` (Quản lý đơn hàng)
   - `/payments` (Giao dịch thanh toán payOS P04 - MỚI)
   - `/customers` (Khách hàng)
   - `/wallet` (Ví đối tác SumiStore P02)
   - `/settings` (Cài đặt hệ thống & tuân thủ P04)
   - `/_not-found` (404)

4. **Kiểm tra Khả năng Thích ứng Màn hình (Responsiveness Matrix):**
   - **Desktop (1440px)**: Bảng dữ liệu thoáng đãng, sidebar cố định, slide-over drawer trượt từ phải sang.
   - **Tablet (768px)**: Bảng tự động ẩn các cột phụ, sidebar dạng off-canvas có nút mở/đóng.
   - **Mobile (375px)**: Bảng tự động chuyển sang dạng thẻ (Card-based), nút thao tác tối ưu cảm ứng, drawer mở toàn màn hình.

5. **Kiểm tra Khả năng Tiếp cận (Accessibility / a11y):**
   - Phím `Escape` đóng ngay lập tức `PaymentDetailDrawer`.
   - Vùng chọn focus rõ ràng (focus ring `#35977D`).
   - Phân biệt trạng thái bằng cả **Icon + Chữ**, không phụ thuộc duy nhất vào màu sắc.
   - Tôn trọng thuộc tính hệ thống `prefers-reduced-motion` trong chuyển động animation.

---

## 5. Danh sách File Sở hữu & Bàn giao Kế thừa cho P05

Các file do Gemini tạo/chỉnh sửa trong đợt này (100% nằm trong `apps/admin/**`):
1. `apps/admin/src/types/dashboard-view.ts` (Mở rộng kiểu thanh toán P04, cờ tuân thủ và trạng thái đối soát).
2. `apps/admin/src/lib/formatters.ts` (Bổ sung metadata trạng thái thanh toán, lý do đối soát và cảnh báo tuân thủ).
3. `apps/admin/src/lib/mock-dashboard.ts` (Bổ sung bộ fixture thanh toán payOS, KPI summary và `MockAdminPaymentDataProvider`).
4. `apps/admin/src/components/StatusBadge.tsx` (Thêm `PaymentStatusBadge` có icon và `ComplianceBadge`).
5. `apps/admin/src/components/PaymentDetailDrawer.tsx` (Slide-over chi tiết thanh toán, timeline 5 bước, xác thực chữ ký SHA-256).
6. `apps/admin/src/app/payments/page.tsx` (Trang quản lý thanh toán đầy đủ: KPI, tab đối soát, lọc, tìm kiếm, bảng desktop và card mobile).
7. `apps/admin/src/components/AdminSidebar.tsx` (Thêm menu điều hướng Thanh toán và badge số đơn cần đối soát).
8. `apps/admin/src/components/AdminShell.tsx` (Truyền số lượng đối soát vào sidebar).
9. `apps/admin/src/components/OrderDetailDrawer.tsx` (Thêm thông tin payOS VietQR và link sang trang đối soát).
10. `apps/admin/src/components/OrdersTable.tsx` (Thêm nhãn payOS VietQR cho đơn hàng).
11. `apps/admin/src/app/page.tsx` (Thêm widget theo dõi cổng payOS, webhook và cảnh báo tuân thủ).
12. `apps/admin/src/app/settings/page.tsx` (Thêm cờ read-only payOS/Webhook và banner tuân thủ Telegram Stars).
13. `apps/admin/P04_UI_HANDOFF.md` (Tài liệu bàn giao kỹ thuật này).

*Giai đoạn P04 UI đã hoàn tất trọn vẹn, sẵn sàng kết nối API thật với Codex khi triển khai P05.*


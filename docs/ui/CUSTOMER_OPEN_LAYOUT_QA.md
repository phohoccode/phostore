# PHOSTORE CUSTOMER WEBSITE: OPEN LAYOUT + FLAT SECTIONS + SPLIT LAYOUT QA REPORT

> **Chi nhánh:** `gemini/ui`  
> **Thời điểm kiểm thử:** 2026-11-14  
> **Bộ kiểm thử tự động:** `scripts/test-open-layout-qa.mjs` (Playwright Engine)  
> **Kết quả chung:** **56 / 56 KIỂM THỬ THÀNH CÔNG (100% PASS)**

---

## 1. Ma trận Kiểm thử Responsive & Bố cục (Test Matrix)

Kiểm thử tự động trên môi trường thật với phiên đăng nhập khách hàng hợp lệ (PostgreSQL + Supabase Session) trên 7 kích thước màn hình tiêu chuẩn (Desktop, Tablet, Mobile) và 8 customer routes trọng yếu:

| Viewport | Kích thước (WxH) | Loại thiết bị | Số route kiểm thử | Tràn ngang (Overflow) | Card lồng Card (Nested) | Split Layout Desktop / Mobile | Trạng thái |
|---|---|---|:---:|:---:|:---:|:---:|:---:|
| **desktop-1440** | 1440 × 900 | Desktop chuẩn | 8 | **0px (PASS)** | **0 (PASS)** | **PASS (Multi-column)** | **PASS (8/8)** |
| **desktop-1024** | 1024 × 768 | Laptop / Tablet Ngang | 8 | **0px (PASS)** | **0 (PASS)** | **PASS (Multi-column)** | **PASS (8/8)** |
| **tablet-768** | 768 × 1024 | iPad / Tablet Dọc | 8 | **0px (PASS)** | **0 (PASS)** | **PASS (Single-column)** | **PASS (8/8)** |
| **mobile-430** | 430 × 932 | iPhone 14/15 Pro Max | 8 | **0px (PASS)** | **0 (PASS)** | **PASS (Single-column)** | **PASS (8/8)** |
| **mobile-390** | 390 × 844 | iPhone 12/13/14 | 8 | **0px (PASS)** | **0 (PASS)** | **PASS (Single-column)** | **PASS (8/8)** |
| **mobile-375** | 375 × 812 | iPhone SE / X | 8 | **0px (PASS)** | **0 (PASS)** | **PASS (Single-column)** | **PASS (8/8)** |
| **mobile-320** | 320 × 568 | Small Mobile | 8 | **0px (PASS)** | **0 (PASS)** | **PASS (Single-column)** | **PASS (8/8)** |

---

## 2. Chi tiết kết quả theo từng Route

### 2.1. Chi tiết đơn hàng (`/account/orders/[id]` — Mã đại diện `SS74C876ED446308BA`)
- **Desktop (1440px & 1024px):**
  - Header mở trực tiếp trên canvas (Breadcrumb, `#publicCode`, copy icon, status badge, ngày tạo, badge kênh).
  - Cột trái (`lg:col-span-8`): Sản phẩm đặt mua dạng phẳng, tiến trình 3 bước (Thanh toán payOS -> Mua nguồn bản quyền -> Bàn giao tài nguyên), tài liệu bàn giao P05, hướng dẫn và chính sách bảo hành.
  - Cột phải (`lg:col-span-4`, `sticky top-24`): `AccountPaymentCard` duy nhất gom toàn bộ tổng tiền, QR code payOS, đếm ngược thời gian, nút sao chép và cập nhật.
- **Mobile (768px, 430px, 390px, 375px, 320px):**
  - Tự động chuyển thành 1 cột mượt mà.
  - Khi đơn chờ thanh toán (`PENDING_PAYMENT`), bảng thanh toán và QR hiển thị lên đầu (`order-1`), giúp khách hàng không phải cuộn tìm QR code.
  - Tràn ngang: `scrollWidth === winWidth` (Hoàn toàn không tràn ngang ngay cả ở 320px).

### 2.2. Chi tiết thanh toán VietQR (`/checkout/[token]`)
- **Trước khi sửa:** Bị bao bọc bởi một outer card khổng lồ, bên trong lồng thêm card QR, card timer và card thông tin chuyển khoản (3 lớp card lồng nhau).
- **Sau khi sửa:**
  - Tiêu đề và breadcrumb nằm trên canvas mở.
  - Cột trái: Thẻ VietQR Card độc lập, canvas mã QR NAPAS 24/7 và đồng hồ đếm ngược.
  - Cột phải: Thẻ Thông tin chuyển khoản độc lập có nút sao chép số tiền và nội dung một chạm.
  - Loại bỏ hoàn toàn outer card khổng lồ ôm cả 2 cột.

### 2.3. Xác nhận đơn hàng & Thanh toán (`/checkout`)
- **Desktop:** Cột trái gồm 3 flat sections rõ ràng (`Sản phẩm đăng ký mua`, `Thông tin nhận bản quyền`, `Phương thức thanh toán`), không còn các khung xám lồng khung xám. Cột phải là Sticky Summary Card nổi bật.
- **Mobile:** Đơn cột gọn gàng, nút bấm `Tạo mã thanh toán VietQR` có chiều cao tối thiểu 46px dễ thao tác cảm ứng.

### 2.4. Giỏ hàng (`/cart`)
- Bảng danh sách sản phẩm phẳng với dải phân cách mảnh `divide-y divide-slate-100`.
- 3 card bảo hành rời rạc trước đây được tích hợp thành 1 thanh Trust Strip phẳng nằm ngang ngay dưới danh sách.
- Sticky Order Summary ở cột phải trên desktop, tự động chuyển xuống dưới danh sách trên mobile.

### 2.5. Danh sách đơn hàng (`/account/orders`) & Đã mua (`/account/purchases`)
- Thanh chuyển tab kênh và bộ lọc/tìm kiếm được đưa ra canvas mở thay vì bọc trong card riêng.
- Bảng danh sách đơn hàng là bề mặt phẳng duy nhất, loại bỏ cảm giác "2 card xếp chồng lên nhau".

### 2.6. Cài đặt & Bảo mật (`/account/settings`, `/account/security`, `AccountOverview`)
- Thay thế các khối xám bo góc lồng bên trong (`rounded-xl bg-slate-50/80 p-3.5 border`) bằng các hàng thuộc tính phẳng có nhãn in hoa nhỏ và dải phân cách `divide-y divide-slate-100`.

---

## 3. Bằng chứng Ảnh chụp màn hình (Screenshot Evidence)

Bộ ảnh chụp kiểm thử thực tế được lưu trữ tại `.qa-artifacts/open-layout-qa/`:

1. `desktop-1440_order-detail.png` (159 KB) — Chi tiết đơn hàng Open Header + Split Layout Desktop.
2. `mobile-390_order-detail.png` (75 KB) — Chi tiết đơn hàng 1 cột tối ưu trên iPhone 12/13/14.
3. `desktop-1440_checkout.png` (97 KB) — Xác nhận đơn hàng Split Layout Desktop.
4. `mobile-390_checkout.png` (50 KB) — Xác nhận đơn hàng 1 cột trên Mobile.
5. `desktop-1440_cart.png` (104 KB) — Giỏ hàng phẳng kèm thanh Trust Strip.
6. `mobile-390_cart.png` (51 KB) — Giỏ hàng tối ưu trên Mobile.
7. `desktop-1440_account-orders.png` (188 KB) — Danh sách đơn hàng Open Toolbar + Flat List.
8. `mobile-390_account-orders.png` (77 KB) — Danh sách đơn hàng trên Mobile.

---

## 4. Lệnh kiểm thử & Độ tin cậy (Verification Commands)

| Lệnh kiểm thử | Mục đích | Kết quả |
|---|---|:---:|
| `pnpm --filter @sumistore/admin typecheck` | Kiểm tra toàn bộ types, interfaces, props | **PASS (0 errors)** |
| `pnpm --filter @sumistore/admin lint` | Kiểm tra quy tắc ESLint, JSX, hooks | **PASS (0 warnings, 0 errors)** |
| `pnpm --filter @sumistore/admin test` | Chạy toàn bộ 92 unit tests admin BFF, auth, formatters | **PASS (92/92 passed)** |
| `node --env-file=.env scripts/test-open-layout-qa.mjs` | Kiểm thử Playwright trên 7 viewports × 8 routes | **PASS (56/56 checks passed)** |


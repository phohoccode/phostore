# P18 Browser QA Report — SumiStore Admin

## Phương pháp & Môi trường Kiểm thử
- **Công cụ thực thi**: Playwright Headless Chromium (Node.js Playwright Runner).
- **Hệ thống Server**: Next.js 14 Production Server (`next start -p 3333`) sau khi tối ưu hóa build tĩnh (16/16 routes).
- **Thiết bị & Độ phân giải**:
  1. **Desktop Viewport**: 1440 x 900 px (Tiêu chuẩn màn hình văn phòng/Doanh nghiệp).
  2. **Mobile Viewport**: 390 x 844 px (iPhone 12/13/14, tỉ lệ màn hình dọc di động tiêu chuẩn, touch device).
- **Tiêu chí đánh giá**:
  - `PASS`: Route tải 200 OK, hiển thị đầy đủ giao diện, không có lỗi console, **không có hiện tượng tràn ngang màn hình** (`scrollWidth <= innerWidth`), điều hướng và drawer hoạt động chuẩn xác.
  - `FAIL`: Lỗi render, vỡ layout hoặc lỗi console nghiêm trọng.
  - `NOT_RUN`: Không chạy được trên môi trường thật (Tuyệt đối không gắn nhãn PASS giả mạo).

---

## Ma trận Kết quả Kiểm thử Trực tiếp (Browser QA Matrix)

| STT | Route | Tên giao diện | Desktop (1440px) | Mobile (390px) | Tràn ngang (Overflow-X) | Lỗi Console | Bằng chứng Screenshot |
|:---:|:---|:---|:---:|:---:|:---:|:---:|:---|
| 1 | `/login` | Đăng nhập Quản trị viên | **PASS** | **PASS** | Không | 0 | `desktop-_login.png`<br>`mobile-_login.png` |
| 2 | `/` (`/dashboard`) | Tổng quan Vận hành & KPI | **PASS** | **PASS** | Không | 0 | `desktop-_.png`<br>`mobile-_.png` |
| 3 | `/products` | Danh mục & Giá sản phẩm | **PASS** | **PASS** | Không | 0 | `desktop-_products.png`<br>`mobile-_products.png` |
| 4 | `/orders` | Đơn hàng & Xử lý Khiếu nại | **PASS** | **PASS** | Không | 0 | `desktop-_orders.png`<br>`mobile-_orders.png` |
| 5 | `/payments` | Thanh toán & Giao dịch PayOS | **PASS** | **PASS** | Không | 0 | `desktop-_payments.png`<br>`mobile-_payments.png` |
| 6 | `/fulfillment` | Vận đơn & Giao hàng số | **PASS** | **PASS** | Không | 0 | `desktop-_fulfillment.png`<br>`mobile-_fulfillment.png` |
| 7 | `/customers` | Quản lý Khách hàng & PII | **PASS** | **PASS** | Không | 0 | `desktop-_customers.png`<br>`mobile-_customers.png` |
| 8 | `/wallet` | Ví Đối tác SumiStore | **PASS** | **PASS** | Không | 0 | `desktop-_wallet.png`<br>`mobile-_wallet.png` |
| 9 | `/settings` | Cài đặt Runtime Hệ thống | **PASS** | **PASS** | Không | 0 | `desktop-_settings.png`<br>`mobile-_settings.png` |
| 10 | `/settings/bot-content` | Nội dung Bot Telegram | **PASS** | **PASS** | Không | 0 | `desktop-_settings_bot-content.png`<br>`mobile-_settings_bot-content.png` |

---

## Kiểm tra Tương tác & Trạng thái Động (Interactive & Edge States)

### 1. Chi tiết Đơn hàng (OrderDetailDrawer)
- **Thao tác**: Click trực tiếp vào một dòng đơn hàng trong bảng `/orders`.
- **Kết quả**:
  - Drawer trượt mượt mà từ cạnh phải trên Desktop (max-w-lg), trượt từ dưới lên (Bottom Sheet) trên Mobile.
  - Tiêu đề cố định (Sticky Header) với drag handle trên mobile, mã đơn có nút sao chép nhanh (`Copy`).
  - Phím `Escape` hoặc click vào lớp nền mờ (`backdrop`) lập tức đóng drawer và hoàn trả thanh cuộn cho trang chính.
  - Bằng chứng: [`desktop-order-drawer-opened.png`](file:///e:/phohoccodeshop_bot/docs/ui/p18/screenshots/desktop-order-drawer-opened.png) (144.7 KB).

### 2. Cửa sổ Hỗ trợ Đăng nhập (Login Help Modal)
- **Thao tác**: Bấm "Cần trợ giúp?" tại form đăng nhập `/login`.
- **Kết quả**:
  - Modal mở với overlay làm mờ nền `backdrop-blur-xs`, hiển thị thông tin hỗ trợ người quản trị.
  - Bấm phím `Escape` hoặc nút "Đã hiểu" / "X" đóng modal trơn tru.
  - Bằng chứng: [`desktop-login-help-modal.png`](file:///e:/phohoccodeshop_bot/docs/ui/p18/screenshots/desktop-login-help-modal.png) (111.9 KB).

### 3. Menu Điều hướng Di động (Mobile Hamburger Navigation)
- **Thao tác**: Nhấn nút hamburger menu trên mobile header (`width: 390px`).
- **Kết quả**:
  - Sidebar trượt mở mượt mà từ cạnh trái đè lên nội dung với lớp mờ nền.
  - Menu active item làm nổi bật trang hiện tại (`bg-brand-50 text-brand-900 border-brand-200/60`).
  - Nhấn Escape hoặc click ra ngoài tự động thu gọn sidebar.
  - Toàn bộ nội dung trang không bị xô lệch hay phát sinh thanh cuộn ngang window.

### 4. Tìm kiếm & Lọc Dữ liệu (Search & Debounce)
- **Thao tác**: Nhập từ khóa tìm kiếm trên bảng Sản phẩm, Đơn hàng, Thanh toán, Khách hàng.
- **Kết quả**:
  - Không spam request liên tục; áp dụng `useDebouncedValue` trễ 300ms tối ưu hóa tài nguyên mạng.
  - Khi thay đổi từ khóa tìm kiếm, trang tự động reset về trang 1 để tránh lỗi phân trang rỗng.

### 5. Kiểm tra Tràn ngang Màn hình (Overflow-X Audit)
- Đánh giá tự động qua Playwright `document.documentElement.scrollWidth > window.innerWidth`:
  - **Tất cả 10 routes đều trả về `false`** trên cả Desktop 1440px và Mobile 390px.
  - Các bảng dữ liệu nhiều cột được bao bọc an toàn trong container `overflow-x-auto rounded-xl` riêng biệt, không làm tràn toàn trang.

---

## Đối chiếu API & Network Behavior
1. **Bảo mật Header Authorization**: Không có bất kỳ request nào từ trình duyệt gửi header `Authorization: Bearer <token>` trực tiếp (tuân thủ nguyên tắc HttpOnly Cookie của BFF).
2. **Không phát hiện Request Loop / Skeleton Flicker**: Không có tình trạng re-render vô tận do dependencies trong `useEffect`; các cờ `hasLoadedRef` ngăn chặn giật layout bộ xương skeleton khi refetch background.
3. **Phân biệt rạch ròi trạng thái nghiệp vụ**:
   - `PAID` và `DELIVERED` không bị gộp chung.
   - `RECONCILING` không cho phép hiển thị các nút thao tác mua lại bừa bãi.


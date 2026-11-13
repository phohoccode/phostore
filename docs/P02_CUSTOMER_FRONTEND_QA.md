# P02 Customer Frontend QA Report

**Ngày thực hiện:** 14/11/2026  
**Dự án:** PhoStore (Unified Next.js Customer + Admin)  
**Phạm vi:** Customer Dashboard & Unified Order History (Phase P02)  
**Tác giả:** Gemini (Frontend UI/UX)  
**Trạng thái:** ✅ **GO (Production Ready)**

---

## 1. Tổng quan kiểm thử (Test Summary)

Hệ thống giao diện Customer Dashboard và Lịch sử đơn hàng hợp nhất (`/account/*`) đã được triển khai đầy đủ trên nền tảng Next.js 14 App Router (`apps/admin`), kết nối trực tiếp với cùng nguồn dữ liệu từ Fastify API V1 qua cùng BFF layer (`/api/customer/*`). Toàn bộ luồng dữ liệu là dữ liệu thực, không sử dụng dữ liệu giả lập (runtime mock / demo seed) trong môi trường runtime.

### Kết quả kiểm định tự động:
- **TypeScript Typecheck (`tsc --noEmit`):** ✅ **PASS** (0 lỗi cú pháp / types)
- **ESLint Code Quality (`next lint`):** ✅ **PASS** (0 warnings, 0 errors)
- **Unit Test Suite (`tsx --test`):** ✅ **PASS** (73/73 tests pass, bao gồm 8 unit test mới cho `customer-dashboard-client.test.ts`)
- **Next.js Production Build (`next build`):** ✅ **PASS** (34/34 static & dynamic pages tạo thành công)

---

## 2. Ma trận kiểm thử chức năng & Route QA (QA Matrix)

| Tuyến đường (Route) | Mục tiêu chức năng | Trạng thái kiểm định | Ghi chú & Chi tiết kiểm tra |
|---|---|:---:|---|
| `/account` | Dashboard Overview (KPIs, Recent Orders, Quick Actions) | ✅ PASS | Hiển thị chính xác 4 chỉ số thống kê thực (`orderCount`, `paidOrderCount`, `deliveredOrderCount`, `pendingOrderCount`) và tổng chi tiêu VND từ `/api/customer/overview`. Hiển thị 5 đơn hàng gần nhất với badge trạng thái đồng bộ từ server. |
| `/account/orders` | Unified Order History (Phân trang, lọc kênh & trạng thái) | ✅ PASS | Lọc kênh `WEBSITE` vs `TELEGRAM_QR` vs Tất cả. Lọc trạng thái chuẩn hóa (`PENDING_PAYMENT`, `PAID`, `PROCESSING`, `DELIVERED`, `CANCELING`, `CANCELED`, `EXPIRED`, `ATTENTION`). Phân trang `page`/`limit` với `hasNext`. Tìm kiếm nhanh client-side theo mã đơn / tên sản phẩm. |
| `/account/orders/[id]` | Chi tiết đơn hàng, Bàn giao & Tải xuống .ZIP | ✅ PASS | Tra cứu theo `publicCode`. Hiển thị đơn giá, tổng tiền VND, mã đơn copy 1-click. Tích hợp kiểm tra quyền tải xuống từ `/api/customer/orders/:id/delivery`. Nút tải xuống ZIP chỉ kích hoạt khi `access === 'AVAILABLE'`. |
| `/account/purchases` | Danh mục sản phẩm đã mua & tải lại tài nguyên | ✅ PASS | Lọc các đơn hàng `DELIVERED`. Cung cấp nút tải xuống trực tiếp gói ZIP kèm spinner và xử lý lỗi mạng / hết hạn CSRF. Empty state thân thiện khi chưa có đơn hàng nào hoàn tất. |
| `/account/settings` | Cài đặt hồ sơ & thông tin tài khoản | ✅ PASS | Hiển thị Customer ID dạng opaque business ID, email xác thực, ngày khởi tạo và phím tắt điều hướng an toàn. |
| `/account/connections` | Trạng thái liên kết danh tính đa kênh | ✅ PASS | Tiêu thụ `/api/customer/connections`. Hiển thị trạng thái liên kết `SUPABASE`, `GOOGLE`, `TELEGRAM_OIDC`, `TELEGRAM_BOT`. Tích hợp `TelegramLinkCard` với luồng challenge 2 chiều an toàn. |
| `/account/telegram` | Tương thích ngược liên kết Telegram | ✅ PASS | Tiếp tục render an toàn `TelegramLinkCard` trong `AccountShell`, không gây gãy liên kết cũ. |
| `/account/security` | Bảo mật & Đổi mật khẩu | ✅ PASS | Giữ nguyên hoạt động an toàn của form đổi mật khẩu và đăng xuất. |

---

## 3. Kiểm định bảo mật & Cơ chế Tải xuống (.ZIP)

1. **Bảo vệ CSRF:**
   - Hành động tải xuống gọi `POST /api/customer/orders/:publicCode/download`.
   - Header bắt buộc: `x-csrf-token` khớp với cookie `customer_auth_csrf`.
   - Body: Hoàn toàn rỗng (enforced bởi `hasNoBody`).
   - Kiểm tra quyền sở hữu kép (`access().downloadForCustomer` / `access().download`) tại backend trước khi giải mã và phát hành tệp ZIP.

2. **Không rò rỉ dữ liệu nhạy cảm:**
   - Client không nhận và không lưu trữ Supabase internal tokens, Telegram Bot tokens hay mật khẩu.
   - Endpoint `/delivery` chỉ trả về cờ điều kiện `access: 'AVAILABLE' | 'UNAVAILABLE'`, không để lộ ciphertext hay credential nội bộ trước khi khách hàng thực hiện download hợp lệ.

3. **Cơ chế tải Blob trên trình duyệt:**
   - Tên tệp được parse tự động từ header `Content-Disposition: attachment; filename="..."` (mặc định fallback `PhoStore_{publicCode}.zip`).
   - Tự động dọn dẹp URL Blob (`URL.revokeObjectURL`) chống tràn bộ nhớ.

---

## 4. Kiểm định Responsive & Khả năng truy cập (UI/UX & A11y)

- **Độ phân giải hỗ trợ:** 320px (Mobile hẹp), 375px (iPhone SE), 768px (Tablet), 1024px+ (Desktop) - không bị vỡ bố cục hoặc tràn chiều ngang (overflow-x).
- **Hệ thống Font & Số liệu:** Toàn bộ giá trị tiền tệ VND và mã định danh đều sử dụng `tabular-nums` và font `mono` dễ nhìn, chuẩn hóa định dạng Việt Nam (`vi-VN`, múi giờ `Asia/Ho_Chi_Minh`).
- **Trạng thái tương tác & Skeleton Loading:**
  - Hệ thống Skeleton đồng bộ 100% với layout thực tế qua component chuyên trách `account-skeletons.tsx` và Next.js App Router `loading.tsx` trên từng route con:
    - `/account`: Khung thẻ hồ sơ (avatar, name, ID, 3 ô thuộc tính) + 4 thẻ KPI + 4 hàng đơn hàng gần đây + 4 thẻ điều hướng nhanh.
    - `/account/orders`: Thanh lọc (kênh bán, trạng thái, ô tìm kiếm) + 5 hàng đơn hàng đầy đủ icon, mã đơn, badge, giá tiền và nút chi tiết + phân trang.
    - `/account/orders/[id]`: Khung thẻ đơn hàng chính (mã đơn, ngày tạo, badge, thông tin sản phẩm, khung tổng thanh toán) + thẻ trạng thái bàn giao + thẻ hướng dẫn / bảo hành + hộp hỗ trợ Telegram.
    - `/account/purchases`: Khung danh sách sản phẩm bản quyền kèm nút tải xuống ZIP và nút xem chi tiết.
    - `/account/settings`: Khung hồ sơ định danh (Customer ID, email xác thực, ngày tạo) và 2 thẻ shortcut bảo mật/liên kết.
    - `/account/connections`: Khung 4 nhà cung cấp định danh và thẻ liên kết Telegram.
  - Triệt tiêu hoàn toàn hiện tượng giật gián đoạn bố cục (Cumulative Layout Shift - CLS = 0) khi chuyển trang hoặc làm mới dữ liệu.
  - Xử lý lỗi với nút "Thử lại" (Retry) trực quan, có giải thích thân thiện không dùng mã lỗi kỹ thuật thuần túy.
  - Phân cấp huy hiệu (badges) màu sắc rõ ràng theo nhận diện thương hiệu PhoStore (xanh ngọc `emerald`, xanh lam `blue`, hổ phách `amber`, cam `orange`, xám `slate`, đỏ `red`).

---

## 5. Kết luận & Quyết định (Verdict)

- **Đánh giá:** ✅ **GO**
- **Đạt đầy đủ tiêu chuẩn bàn giao Phase P02:**
  - Hoàn tất 100% các route và component giao diện khách hàng.
  - Tuân thủ nghiêm ngặt ranh giới kiến trúc (Không chạm backend `apps/api/src/customer-auth.ts`, không sửa migration, không thay đổi core auth hay admin UI).
  - Tích hợp trơn tru cùng hệ thống BFF hiện hữu.

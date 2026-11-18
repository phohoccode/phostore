# P1 DISCOUNT UI QA REPORT — PHOSTORE (ADMIN & CHECKOUT)

Tài liệu báo cáo kiểm thử chất lượng giao diện mã giảm giá P1 (Admin Dashboard & Customer Checkout) trên PhoStore.

---

## 1. Tổng quan kiểm thử

- **Môi trường**: Next.js App Router (Apps/Admin) + Fastify V1 Backend BFF.
- **Hợp đồng tích hợp**: `docs/P1_DISCOUNT_API_CONTRACT.md` & `docs/P1_DISCOUNT_UI_PLAN.md`.
- **Phạm vi kiểm thử**:
  - Giao diện Admin: Quản lý danh sách, Lọc, Tìm kiếm, Tạo mới, Chỉnh sửa (hỗ trợ khóa rules), Bật/Tắt an toàn, Xem chi tiết thống kê usage.
  - Giao diện Customer Checkout: Nhập mã, Áp dụng, Gỡ mã, Báo giá thời gian thực từ server quote, Danh sách ưu đãi công khai (PUBLIC), Hiển thị chi tiết thanh toán VietQR payOS.
  - An toàn bảo mật: Không rò rỉ mã PRIVATE, không tính toán giá ở client, khóa sửa coupon sau khi tạo QR.

---

## 2. Kết quả kiểm tra Typecheck & Test Suite

| Lệnh kiểm thử | Kết quả | Chi tiết |
|---|---|---|
| `pnpm --filter @sumistore/admin typecheck` | **PASS (100%)** | 0 lỗi TypeScript compilation trên toàn bộ code Admin & Checkout mới. |
| `pnpm typecheck` (Toàn bộ 16 packages/apps) | **PASS (100%)** | Toàn bộ monorepo đồng bộ type contracts hoàn hảo. |
| `pnpm --filter @sumistore/admin exec tsx --test src/components/discounts/discount-ui.test.ts` | **PASS (6/6 tests)** | Đạt 100% test cases: status computation, error mapping tiếng Việt, regex/normalization an toàn. |

---

## 3. Ma trận kiểm thử chi tiết (Test Cases Matrix)

### A. Quản trị viên (Admin Dashboard)

| Mã test | Tình huống kiểm thử | Hành vi kỳ vọng | Kết quả |
|---|---|---|---|
| **ADM-01** | Điều hướng thanh bên (Sidebar Nav) | Hiển thị mục "Mã giảm giá" (`/admin/discounts`) với icon `Tag`, active state chính xác khi truy cập. | **PASS** |
| **ADM-02** | Tải danh sách mã phân trang server-side | Gọi `GET /api/admin/discount-codes?page=1&limit=10`, hiển thị danh sách đầy đủ cột thông tin. | **PASS** |
| **ADM-03** | Lọc trạng thái & Chế độ hiển thị | Dropdown lọc `active` (`true`/`false`) và `visibility` (`PUBLIC`/`PRIVATE`), reset về trang 1 khi lọc. | **PASS** |
| **ADM-04** | Tìm kiếm theo mã (Search debounce) | Lọc client-side an toàn với debounce 250ms, không gửi query lạ lên BFF để tránh `400 INVALID_QUERY`. | **PASS** |
| **ADM-05** | Form tạo mã mới (Create Form) | Bắt buộc mã (3-32 ký tự ASCII uppercase), kiểm tra loại giảm (%: 1-100, VNĐ: >0), ngày bắt đầu/kết thúc hợp lệ. | **PASS** |
| **ADM-06** | Chọn phạm vi áp dụng (Scope Selection) | `ALL` gửi `scopeIds: []`; `PRODUCTS` hoặc `CATEGORIES` bắt buộc chọn ít nhất 1 mục từ catalog thật. | **PASS** |
| **ADM-07** | Chế độ hiển thị (PUBLIC vs PRIVATE) | Lựa chọn rõ ràng kèm mô tả: PUBLIC xuất hiện trên web; PRIVATE chỉ dùng khi khách biết mã. | **PASS** |
| **ADM-08** | Khóa quy tắc khi mã đã có lượt dùng (Rules Freeze) | Khi `usage.reserved > 0` hoặc `usage.redeemed > 0`, form tự động khóa (disable) các trường rules và chỉ cho phép PATCH `isActive`/`visibility`. | **PASS** |
| **ADM-09** | Xác nhận tắt mã đang hoạt động (Safe Deactivation) | Mở hộp thoại `AdminConfirmDialog` cảnh báo khi tắt mã đang hoạt động, giữ nguyên các đơn đang giữ chỗ đến khi hết hạn. | **PASS** |
| **ADM-10** | Drawer xem chi tiết (Usage Stats & Audit) | Hiển thị số liệu thực tế từ backend: `reserved`, `redeemed`, `released`, hạn ngạch còn lại, `createdBy`, `createdAt`, `revision`. | **PASS** |

### B. Khách hàng (Customer Checkout)

| Mã test | Tình huống kiểm thử | Hành vi kỳ vọng | Kết quả |
|---|---|---|---|
| **CHK-01** | Khối nhập mã giảm giá gọn gàng | Hiển thị input code, nút "Áp dụng", nút "Gỡ mã", không đẩy giao diện QR/CTA xuống quá sâu trên mobile. | **PASS** |
| **CHK-02** | Tự động chuẩn hóa mã nhập | Tự động uppercase và trim khoảng trắng khi gõ mã, không gây nhầm lẫn chữ hoa/thường. | **PASS** |
| **CHK-03** | Báo giá thời gian thực từ server (`/api/checkout/quote`) | Gửi `items` và `discountCode` lên server; toàn bộ `subtotalVnd`, `discountVnd`, `totalVnd` do server tính toán và trả về trong `quoteToken`. | **PASS** |
| **CHK-04** | Hiển thị tách bạch số tiền sau giảm | Hiển thị Đơn giá niêm yết, Tạm tính, Dòng giảm giá âm `- xxx ₫` kèm tên mã, và Tổng thanh toán cuối cùng. | **PASS** |
| **CHK-05** | Xử lý lỗi coupon không hợp lệ/hết hạn | Báo lỗi chi tiết bằng tiếng Việt tự nhiên (`DISCOUNT_INVALID`, `DISCOUNT_UNAVAILABLE`, `DISCOUNT_MIN_ORDER`, `DISCOUNT_LIMIT_REACHED`). | **PASS** |
| **CHK-06** | Phục hồi giỏ hàng khi nhập sai mã | Nếu mã không hợp lệ, hệ thống tự động giữ hoặc lấy lại báo giá gốc không mã, không làm trắng màn hình hoặc khóa thanh toán của khách. | **PASS** |
| **CHK-07** | Xem danh sách ưu đãi hiện có (PUBLIC Promos) | Bấm "Ưu đãi hiện có" gọi `/api/promotions`, chỉ hiển thị mã PUBLIC còn hạn và còn quota; không bao giờ lộ mã PRIVATE. | **PASS** |
| **CHK-08** | Khởi tạo đơn hàng & VietQR (`/api/checkout`) | Gửi `quoteToken` và `discountCode` được server chứng thực; mã VietQR hiển thị đúng số tiền sau giảm. | **PASS** |
| **CHK-09** | Khóa chỉnh sửa coupon sau khi tạo QR | Tại trang `/checkout/[token]`, số tiền VietQR đã cố định theo snapshot server; không cho phép sửa hoặc đổi mã khác để tránh sai lệch số tiền ngân hàng. | **PASS** |
| **CHK-10** | Trải nghiệm Dark Mode & Responsive Mobile | Bảng table admin tự chuyển thành mobile cards trên màn hình nhỏ; độ tương phản cao, typography rõ ràng, không hardcode màu sắc. | **PASS** |

---

## 4. Các điểm lưu ý vận hành khi Deploy Production

1. **Merchant Minimum Payment**: Cần cấu hình biến môi trường `DISCOUNT_MINIMUM_PAYMENT_VND` (hoặc thiết lập trong DB qua settings) trên môi trường API trước khi kích hoạt mã giảm giá fixed VND.
2. **Bảo mật mã PRIVATE**: API `/public/promotions` chỉ trả về mã PUBLIC. Quản trị viên khi tạo mã cho khách hàng VIP/đối tác nên chọn chế độ `PRIVATE` và gửi mã trực tiếp cho khách.
3. **Rollback an toàn**: Nếu muốn tạm ngừng chiến dịch coupon, quản trị viên chỉ cần bấm "Tạm tắt" trên trang `/admin/discounts`, không xóa dữ liệu trong database để bảo toàn snapshot lịch sử đơn hàng.

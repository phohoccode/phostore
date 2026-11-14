# PHOSTORE CUSTOMER WEBSITE: OPEN LAYOUT + FLAT SECTIONS + SPLIT LAYOUT AUDIT

> **Chi nhánh:** `gemini/ui`  
> **Thời điểm hoàn thành:** 2026-11-14  
> **Đối tượng:** Toàn bộ hệ thống giao diện Khách hàng (Customer Storefront, Giỏ hàng, Thanh toán, Chi tiết đơn hàng, Khu vực tài khoản)

---

## 1. Bối cảnh & Mục tiêu

Giao diện khách hàng của PhoStore trước đây gặp hiện tượng **"khối này nằm trong khối khác" (nested cards / card overload)**:
- Hầu hết các trang đều bọc toàn bộ nội dung trong một thẻ card lớn (`rounded-3xl border bg-white p-8 shadow-card`), bên trong lại lồng thêm các khối card con (`rounded-2xl border bg-slate-50 p-6`), rồi tiếp tục lồng thêm các khung xám nhỏ chứa từng dòng thông tin (`rounded-xl border bg-slate-50/80 p-3.5`).
- Hiện tượng này làm cho giao diện bị đóng khung nặng nề, mất tính thoáng đạt của một cửa hàng thương mại điện tử hiện đại, thu hẹp không gian hiển thị thông tin thực tế và gây phân tâm thị giác trên cả Desktop lẫn Mobile.

**Mục tiêu giải quyết triệt để:**
1. **Open Layout (Bố cục mở):** Nội dung nằm trực tiếp trên canvas trang (`max-w-7xl mx-auto px-4 sm:px-6`). Phân cấp bằng typography (tiêu đề, phụ đề), khoảng trắng tự nhiên và các đường phân cách mảnh (`border-b border-slate-200/80`), loại bỏ triệt để các outer card khổng lồ bao bọc toàn trang.
2. **Flat Sections (Phân đoạn phẳng):** Nhóm các thông tin cùng chủ đề thành các section mở; từng dòng thuộc tính (field) hiển thị dạng danh sách phẳng có dải kẻ mảnh (`divide-y divide-slate-100`), không bọc từng field trong panel xám viền bo.
3. **Split Layout (Bố cục chia cột thông minh):**
   - **Desktop (>= 1024px):** Cột trái linh hoạt (nội dung đơn hàng, sản phẩm, quy trình bàn giao, tài liệu hướng dẫn) + Cột phải (320px–380px, sticky top) là bề mặt hành động duy nhất (Tóm tắt thanh toán, VietQR canvas, đồng hồ đếm ngược, nút hành động thanh toán).
   - **Mobile (< 768px):** Bố cục 1 cột liền mạch. Khi đơn ở trạng thái chờ thanh toán (`PENDING_PAYMENT`), khu vực quét mã VietQR và thông tin chuyển khoản được ưu tiên hiển thị ngay đầu trang, giúp khách hàng thao tác quét và sao chép dễ dàng mà không bị che khuất hay phải cuộn quá sâu.

---

## 2. Bảng đối chiếu Hiện trạng (Before) vs. Thiết kế mới (After)

| Trang / Khu vực | Hiện trạng trước khi sửa (Before) | Thiết kế mới tinh chỉnh (After) | Quyết định Khung (Keep / Remove) |
|---|---|---|---|
| **Chi tiết đơn hàng** (`/account/orders/[id]`) | Bọc trong `AccountShell`, tiếp tục có outer card lớn bao quanh toàn bộ mã đơn + sản phẩm + thanh toán + bàn giao + bảo hành. Bên trong có 4 lớp viền lồng nhau. | **Open Header + Split Layout:**<br>• Header mở trực tiếp trên canvas (Breadcrumb, `#publicCode`, status badge, ngày tạo, kênh bán).<br>• Cột trái: Flat sections (Sản phẩm, 3-step pipeline tiến trình, tài liệu bàn giao P05, hướng dẫn & bảo hành).<br>• Cột phải: Sticky `AccountPaymentCard` duy nhất gom toàn bộ tổng tiền, QR VietQR, đếm ngược và cập nhật. | **REMOVE:** Outer wrapper card, nested grey boxes.<br>**KEEP:** Duy nhất 1 payment card bề mặt hành động nổi bật ở cột phải (desktop). |
| **Chi tiết thanh toán VietQR** (`/checkout/[token]`) | Toàn màn hình bị bọc trong một khối card khổng lồ `rounded-3xl border p-10`. Bên trong cột trái bọc thêm 1 card QR + 1 card timer; cột phải bọc thêm 1 card lớn chứa 3 box nhỏ cho số tiền, mã chuyển khoản và cảnh báo. | **Open Layout + 2-Column Split:**<br>• Header trang mở (Tiêu đề, breadcrumb, mã đơn hệ thống, status ping badge).<br>• Cột trái: Thẻ VietQR Card độc lập, sắc nét, có đồng hồ đếm ngược và link payOS.<br>• Cột phải: Flat Transfer Details với nút chép nhanh số tiền và nội dung, cảnh báo lưu ý tinh tế.<br>• Không còn bất kỳ outer card nào ôm trọn cả hai cột. | **REMOVE:** Giant outer card bọc 2 cột.<br>**KEEP:** Thẻ QR riêng biệt và thẻ thông tin chuyển khoản riêng biệt, độc lập. |
| **Xác nhận thanh toán** (`/checkout`) | Cột trái gồm 3 card lớn (`Sản phẩm đăng ký mua`, `Thông tin tài khoản`, `Phương thức thanh toán`), mỗi card lại chứa 2-3 khung viền xám lồng bên trong. | **Flat Sections + Split Layout:**<br>• Cột trái gồm các flat sections rõ ràng, các thông tin email/kênh giao dịch hiển thị phẳng, đối soát máy chủ hiển thị text kèm icon `ShieldCheck` thanh mảnh.<br>• Cột phải: Sticky summary card chứa tổng tiền và nút CTA `Tạo mã thanh toán VietQR`. | **REMOVE:** Inner grey nested boxes, double borders.<br>**KEEP:** Sticky Order Summary Card. |
| **Giỏ hàng** (`/cart`) | Danh sách sản phẩm bọc trong card lớn, phía dưới lại có 3 card riêng cho 3 cam kết bảo hành. | **Open Layout + Flat List:**<br>• Header mở có breadcrumb, tiêu đề, nút xóa giỏ hàng.<br>• Cột trái: Hàng sản phẩm phẳng với dải phân cách mảnh `divide-y divide-slate-100`, bộ đếm số lượng, tổng tiền dòng.<br>• Dải cam kết (Trust strip) phẳng, tích hợp ngang dưới danh sách thay vì 3 card rời rạc. | **REMOVE:** 3 floating guarantee cards.<br>**KEEP:** Bảng danh sách dòng sản phẩm và Sticky Summary card. |
| **Danh sách đơn hàng** (`/account/orders`) | Thanh lọc (filter toolbar) là một card viền dày, danh sách đơn hàng bên dưới là một card viền dày khác (hiệu ứng 2 card đè lên nhau). | **Open Toolbar + Flat Table List:**<br>• Thanh chuyển tab kênh và bộ lọc/tìm kiếm nằm phẳng trực tiếp trên canvas trang.<br>• Danh sách đơn hàng là bề mặt phẳng, mỗi đơn là một hàng (row) thanh lịch có trạng thái, mã đơn, giá tiền và nút chi tiết. | **REMOVE:** Outer card thừa quanh thanh công cụ lọc.<br>**KEEP:** Danh sách bảng đơn hàng đồng nhất. |
| **Sản phẩm đã mua** (`/account/purchases`) | Thanh lọc kênh và danh sách tài nguyên bản quyền bị chia thành 2 khối card riêng biệt chồng lên nhau. | **Open Toolbar + Flat Resource Table:**<br>• Thanh công cụ lọc nằm phẳng trên canvas.<br>• Bảng tài nguyên có dải phân cách, nút tải ZIP trực tiếp cho đơn `DELIVERED`. | **REMOVE:** Card thừa bọc bộ lọc.<br>**KEEP:** Bảng danh sách tài nguyên bản quyền. |
| **Cài đặt & Bảo mật** (`/account/settings`, `/account/security`) | Mỗi thông tin (Mã khách hàng, email, ngày tạo, phiên làm việc) bị bọc trong một khung xám bo tròn có viền bên trong card lớn. | **Flat Field Groups:**<br>• Danh sách thuộc tính hiển thị dạng các hàng ngang có divider `divide-y divide-slate-100`, nhãn chữ in hoa nhỏ thanh mảnh, giá trị rõ ràng, nút sao chép tinh tế. | **REMOVE:** Từng khung xám bo góc bao bọc mỗi field đơn lẻ. |
| **Chi tiết sản phẩm** (`/products/[slug]`) | Hộp giá (`Price Box`) là một card xám lồng bên trong card sản phẩm; mục Hướng dẫn & Bảo hành lồng các khối `rounded-xl bg-slate-50 border` bên trong. | **Flat Sections with Accent Dividers:**<br>• Giá sản phẩm hiển thị phẳng có đường kẻ mảnh ngăn cách.<br>• Hướng dẫn và bảo hành dùng border-l màu thương hiệu (`border-l-2 border-brand-500/40`), chữ dễ đọc, không đóng hộp xám. | **REMOVE:** Inner card giá và khung xám đóng hộp hướng dẫn.<br>**KEEP:** Layout chi tiết sản phẩm. |

---

## 3. Các nguyên tắc thiết kế đã áp dụng

1. **Hierarchy qua Typography & Spacing thay vì Border Overload:**
   - Sử dụng `font-sans`, heading `text-2xl sm:text-3xl font-bold tracking-tight text-slate-900` cho tiêu đề trang.
   - Nhãn thuộc tính dùng `text-[10px] sm:text-[11px] font-semibold text-slate-400 uppercase tracking-wider`.
   - Khoảng cách giữa các section: `24px–32px` trên Desktop, `16px–24px` trên Mobile.
2. **Bảo tồn nhận diện PhoStore & Dot Pattern:**
   - Giữ nguyên màu xanh thương hiệu (`brand-500/600/700`, `emerald-600/700`), nút bấm, icon Lucide và bo góc tiêu chuẩn `rounded-2xl`.
   - Giữ nguyên thiết kế **Product Card full-bleed thumbnail** (ảnh chạm mép viền trên và 2 bên).
   - Nền họa tiết Magic UI Dot Pattern được giữ tinh tế, radial mask giúp không gian nội dung luôn thoáng đãng.
3. **Bảo đảm toàn vẹn Nghiệp vụ & Dữ liệu thật:**
   - Toàn bộ kết nối API Fastify V1, Supabase Auth session, CSRF token, dữ liệu đơn hàng và payOS giữ nguyên vẹn 100%.
   - Không can thiệp Admin Dashboard (`/admin/*`) hoặc logic backend.


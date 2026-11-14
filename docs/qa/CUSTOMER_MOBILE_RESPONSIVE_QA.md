# PhoStore Customer Website: Mobile-First Responsive QA & Fix Report

**Môi trường:** Production-Ready Next.js 14 App Router  
**Nhánh Git:** `gemini/ui` (Tuyệt đối tuân thủ guardrail: không commit/push lên `main`)  
**Ngày thực hiện:** 14/11/2026  
**Vai trò:** Senior Frontend Engineer + Mobile UX QA  

---

## 1. Mục tiêu & Phạm vi (Scope & Objectives)

Tiến hành kiểm thử thực tế (Automated Mobile Responsive Browser QA), phát hiện và khắc phục triệt để các lỗi responsive trên toàn bộ giao diện khách hàng (**Customer Website**) của PhoStore:
- **Nguyên tắc cốt lõi:** Mobile-First. Không vỡ layout, không tràn ngang (`scrollWidth === innerWidth`), không che khuất nội dung, đảm bảo kích thước vùng chạm cảm ứng (touch targets $\ge 40\text{px}$) và tối ưu khả năng đọc trên mọi kích thước màn hình.
- **Ranh giới:**
  - Chỉ can thiệp UI/UX customer trong `apps/admin/src/**` (Storefront, Catalog, Cart, Checkout, Account, Customer Orders, Auth).
  - Không sửa Admin Backoffice (`/admin/*`), Core API, cơ sở dữ liệu PostgreSQL, Worker, Bot, Payment logic hay API contracts.
  - Không dùng thủ thuật gian lận CSS như `overflow-x: hidden` trên `<body>` hay `<html>`.
  - Không dùng dữ liệu mock/demo giả mạo; sử dụng dữ liệu thực tế từ database/API server đang chạy.

---

## 2. Ma trận Viewports kiểm thử (8 Viewports)

Hệ thống được kiểm thử thực tế bằng Playwright Chromium headless với độ phân giải và tỉ lệ pixel chuẩn:

| Tên thiết bị mô phỏng | Độ rộng (px) | Chiều cao (px) | Tỉ lệ (DPR) | Loại thiết bị |
| :--- | :---: | :---: | :---: | :--- |
| **iPhone-SE-320** | **320** | 568 | 2.0 | Mobile màn hình hẹp nhất (iPhone SE Gen 1) |
| **Android-360** | **360** | 800 | 2.0 | Android phổ thông (Samsung Galaxy A/M series) |
| **iPhone-12mini-375** | **375** | 812 | 3.0 | Mobile tiêu chuẩn nhỏ (iPhone 12/13 Mini, iPhone X) |
| **iPhone-14-390** | **390** | 844 | 3.0 | Mobile tiêu chuẩn hiện đại (iPhone 12/13/14/15) |
| **iPhone-15ProMax-430** | **430** | 932 | 3.0 | Mobile màn hình lớn (iPhone 14/15 Pro Max, Plus) |
| **iPad-Mini-768** | **768** | 1024 | 2.0 | Tablet chiều dọc (iPad Mini, iPad Portrait) |
| **iPad-Landscape-1024** | **1024** | 768 | 2.0 | Tablet chiều ngang / Laptop nhỏ |
| **MacBook-1440** | **1440** | 900 | 2.0 | Desktop màn hình tiêu chuẩn |

---

## 3. Khảo sát Routes Customer Storefront

Các routes thuộc phân hệ khách hàng đã được khảo sát và quét tự động:
1. `/` — Trang chủ Storefront (Hero, Category Pills, Featured Products, Benefits, Footer).
2. `/products` — Danh mục sản phẩm (Search input, Category filter pills, Grid sản phẩm, Pagination).
3. `/products/[slug]` — Chi tiết sản phẩm (Thumbnail full-bleed, Giá, Badge tồn kho, Nút thêm vào giỏ, Mô tả chi tiết kèm URL dài/hướng dẫn sử dụng/bảo hành, SKU/Product ID, Nút chia sẻ).
4. `/cart` — Giỏ hàng (Trạng thái rỗng & trạng thái có sản phẩm, bộ đếm số lượng, tổng tiền, nút chuyển sang thanh toán).
5. `/checkout` & `/checkout/[token]` — Thanh toán đơn hàng (Tóm tắt đơn, thông tin nhận hàng, QR payOS / cổng thanh toán).
6. `/customer/orders/open` & `/customer/orders/[publicCode]` — Tra cứu đơn hàng nhanh cho khách vãng lai.
7. `/account/orders` & `/account/orders/[id]` — Lịch sử đơn hàng có xác thực, Channel Filter Tabs (Tất cả kênh / Website / Telegram Bot), chi tiết tiến trình đơn hàng.
8. `/account/purchases` — Sản phẩm đã mua (Mã bản quyền, link tải công cụ, hướng dẫn kích hoạt, Channel Filter Tabs).
9. `/login`, `/register`, `/forgot-password`, `/reset-password` — Luồng xác thực tài khoản khách hàng (Form thẻ card căn giữa, các liên kết phụ).

---

## 4. Bảng phân loại & Khắc phục lỗi (Defect Matrix: P0 / P1 / P2)

| Mức độ | Route ảnh hưởng | Viewport | Mô tả lỗi | Nguyên nhân gốc rễ | File đã sửa | Giải pháp kỹ thuật |
| :---: | :--- | :--- | :--- | :--- | :--- | :--- |
| **P0** | `/products/[slug]` | 320px – 430px | Tràn ngang nghiêm trọng: Chiều rộng tài liệu lên tới **533px** trên màn hình 320px (vượt 213px). | Nội dung mô tả sản phẩm số chứa các đường dẫn Google Drive / URL dài liên tục không có dấu cách; class `whitespace-pre-line` không tự động ngắt các chuỗi dài không ngắt quãng. | `apps/admin/src/app/products/[slug]/page.tsx` | - Thêm `break-words [overflow-wrap:anywhere]` vào vùng mô tả, hướng dẫn cài đặt và chính sách bảo hành.<br>- Thêm `break-all` cho SKU và ID sản phẩm.<br>- Tối ưu padding mobile từ `p-6` thành `p-4 sm:p-6 lg:p-10`. |
| **P1** | `/account/orders`<br>`/account/purchases` | 320px, 360px | Cụm Channel Filter Tabs ("Tất cả kênh", "Website", "Telegram Bot") gồm 3 nút ngang tràn ra ngoài khung viền trên màn hình hẹp (tổng chiều rộng ~310px > 272px khả dụng). | Container flex row không cho phép cuộn ngang và không có cơ chế co giãn cho màn hình hẹp. | `apps/admin/src/app/account/orders/page.tsx`<br>`apps/admin/src/app/account/purchases/page.tsx` | - Bổ sung container cuộn mềm: `max-w-full overflow-x-auto scrollbar-none`.<br>- Tinh chỉnh padding thẻ bọc trên mobile: `p-4 sm:p-6`. |
| **P1** | Toàn bộ trang (Header) | Màn hình thấp / Landscape (< 600px) | Menu ngăn kéo di động (Mobile Navigation Drawer) khi mở trên màn hình thấp hoặc xoay ngang bị tràn ra khỏi màn hình; người dùng không thể cuộn tới mục Đăng xuất hoặc Đã mua. | Khối Drawer không có giới hạn chiều cao tối đa (`max-h`) và thiếu cơ chế cuộn nội dung độc lập. | `apps/admin/src/components/customer-auth/customer-header.tsx` | - Thiết lập: `max-h-[calc(100dvh-4rem)] overflow-y-auto overscroll-contain shadow-lg`.<br>- Chuẩn hóa vùng chạm nút Giỏ hàng và Hamburger thành `h-10 w-10 flex items-center justify-center` ($\ge 40\text{px}$). |
| **P1** | `/account/orders/[id]` | 320px, 360px | Thanh Breadcrumb ("Trang chủ / Đơn hàng...") va chạm đè lên nút "Đến Sản phẩm đã mua"; mã đơn hàng dài làm nở khung. | Sử dụng `flex justify-between items-center` cố định dạng hàng ngang trên mobile. | `apps/admin/src/app/account/orders/[id]/page.tsx` | - Chuyển sang dạng cột linh hoạt: `flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2`.<br>- Thêm `flex-wrap break-all` cho tiêu đề chứa mã đơn hàng. |
| **P2** | Footer (Toàn Storefront) | 320px | Các đường link chính sách, điều khoản dịch vụ ở chân trang có nguy cơ ép sát nhau hoặc gãy dòng không đều. | Thiếu `flex-wrap` và khoảng cách co giãn `gap-3 sm:gap-4`. | `apps/admin/src/components/storefront/storefront-footer.tsx` | - Cập nhật cụm link: `flex flex-wrap justify-center sm:justify-end items-center gap-3 sm:gap-4`. |
| **P2** | `/account/*` (Account Shell) | 320px – 430px | Thanh chuyển tab tài khoản ("Đơn hàng", "Đã mua", "Cài đặt") hiển thị thanh cuộn xám mặc định gây mất thẩm mỹ trên một số trình duyệt. | Thiếu class ẩn thanh cuộn chuẩn. | `apps/admin/src/components/customer-auth/account-shell.tsx` | - Bổ sung `scrollbar-none` vào container danh sách tab. |

---

## 5. Ma trận kết quả kiểm thử sau sửa lỗi (Post-Fix Test Matrix)

### 5.1. Kiểm thử tràn ngang trên 8 Viewports x 8 Routes Cơ sở (64/64 PASS)

*Điều kiện kiểm tra: `document.documentElement.scrollWidth <= window.innerWidth`*

| Route | 320x568 (SE) | 360x800 (Andr) | 375x812 (Mini) | 390x844 (iP14) | 430x932 (ProMax) | 768x1024 (iPad) | 1024x768 (TabL) | 1440x900 (Desk) | Kết luận |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `/` (Trang chủ) | PASS (320px) | PASS (360px) | PASS (375px) | PASS (390px) | PASS (430px) | PASS (768px) | PASS (1024px) | PASS (1440px) | **100% PASS** |
| `/products` | PASS (320px) | PASS (360px) | PASS (375px) | PASS (390px) | PASS (430px) | PASS (768px) | PASS (1024px) | PASS (1440px) | **100% PASS** |
| `/cart` (Giỏ hàng) | PASS (320px) | PASS (360px) | PASS (375px) | PASS (390px) | PASS (430px) | PASS (768px) | PASS (1024px) | PASS (1440px) | **100% PASS** |
| `/checkout` | PASS (320px) | PASS (360px) | PASS (375px) | PASS (390px) | PASS (430px) | PASS (768px) | PASS (1024px) | PASS (1440px) | **100% PASS** |
| `/customer/orders/open` | PASS (320px) | PASS (360px) | PASS (375px) | PASS (390px) | PASS (430px) | PASS (768px) | PASS (1024px) | PASS (1440px) | **100% PASS** |
| `/login` | PASS (320px) | PASS (360px) | PASS (375px) | PASS (390px) | PASS (430px) | PASS (768px) | PASS (1024px) | PASS (1440px) | **100% PASS** |
| `/register` | PASS (320px) | PASS (360px) | PASS (375px) | PASS (390px) | PASS (430px) | PASS (768px) | PASS (1024px) | PASS (1440px) | **100% PASS** |
| `/forgot-password` | PASS (320px) | PASS (360px) | PASS (375px) | PASS (390px) | PASS (430px) | PASS (768px) | PASS (1024px) | PASS (1440px) | **100% PASS** |

### 5.2. Kiểm thử tương tác sâu & Dữ liệu phức tạp (Interactive QA)

Đã kiểm thử kịch bản thực tế với dữ liệu sản phẩm có mô tả dài, URL Google Drive và thao tác người dùng:

| Kịch bản kiểm thử | Viewport kiểm tra | Kết quả trước sửa | Kết quả sau sửa | Trạng thái |
| :--- | :--- | :---: | :---: | :---: |
| **Chi tiết sản phẩm** (`/products/[slug]` có URL Drive dài & SKU) | 320x568 (iPhone SE) | Tràn ngang 533px (Lỗi P0) | **320px / 320px** | **PASS ✅** |
| **Chi tiết sản phẩm** (`/products/[slug]`) | 360x800 (Android) | Tràn ngang 533px (Lỗi P0) | **360px / 360px** | **PASS ✅** |
| **Chi tiết sản phẩm** (`/products/[slug]`) | 375x812 (iPhone Mini) | Tràn ngang 533px (Lỗi P0) | **375px / 375px** | **PASS ✅** |
| **Chi tiết sản phẩm** (`/products/[slug]`) | 390x844 (iPhone 14) | Tràn ngang 533px (Lỗi P0) | **390px / 390px** | **PASS ✅** |
| **Chi tiết sản phẩm** (`/products/[slug]`) | 430x932 (iPhone Pro Max) | Tràn ngang 533px (Lỗi P0) | **430px / 430px** | **PASS ✅** |
| **Chi tiết sản phẩm** (`/products/[slug]`) | 768x1024, 1024x768, 1440x900 | Bình thường | **Không tràn ngang** | **PASS ✅** |
| **Mở Menu Drawer Header** (Click Hamburger icon) | 320x568 (iPhone SE) | Bị cắt nút Đăng xuất khi cuộn | **320px / 320px, cuộn mượt** | **PASS ✅** |
| **Thêm vào giỏ & Xem Giỏ hàng có sản phẩm** | 320x568 (iPhone SE) | Không có khoảng đệm, dễ chạm nhầm | **320px / 320px, touch targets $\ge 40\text{px}$** | **PASS ✅** |
| **Thêm vào giỏ & Xem Giỏ hàng có sản phẩm** | 375x812 (iPhone Mini) | Bình thường | **375px / 375px, bố cục cân đối** | **PASS ✅** |

---

## 6. Minh chứng kiểm thử (QA Evidence Artifacts)

Toàn bộ ảnh chụp màn hình kiểm thử và kết quả đo đạc đã được lưu trữ trong thư mục artifacts:
- **Ảnh kiểm thử tĩnh 8 Viewports x 8 Routes:** Lưu tại `.qa-artifacts/responsive-qa/` (64 files ảnh PNG + `results.json`).
- **Ảnh kiểm thử tương tác thực tế:** Lưu tại `.qa-artifacts/interactions-qa/`:
  - `iPhone-SE-320_product_detail.png` (Chi tiết sản phẩm trên 320px sau khi fix wrap URL)
  - `320px_mobile_drawer_open.png` (Menu Drawer trên 320px với đầy đủ các mục điều hướng và Đăng xuất)
  - `320px_cart_populated.png` (Giỏ hàng có sản phẩm trên 320px)
  - `375px_cart_populated.png` (Giỏ hàng có sản phẩm trên 375px)

---

## 7. Kết quả xác minh chất lượng mã nguồn (Verification Gates)

| Lệnh kiểm tra | Kết quả | Chi tiết |
| :--- | :---: | :--- |
| `pnpm --filter @sumistore/admin typecheck` | **PASS** | 0 TypeScript errors |
| `pnpm --filter @sumistore/admin lint` | **PASS** | 0 warnings, 0 errors |
| `pnpm --filter @sumistore/admin test` | **PASS** | **87 / 87 tests passed** (100%) |
| `pnpm --filter @sumistore/admin build` | **PASS** | 37/37 static & dynamic routes compiled successfully |

---

## 8. Tóm tắt các tệp thay đổi

1. `apps/admin/src/app/products/[slug]/page.tsx`:
   - Bổ sung `break-words [overflow-wrap:anywhere]` cho mô tả, hướng dẫn và điều khoản bảo hành.
   - Bổ sung `break-all` cho mã SKU và Product ID.
   - Điều chỉnh padding container trên mobile: `p-4 sm:p-6 lg:p-10`.
2. `apps/admin/src/components/customer-auth/customer-header.tsx`:
   - Giới hạn chiều cao và cho phép cuộn mềm trong mobile drawer: `max-h-[calc(100dvh-4rem)] overflow-y-auto overscroll-contain`.
   - Chuẩn hóa touch target cho nút Cart và Hamburger thành `h-10 w-10 flex items-center justify-center`.
3. `apps/admin/src/app/account/orders/page.tsx` & `account/purchases/page.tsx`:
   - Bổ sung container cuộn ngang chống tràn `max-w-full overflow-x-auto scrollbar-none` cho Channel Filter tabs.
   - Tối ưu padding card thành `p-4 sm:p-6`.
4. `apps/admin/src/app/account/orders/[id]/page.tsx`:
   - Đổi flex container của breadcrumb thành `flex flex-col sm:flex-row gap-2`.
   - Thêm `flex-wrap break-all` cho tiêu đề mã đơn hàng.
5. `apps/admin/src/components/storefront/storefront-footer.tsx`:
   - Thêm `flex-wrap` và tối ưu `gap` cho danh sách link ở chân trang.
6. `apps/admin/src/components/customer-auth/account-shell.tsx`:
   - Bổ sung `scrollbar-none` cho thanh navigation tabs tài khoản.

# P18 Route Audit & Inventory: SumiStore Admin

**Ngày thực hiện:** 09/11/2026  
**Mục tiêu:** Rà soát toàn bộ route, component, token và đánh giá bất nhất trước khi refactor theo UI UX Pro Max.  
**Phạm vi:** `apps/admin` (Next.js 14 App Router, Tailwind CSS 3.4, React 18, Recharts, Lucide Icons).

---

## 1. Danh sách Route Thực tế (Source of Truth)

Duyệt trực tiếp từ `apps/admin/src/app/**/page.tsx`:

| STT | Route Path | File Implementation | Vai trò nghiệp vụ | Layout & Shell |
|---|---|---|---|---|
| 1 | `/` | `apps/admin/src/app/page.tsx` | Dashboard Overview (KPI hôm nay, cảnh báo vận hành, biểu đồ doanh thu theo giờ, đơn hàng mới nhất) | `AdminShell` |
| 2 | `/dashboard` | `apps/admin/src/app/dashboard/page.tsx` | Alias chuyển hướng/render của `/` (`export { default } from '../page'`) | `AdminShell` |
| 3 | `/products` | `apps/admin/src/app/products/page.tsx` | Danh mục sản phẩm, bộ lọc danh mục/trạng thái/tồn kho nguồn, cập nhật giá bán (Drawer), đồng bộ catalog | `AdminShell` |
| 4 | `/orders` | `apps/admin/src/app/orders/page.tsx` | Quản lý toàn bộ đơn hàng (Tab 1) & Xử lý bất thường / Hoàn tiền P16-P17 (Tab 2: Resolutions) | `AdminShell` |
| 5 | `/payments` | `apps/admin/src/app/payments/page.tsx` | Giao dịch thanh toán payOS, đối soát thanh toán (Reconciliation Tab), chi tiết giao dịch (Drawer) | `AdminShell` |
| 6 | `/fulfillment` | `apps/admin/src/app/fulfillment/page.tsx` | Tiến trình mua hàng nhà cung cấp và giao mã ZIP/đơn hàng, xử lý lỗi mua/giao, đối soát đơn | `AdminShell` |
| 7 | `/customers` | `apps/admin/src/app/customers/page.tsx` | Danh sách khách hàng Telegram, chi tiêu thực tế, số đơn, bảo mật PII (Masked ID), lịch sử mua | `AdminShell` |
| 8 | `/wallet` | `apps/admin/src/app/wallet/page.tsx` | Quản lý số dư Ví đối tác SumiStore, cảnh báo số dư thấp, làm mới số dư snapshot | `AdminShell` |
| 9 | `/settings` | `apps/admin/src/app/settings/page.tsx` | Tham số hệ thống (bảo trì bán hàng, chu kỳ đồng bộ danh mục) & Chuyển tiếp tab Bot Content | `AdminShell` |
| 10 | `/settings/bot-content` | `apps/admin/src/app/settings/bot-content/page.tsx` | Quản trị tin nhắn và lệnh Bot Telegram (preview Telegram modal, reset default dialog) | `AdminShell` |
| 11 | `/login` | `apps/admin/src/app/login/page.tsx` | Đăng nhập quản trị viên (HttpOnly cookie, rate-limiting, xác thực vai trò OWNER/ADMIN) | Không dùng AdminShell |
| 12 | `/customer/orders/[publicCode]` | `apps/admin/src/app/customer/orders/[publicCode]/page.tsx` | Trang tra cứu đơn hàng dành cho khách (Public Customer UI, tách biệt khỏi Admin) | `CustomerLayout` |
| 13 | `/customer/orders/open` | `apps/admin/src/app/customer/orders/open/page.tsx` | Trang giải mã token/mở đơn cho khách từ bot Telegram | `CustomerLayout` |

---

## 2. Kiểm kê Shared Components & Tokens Hiện Tại

### 2.1 Shared Components (`apps/admin/src/components/`)
- **Shell & Nav:** `AdminShell.tsx`, `AdminSidebar.tsx`, `AdminHeader.tsx`, `RouteProviders.tsx`, `Portal.tsx`
- **KPI & Charts:** `KpiCard.tsx`, `RevenueChart.tsx`, `RevenueTimeline.tsx`, `WalletBalanceCard.tsx`
- **Tables & Lists:** `OrdersTable.tsx`, `OrderResolutionsTable.tsx`
- **Drawers & Modals:**
  - `OrderDetailDrawer.tsx`
  - `OrderResolutionDrawer.tsx` (P16/P17 Refund & Resolution workflow)
  - `PaymentDetailDrawer.tsx`
  - `FulfillmentDetailDrawer.tsx`
  - `CustomerDetailDrawer.tsx`
  - `ProductPriceDrawer.tsx`
  - `components/bot-content/BotPreviewModal.tsx`
  - `components/bot-content/BotResetDialog.tsx`
- **Status Badges (`StatusBadge.tsx`):**
  - `OrderStatusBadge`, `ProductStatusBadge`, `BotHealthBadge`, `PaymentStatusBadge`
  - `PurchaseStatusBadge`, `DeliveryStatusBadge`, `SupplierStockBadge`, `PaidUndeliveredBadge`
  - `ResolutionStatusBadge`, `OverdueBadge`, `RefundStatusBadge`, `ComplianceBadge`
- **Feedback & States:** `EmptyState.tsx`, `ErrorState.tsx`, `LoadingSkeleton.tsx`
- **Bot Content Modules:** `BotContentManager.tsx`, `BotMessagesSection.tsx`, `BotCommandsSection.tsx`, `BotSyncCard.tsx`

### 2.2 Tokens & CSS Variables
- **Color tokens:**
  - `brand`: 50 đến 950 (Brand primary: `#35977D` / `brand-500`)
  - `surface`: `bg: #F9FAF9`, `card: #FFFFFF`, `border: #E5E7EB`, `hover: #F3F4F6`, `subtle: #F8FAFC`
  - Semantic CSS vars trong `globals.css`: `--primary: #35977D`, `--background: #F9FAF9`, `--foreground: #0F172A`, `--card: #FFFFFF`, `--border: #E5E7EB`, `--muted: #64748B`, `--muted-background: #F1F5F9`
- **Typography:** Be Vietnam Pro (`var(--font-be-vietnam-pro)`) với font weights 400, 500, 600, 700.
- **Radius:** `rounded-xl` (12px), `rounded-2xl` (16px), `rounded-full` (9999px).
- **Shadows:** `subtle` (0 1px 3px 0 rgba(0,0,0,0.04)), `card`, `elevated`.

---

## 3. Đánh giá Bất nhất & Vấn đề Cần Khắc phục

| Khu vực | Hiện trạng bất nhất | Tác động UX / Nghiệp vụ | Độ ưu tiên | Giải pháp dự kiến |
|---|---|---|---|---|
| **App Shell & Header** | - Header breadcrumbs dùng font xám mờ nhạt, h1 bị ép trong breadcrumb text.<br>- Search bar ẩn trên mobile (<768px), không có nút tìm kiếm nhanh thay thế.<br>- Sidebar có banner "SumiStore Bot - Cấu hình" ở footer bị thừa chữ và lặp lại link `/settings`. | Mobile khó tìm đơn; navigation hierarchy chưa nổi bật; footer sidebar rối mắt. | **P1 (Cao)** | Refactor `AdminHeader` với breadcrumb rõ ràng, thêm modal/drawer tìm kiếm trên mobile; làm gọn sidebar footer. |
| **Page Header & Actions** | - Một số trang (`/products`, `/settings/bot-content`) tự dựng header riêng to bản trong body, trong khi các trang khác (`/orders`, `/payments`, `/wallet`) lại bắt đầu ngay vào toolbar/card.<br>- Nút "Làm mới" (Refresh) có kích thước, padding và icon khác nhau giữa các trang. | Trải nghiệm nhảy layout khi chuyển route; thiếu cấu trúc PageHeader chuẩn mực enterprise SaaS. | **P1 (Cao)** | Tạo shared pattern `PageHeader` chuẩn: Title, Subtitle, Status/Badge, Action Toolbar. |
| **Data Tables & Density** | - `OrdersTable` có mobile card view tốt nhưng bảng desktop hơi thưa.<br>- Bảng `/payments`, `/fulfillment`, `/customers`, `/products` có padding cell (`py-3.5 px-4` vs `py-3 px-3`), style thead và phân trang khác nhau.<br>- Số tiền và mã đơn chưa dùng đồng nhất `font-mono tabular-nums`. | Tốn diện tích cuộn trên màn hình desktop 1440/1024px; mobile card view chưa nhất quán giữa các trang. | **P1 (Cao)** | Chuẩn hóa table density theo khuyến nghị UI UX Pro Max (density 8/10): `py-2.5 px-3.5`, `font-mono tabular-nums` cho số tiền/mã đơn, padding/radius chuẩn. |
| **Filter Toolbar & Tabs** | - `/orders` dùng filter pills kiểu dark (`bg-slate-900 text-white`).<br>- `/products` dùng tabs kiểu border badge.<br>- `/payments` dùng tabs underline/segment.<br>- Search input có chiều cao và padding khác nhau (`py-1.5` vs `py-2`). | Thiếu tính nhất quán thị giác giữa các route danh sách. | **P2 (Trung bình)** | Đồng bộ style FilterBar: Tabs/Pills chuẩn, Search input với icon kẹp chuẩn, đồng nhất height 36px (`h-9`). |
| **Drawers & Modals** | - 6 Drawers (`OrderDetail`, `OrderResolution`, `PaymentDetail`, `FulfillmentDetail`, `CustomerDetail`, `ProductPrice`) có độ rộng khác nhau (`max-w-lg`, `max-w-xl`, `max-w-2xl`).<br>- Header drawer, nút đóng (X), divider và footer action buttons có padding khác nhau. | Cảm giác giao diện rời rạc khi mở các loại chi tiết khác nhau. | **P2 (Trung bình)** | Chuẩn hóa Drawer container: Header chuẩn với title/badge/close, content scrollable, footer sticky actions, max-width chuẩn theo nhu cầu. |
| **Chữ thừa & Technical Jargon** | - Box "Cách tính: Doanh thu tính trên đơn tạo hôm nay và đã thanh toán..." trên Dashboard quá dài dòng.<br>- Một số nhãn hiển thị ghi chú kỹ thuật không cần thiết cho vận hành viên hàng ngày. | Rối mắt, giảm tốc độ xử lý đơn hàng của Admin. | **P2 (Trung bình)** | Tối giản chữ thừa: rút gọn tooltip/helper text thành thông điệp súc tích, giữ nguyên các cảnh báo bảo mật và thông tin tài chính bắt buộc. |
| **Loading Skeletons & Layout Shift** | - Một số skeleton cards và table rows có kích thước không khớp chính xác với nội dung thật, gây giật layout nhẹ khi dữ liệu về. | Giảm độ mượt mà khi tương tác (vi phạm UX rule Content Jumping). | **P2 (Trung bình)** | Điều chỉnh height/aspect ratio trong `LoadingSkeleton.tsx` để khớp 1:1 với kích thước card/table thực tế. |
| **P17 Refund & Resolutions State** | - Drawer hoàn tiền cần phân biệt rạch ròi 3 tầng: `Yêu cầu hoàn tiền` -> `Đang xác minh/Lưu chứng từ` -> `Đã hoàn tiền`.<br>- Nút hoàn tiền chỉ hiển thị khi có chứng từ hợp lệ và quyền OWNER. | Bảo vệ an toàn dòng tiền, tránh nhầm lẫn nghiệp vụ. | **P0 (Tối quan trọng)** | Kiểm tra và giữ nguyên 100% logic backend verification, tinh chỉnh UI rõ ràng trực quan. |
| **Responsive (390px - 1440px)** | - Màn hình hẹp 390px (iPhone 12/14/15) có nguy cơ tràn ngang ở các bảng dữ liệu nếu thẻ table không có overflow wrapper hoặc card mode.<br>- Các nút action trên mobile toolbar bị co cụm hoặc rớt dòng xấu. | Khó thao tác vận hành trên thiết bị di động. | **P1 (Cao)** | Tối ưu hóa mobile view: Responsive table-to-card, flex-wrap an toàn, touch target >= 44px. |

---

## 4. Kế hoạch Refactor theo Nhóm Route

1. **Nhóm 0: Tokens & Design System Core**  
   - Cập nhật tokens Tailwind / CSS variables chuẩn hóa theo MASTER.md và bản sắc SumiStore (`#35977D`).
   - Tạo các shared primitive patterns: `PageHeader`, `FilterToolbar`, `DataPagination`.
   - Tối ưu `StatusBadge.tsx`, `KpiCard.tsx`, `EmptyState.tsx`, `ErrorState.tsx`, `LoadingSkeleton.tsx`.
2. **Nhóm 1: App Shell & Navigation**  
   - Refactor `AdminShell.tsx`, `AdminSidebar.tsx`, `AdminHeader.tsx`.
   - Bổ sung breadcrumbs sạch, mobile quick search modal/drawer, làm gọn sidebar footer.
3. **Nhóm 2: Dashboard Overview (`/` & `/dashboard`)**  
   - KPI cards, cảnh báo vận hành, biểu đồ doanh thu `RevenueTimeline` & `RevenueChart` (không demo data), bảng đơn mới nhất.
4. **Nhóm 3: Danh sách & Quản lý Đơn hàng (`/orders`)**  
   - Orders Table + Filters, Resolutions Table + Filters (P16/P17), `OrderDetailDrawer.tsx`, `OrderResolutionDrawer.tsx`.
5. **Nhóm 4: Sản phẩm & Giá bán (`/products`)**  
   - KPI catalog, bộ lọc danh mục/tồn kho nguồn, table sản phẩm, `ProductPriceDrawer.tsx`.
6. **Nhóm 5: Thanh toán & Vận hành (`/payments`, `/fulfillment`, `/wallet`)**  
   - Tab đối soát thanh toán, `PaymentDetailDrawer.tsx`, bảng vận hành mua-giao, `FulfillmentDetailDrawer.tsx`, `WalletBalanceCard.tsx`.
7. **Nhóm 6: Khách hàng & Cài đặt (`/customers`, `/settings`, `/settings/bot-content`)**  
   - Khách hàng Telegram (PII redacted), `CustomerDetailDrawer.tsx`, cấu hình hệ thống & bot content manager.
8. **Nhóm 7: QA Browser thực tế & Regression**  
   - Chạy browser thật (Playwright headless Chromium) trên desktop 1440px và mobile 390px, chụp ảnh kiểm chứng, kiểm tra console/network, chạy lint/typecheck/build.


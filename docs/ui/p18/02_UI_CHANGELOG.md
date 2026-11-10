# P18 UI Changelog — SumiStore Admin Unified UI/UX

## Tổng quan
Quá trình refactor P18 đã thống nhất toàn bộ hệ thống giao diện `apps/admin` (Next.js 14 App Router, Tailwind CSS 3.4, shadcn/shared components) sang phong cách **Clean Modern Enterprise SaaS** chuẩn UI UX Pro Max. Toàn bộ typography, màu sắc semantic, density, table, card, dialog, drawer và form input đều tuân thủ chặt chẽ design tokens SumiStore (`#35977D` primary, Slate neutrals, WCAG AA, Be Vietnam Pro font, tabular-nums).

---

## Danh mục thay đổi chi tiết theo File & Component

### 1. Shared Components
- **`apps/admin/src/components/PageHeader.tsx`** *(Mới)*:
  - Tạo component chuẩn cho toàn bộ trang Admin: Breadcrumbs động, Tiêu đề trang (Heading 1/2), Mô tả phụ ngắn gọn, Status Badge ngữ cảnh, Action Toolbar (nút Làm mới, Đồng bộ, Thêm mới).
  - Tự động responsive: căn ngang trên Desktop, xếp tầng trên Mobile không gây tràn.
- **`apps/admin/src/components/AdminSidebar.tsx`**:
  - Thống nhất active state sang semantic token: `bg-brand-50 text-brand-900 border-brand-200/60 font-semibold`.
  - Thay thế indicator trạng thái cứng nhắc bằng live status dot tinh tế (`w-2 h-2 rounded-full bg-emerald-500 animate-pulse`).
  - Loại bỏ khối thông tin cấu hình trùng lặp ở chân Sidebar làm rối mắt.
- **`apps/admin/src/components/AdminHeader.tsx`**:
  - Đồng bộ chiều cao chuẩn `h-14`, đường viền `border-slate-200`.
  - Tích hợp Breadcrumbs tinh gọn phản ánh route hiện tại.
  - Tối ưu Mobile search overlay: bấm nút kính lúp trượt mở input tìm kiếm toàn diện, tự đóng khi click ra ngoài hoặc bấm Escape.
  - Tăng độ tương phản focus rings cho người dùng điều hướng bàn phím (WCAG 2.4.7).
- **`apps/admin/src/components/StatusBadge.tsx`**:
  - Chuẩn hóa typography và spacing cho tất cả 11 loại badge trạng thái nghiệp vụ:
    `shrink-0 whitespace-nowrap px-2.5 py-0.5 text-[11px] font-semibold rounded-full border`.
  - Bảo toàn 100% ngữ nghĩa kinh doanh:
    - `PAID` tách biệt hoàn toàn với `DELIVERED`.
    - `RECONCILING` tách biệt hoàn toàn với `OUT_OF_STOCK` (Cảnh báo đối soát, cấm mua lại tự động).
    - `UNKNOWN` hiển thị "Chưa xác minh", không đoán mò thành công hay thất bại.
    - `stale` hiển thị "Dữ liệu cũ · Cần kiểm tra".
- **`apps/admin/src/components/KpiCard.tsx`**:
  - Chuẩn hóa padding `p-4 sm:p-5`, bo góc `rounded-xl border border-slate-200 shadow-xs`.
  - Áp dụng `font-mono tabular-nums` cho số liệu tài chính và số lượng, ngăn nhảy layout khi update số liệu realtime.
- **`apps/admin/src/components/RevenueTimeline.tsx`**:
  - Làm gọn tiêu đề phụ, đưa select chu kỳ về chiều cao chuẩn `h-8` với font-medium.
  - Loại bỏ các gradient viền gây phân tâm thị giác.
- **`apps/admin/src/components/OrdersTable.tsx`**:
  - Thống nhất density bảng 8/10: padding cell `py-2.5 px-3.5`, chiều cao control `h-9`.
  - Search input debounced, filter pills có focus ring thương hiệu rõ ràng.
- **`apps/admin/src/components/OrderResolutionsTable.tsx`**:
  - Chuẩn hóa bảng xử lý đối soát và hoàn tiền (P17): cell `py-2.5 px-3.5`, `font-mono tabular-nums` cho mã đơn, số tiền và thời hạn SLA.
- **`apps/admin/src/components/LoginForm.tsx`**:
  - Loại bỏ 3 lớp glow ambient quá khổ và các lưới matrix thừa thãi (Clean Enterprise SaaS).
  - Tinh chỉnh form card: bo góc `rounded-2xl border border-slate-200 shadow-xs`.
  - **Sửa lỗi Input Height**: Thay thế class không hợp lệ trong Tailwind `h-9.5` (khiến ô input bị co rút chiều dọc) bằng chiều cao chuẩn doanh nghiệp `h-10` (40px) cùng `text-sm`, đồng bộ 100% với chiều cao nút "Đăng nhập hệ thống" (`h-10`).
  - Modal "Cần trợ giúp?" đóng mở accessible với phím Escape và backdrop click.

---

### 2. Quản lý Nội dung Bot Telegram
- **`apps/admin/src/components/bot-content/BotContentManager.tsx`**:
  - Sửa lỗi runtime tiềm ẩn: thêm safe array fallback `(botContent?.fields || [])` và `(contentData.fields || [])`.
  - Đồng bộ thẻ tab con và nút lưu/khôi phục phiên bản.
- **`apps/admin/src/components/bot-content/BotCommandsSection.tsx`**:
  - Thêm safe filter fallback `(fields || []).filter(...)`.
  - Bo góc card `rounded-xl border border-slate-200 shadow-xs`.
- **`apps/admin/src/components/bot-content/BotMessagesSection.tsx`**:
  - Thêm safe filter fallback `(fields || []).filter(...)`.
  - Đồng bộ ô tìm kiếm và bộ lọc danh mục sang chiều cao `h-9`.

---

### 3. Từng Route Admin Cụ thể
- **`apps/admin/src/app/page.tsx` (Dashboard Overview)**:
  - Thay thế header cũ bằng `PageHeader` (title "Tổng quan Vận hành", subtitle xúc tích).
  - Rút gọn khối giải thích công thức tính dài 2 đoạn thành 1 ghi chú tinh gọn 1 dòng.
- **`apps/admin/src/app/orders/page.tsx` (Đơn hàng & Xử lý Khiếu nại P17)**:
  - Tích hợp `PageHeader` với 2 tabs rõ ràng: "Đơn hàng" và "Xử lý khiếu nại & Hoàn tiền".
  - Loại bỏ thanh tìm kiếm bị nhân bản thừa thãi trong Tab 1.
  - Tab 2: dọn dẹp các nhãn enum lập trình thô trong ngoặc đơn (`(RECONCILING)`, `(REFUNDED)`...), thay bằng nhãn nghiệp vụ thuần tiếng Việt thân thiện với vận hành.
- **`apps/admin/src/app/products/page.tsx` (Danh mục & Giá bán)**:
  - Tích hợp `PageHeader` với nút kích hoạt đồng bộ và cờ trạng thái nhà cung cấp.
  - Đồng bộ bảng sản phẩm: padding `py-2.5 px-3.5`, giá bán và giá vốn căn phải dùng `font-mono tabular-nums`.
- **`apps/admin/src/app/payments/page.tsx` (Thanh toán & Giao dịch)**:
  - Tích hợp `PageHeader` và badge trạng thái Sandbox/Live.
  - Bảng giao dịch: padding `py-2.5 px-3.5`, mã tham chiếu thanh toán rút gọn tinh tế, chống tràn màn hình.
  - Khắc phục đoạn code JSX trùng lặp sau bảng phân trang.
- **`apps/admin/src/app/fulfillment/page.tsx` (Giao hàng & Mua sỉ)**:
  - Tích hợp `PageHeader`, chuẩn hóa 4 KPI cards.
  - Sửa lỗi runtime nghiêm trọng: `summary.totalProcessedCount.toString()` khi API trả `undefined` hoặc `null` -> đổi sang `String(summary?.totalProcessedCount ?? 0)`.
  - Khắc phục đoạn code JSX trùng lặp sau bảng phân trang.
- **`apps/admin/src/app/customers/page.tsx` (Khách hàng)**:
  - Tích hợp `PageHeader` hiển thị tổng số hồ sơ người dùng.
  - Đồng bộ bảng dữ liệu khách hàng: padding `py-2.5 px-3.5`, số đơn và tổng chi tiêu dùng `font-mono tabular-nums`, nhãn Telegram username có tiền tố `@`.
- **`apps/admin/src/app/wallet/page.tsx` & `WalletBalanceCard.tsx` (Ví Đối tác SumiStore — Thiết kế lại Chuẩn Enterprise SaaS)**:
  - **Loại bỏ nút trùng lặp**: Xóa nút "Kiểm tra lại số dư" thừa trong card, gom về duy nhất một nút tại `PageHeader` với biểu tượng `RotateCcw` và trạng thái quay mượt mà.
  - **Dọn sạch xung đột màu sắc (Màu mè)**:
    - Loại bỏ hoàn toàn viền vàng chói lóa bao quanh toàn bộ card (`border-amber-300 ring-1 ring-amber-100`), đưa về viền slate trung tính `border-slate-200/90 shadow-xs`.
    - Thay thế ô vuông icon màu vàng bằng ô vuông brand mint tinh tế (`bg-brand-50 text-brand-600 border-brand-100/70`).
    - Dẹp bỏ 2 khối hộp xám chia cắt lộn xộn (`bg-slate-50/80`), chuyển sang layout Hero 2 cột thoáng đãng và phân cấp rõ ràng.
    - Xóa bỏ hộp thông báo màu xanh lam chói mắt (`bg-blue-50/70 border-blue-200`), chuyển ghi chú thanh toán payOS thành dòng chú thích footer tinh gọn (`border-t border-slate-100 text-[11px] text-slate-500`).
    - Tinh chỉnh thông báo số dư thấp thành 1 banner cảnh báo màu hổ phách nhẹ nhàng, không lấn át giao diện.
  - **Thiết kế lại khối Sao kê & Lịch sử**: Chuyển thẻ rỗng lồng hộp thành thẻ "Lịch sử số dư & Sao kê giao dịch" chuẩn chỉnh, có nút mở nhanh cổng đối tác `sumistore.me`.
  - **Đồng bộ Skeleton**: Cập nhật `WalletLoadingSkeleton` khớp chính xác 100% với cấu trúc card mới.
- **`apps/admin/src/app/settings/page.tsx` (Cài đặt Hệ thống)**:
  - Tích hợp `PageHeader` và tab bar chuẩn.
  - Thay thế badge trạng thái thủ công bằng các token chuẩn.
  - Dropdown chu kỳ đồng bộ sang `h-9 rounded-lg`.
  - Chuyển đổi công tắc toggle bảo trì bán hàng sang Accessible Switch Role.
- **`apps/admin/src/app/settings/bot-content/page.tsx`**:
  - Tích hợp `PageHeader` đồng bộ với tab tham số hệ thống.

---

## Kiểm tra không gây thoái lui (Zero Regression)
1. **P08–P17 Financial & Inventory Logic**: 100% logic trạng thái đơn hàng, đối soát ví, bằng chứng SHA-256 hoàn tiền, mã định danh PII che bớt đều được giữ nguyên vẹn.
2. **TypeScript & Linter**:
   - `tsc --noEmit`: 0 lỗi.
   - `next lint`: 0 warnings, 0 errors.
   - `next build`: 16/16 routes biên dịch và xuất bản hoàn hảo.

---

## 4. Audit & Khắc phục Toàn diện Lỗi Co cụm / Tràn Badge trên Toàn ứng dụng
- **Nguyên nhân gốc rễ**:
  1. Trên màn hình hẹp (Mobile 390px), các thẻ bảng `<table>` chưa được gán `min-w-[...]` khiến trình duyệt tự động ép các cột lại quá mức.
  2. Các thẻ `<th>`, `<td>` và thẻ chứa huy hiệu trạng thái (badge pill) thiếu thuộc tính CSS `whitespace-nowrap shrink-0`, khiến nội dung badge (ví dụ: *"ID che một phần"*) bị bẻ dòng thành 3 hàng chữ (*"ID che" / "một" / "phần"*), làm badge `rounded-full` bị biến dạng thành hình tròn/oval méo mó cao hơn 45px.
  3. `PageHeader.tsx` nhận prop `badge` dạng chuỗi (ví dụ: `"1 người dùng"`) và render văn bản trần không bọc badge pill styling.
- **Giải pháp áp dụng toàn diện (26 files)**:
  1. **`PageHeader.tsx`**: Tự động phát hiện `typeof badge === 'string'` và bọc bằng huy hiệu pill tiêu chuẩn `inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-brand-50 text-brand-700 border border-brand-200/60 whitespace-nowrap shrink-0`, đồng thời bọc ReactNode với `inline-flex shrink-0 whitespace-nowrap items-center`.
  2. **`StatusBadge.tsx`**: Đảm bảo tất cả 11 biến thể huy hiệu nghiệp vụ (`BotHealthBadge`, `ComplianceBadge`, `OrderStatusBadge`, `SupplierStockBadge`, `ResolutionStatusBadge`, `RefundStatusBadge`, `OverdueBadge`...) có đầy đủ `whitespace-nowrap shrink-0` ở container và tất cả icon, dot bên trong có `shrink-0`.
  3. **Bảng dữ liệu Data Tables (`/customers`, `/orders`, `/products`, `/payments`, `/fulfillment`)**:
     - Bổ sung `min-w-[...]` an toàn (từ `560px` đến `700px`) cho thẻ `<table>` trong vùng `overflow-x-auto`, kích hoạt thanh trượt ngang mượt mà trên di động thay vì ép dẹp các cột.
     - Toàn bộ `<th>` và các `<td>` chứa nhãn trạng thái/badge/thời gian đều được gán `whitespace-nowrap`.
     - Huy hiệu PII (`ShieldCheck`) được cố định `inline-flex whitespace-nowrap shrink-0` cùng chữ `whitespace-nowrap`.
  4. **Các component khác**:
     - `WalletBalanceCard.tsx`: Huy hiệu Freshness `whitespace-nowrap shrink-0`.
     - `CustomerDetailDrawer.tsx`, `PaymentDetailDrawer.tsx`, `FulfillmentDetailDrawer.tsx`, `OrderResolutionDrawer.tsx`: Cố định các huy hiệu trạng thái trong tiêu đề Drawer.
     - `AdminHeader.tsx`: Huy hiệu vai trò tài khoản (`Quyền OWNER`) có `whitespace-nowrap shrink-0`.
     - `AdminSidebar.tsx`: Huy hiệu số lượng cảnh báo mục menu có `whitespace-nowrap shrink-0`.
     - `KpiCard.tsx`: Huy hiệu phụ có `whitespace-nowrap shrink-0`.
     - `LoginForm.tsx`: Huy hiệu `"Admin"` có `inline-flex items-center whitespace-nowrap shrink-0`.
     - `BotCommandsSection.tsx`, `BotMessagesSection.tsx`, `BotSyncCard.tsx`: Tất cả badge trạng thái lưu/đồng bộ đều có `whitespace-nowrap shrink-0`.
- **Kết quả nghiệm thu Playwright trên Mobile 390px**:
  - Huy hiệu tiêu đề `"1 người dùng"`: 92px × 22px (chiều cao chuẩn 1 dòng, `whiteSpace: nowrap`, `flexShrink: 0`).
  - Huy hiệu PII `"ID che một phần"`: 122px × 22px (chiều cao chuẩn 1 dòng, `whiteSpace: nowrap`, `flexShrink: 0`, bo góc chuẩn `9999px`).
  - Tiêu đề cột `NGÀY TẠO HỒ SƠ`: Hiển thị thẳng hàng 1 dòng duy nhất.
  - Tỷ lệ vượt qua kiểm thử: **7/7 routes đạt PASS 100% (0 badge bị vỡ/bị co lại)**.

---

### Bổ sung 2: Audit & Chuẩn hóa Font chữ Be Vietnam Pro toàn Dashboard
- **Vấn đề phát hiện**:
  1. `apps/admin/src/app/layout.tsx` chỉ khai báo `weight: ['400', '500', '600', '700']` (thiếu `300`, `800`) và chỉ gán `beVietnamPro.variable` lên `<html>`, chưa gắn `beVietnamPro.className` và `font-sans` trực tiếp vào `<body>`.
  2. `apps/admin/src/app/globals.css` vẫn giữ `font-feature-settings: "cv02", "cv03", "cv04", "cv11"` vốn dành cho font Inter, chưa khai báo `font-family` rõ ràng ở `@layer base` cho `html`, `body`, cũng như quy tắc `font-family: inherit` cho form controls (`input`, `button`, `select`, `textarea`), và thiếu `@import` Google Fonts CDN dự phòng.
  3. `apps/admin/src/components/RevenueChart.tsx` chưa chỉ định `fontFamily` cho các nhãn SVG `<XAxis>` và `<YAxis>`.
  4. Nhiều thành phần UI (`KpiCard`, `WalletBalanceCard`, bảng `/customers`, `/orders`, `/payments`, `/fulfillment`, `/products`, `/settings`, các Drawer và section Bot Content) gắn nhầm class `font-mono` cho các chỉ số KPI, số tiền VNĐ, số lượng, thời gian và nhãn tiếng Việt, khiến khoảng 50% chữ số/tiền tệ trên dashboard hiển thị bằng font Consolas monospace thay vì Be Vietnam Pro.
- **Thay đổi đã thực hiện**:
  1. **`apps/admin/src/app/layout.tsx`**: Tải đầy đủ weights `['300', '400', '500', '600', '700', '800']` của `Be_Vietnam_Pro`; gán `${beVietnamPro.variable} font-sans` lên `<html>` và `${beVietnamPro.className} font-sans` lên `<body>`.
  2. **`apps/admin/src/app/globals.css`**: Bổ sung `@import` Google Fonts Be Vietnam Pro làm fallback; bỏ `font-feature-settings` của Inter; thêm `@layer base` cho `html`, `body` và ép `button, input, optgroup, select, textarea` kế thừa `font-family: inherit`; định nghĩa `.tabular-nums` sử dụng `font-variant-numeric: tabular-nums; font-feature-settings: "tnum"`.
  3. **`apps/admin/tailwind.config.ts`**: Bổ sung fallback stack đầy đủ cho `fontFamily.sans` và cấu hình rõ `fontFamily.mono`.
  4. **`apps/admin/src/components/RevenueChart.tsx`**: Gắn explicit `fontFamily` (`var(--font-be-vietnam-pro), "Be Vietnam Pro", sans-serif`) vào `XAxis` và `YAxis` ticks cùng `font-sans` + `tabular-nums` trên Tooltip.
  5. **Chuẩn hóa `font-mono` → `tabular-nums` (Be Vietnam Pro)** tại: `KpiCard.tsx`, `WalletBalanceCard.tsx`, `customers/page.tsx`, `fulfillment/page.tsx`, `orders/page.tsx`, `OrdersTable.tsx`, `OrderResolutionsTable.tsx`, `payments/page.tsx`, `products/page.tsx`, `settings/page.tsx`, `page.tsx` (Overview), `PaymentDetailDrawer.tsx`, `FulfillmentDetailDrawer.tsx`, `OrderDetailDrawer.tsx`, `OrderResolutionDrawer.tsx`, `BotMessagesSection.tsx`, `BotCommandsSection.tsx`, `LoadingSkeleton.tsx`. Giữ lại `font-mono` đúng chỗ cho mã đơn hàng, mã tham chiếu, lệnh bot và hash SHA-256.
- **Kết quả kiểm thử Playwright & Build**:
  - `pnpm --filter @sumistore/admin typecheck`, `lint`, `build`: **0 errors, 0 warnings**, compile thành công 16/16 routes.
  - Playwright Computed Style Audit trên toàn bộ 10 routes (`/login`, `/`, `/products`, `/orders`, `/payments`, `/fulfillment`, `/customers`, `/wallet`, `/settings`, `/settings/bot-content`): **0 phần tử sai font (`nonBeVietnamCount: 0` trên tất cả 10/10 routes)**.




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
- **`apps/admin/src/app/wallet/page.tsx` (Ví Đối tác SumiStore)**:
  - Tích hợp `PageHeader` kèm nút Làm mới số dư.
  - Cải tiến card số dư khả dụng với tiền tệ Việt Nam `font-mono tabular-nums`, cảnh báo hạn mức an toàn rõ ràng.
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


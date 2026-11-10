# P18 Design System: SumiStore Admin Unified UI/UX

**Dự án:** SumiStore Admin Monorepo (`apps/admin`)  
**Công nghệ:** Next.js 14 (App Router), Tailwind CSS 3.4, React 18, Lucide React  
**Nguồn gốc thiết kế:** Sinh từ kỹ năng UI UX Pro Max (`design-system/sumistore-admin/MASTER.md`), tinh chỉnh theo phong cách Clean Modern Enterprise SaaS và nhận diện thương hiệu SumiStore.

---

## 1. Nguồn Chân Lý (Source of Truth) & Liên kết MASTER.md

Thiết kế tuân thủ kiến trúc **Master + Overrides** của UI UX Pro Max:
- **Tệp Master toàn cục:** [`design-system/sumistore-admin/MASTER.md`](file:///e:/phohoccodeshop_bot/design-system/sumistore-admin/MASTER.md)
- **Tích hợp thực tế:** Mapped trực tiếp vào `apps/admin/tailwind.config.ts` và `apps/admin/src/app/globals.css`. Không tạo 2 hệ thống token chạy song song.
- **Phong cách chủ đạo:** **Clean Modern Enterprise SaaS** — Nền sáng thanh lịch, tương phản cao, thẻ bo góc nhẹ, đổ bóng dịu, không sử dụng hiệu ứng neon hay glassmorphism nặng làm giảm tốc độ nhận thức thông tin.

---

## 2. Bảng Màu Semantic & Tương Phản Chuẩn WCAG AA

Tất cả màu chữ và nền đều đảm bảo tỷ lệ tương phản tối thiểu **4.5:1** cho văn bản thông thường và **3:1** cho UI controls / icons:

| Nhóm Token | Màu hiển thị | Hex Code | Lớp Tailwind / CSS Variable | Ứng dụng nghiệp vụ SumiStore |
|---|---|---|---|---|
| **Primary (Brand)** | SumiStore Teal | `#35977D` | `brand-500` / `--primary` | Nút chính (CTA), active tab, đường biểu đồ doanh thu, icon nhận diện |
| **Primary Hover** | Deep Teal | `#2B7D67` | `brand-600` | Trạng thái hover/active của nút chính |
| **Primary Surface** | Soft Mint | `#F0F9F6` | `brand-50` | Nền menu đang kích hoạt, highlight dòng ưu tiên, badge brand |
| **Background** | Clean Off-White | `#F9FAF9` | `bg-surface-bg` / `--background` | Nền toàn bộ trang Admin |
| **Surface (Card)** | Pure White | `#FFFFFF` | `bg-white` / `--card` | Nền bảng, card KPI, drawer, modal, dropdown |
| **Surface Subtle** | Light Slate | `#F8FAFC` | `bg-slate-50` / `surface-subtle` | Nền header bảng (`thead`), ô tìm kiếm, card thông số phụ |
| **Border** | Slate Border | `#E2E8F0` | `border-slate-200` / `--border` | Đường viền card, bảng, inputs, drawer separators |
| **Text Primary** | Deep Navy | `#0F172A` | `text-slate-900` / `--foreground` | Tiêu đề trang, số tiền, mã đơn hàng, chữ chính |
| **Text Secondary** | Slate Body | `#475569` | `text-slate-600` | Nhãn form, văn bản mô tả, nội dung bảng |
| **Text Muted** | Slate Dim | `#64748B` | `text-slate-500` / `text-slate-400` | Chú thích thời gian, breadcrumb root, placeholder |
| **Success** | Emerald | `#059669` | `emerald-600` / `bg-emerald-50` | `PAID`, `CONFIRMED`, `DELIVERED`, `RESOLVED`, `IN_STOCK` |
| **Warning** | Amber | `#D97706` | `amber-700` / `bg-amber-50` | `PENDING`, `RECONCILING`, `NEEDS_REVIEW`, `INSUFFICIENT_QTY`, `Ví thấp` |
| **Danger / Alert** | Rose | `#E11D48` | `rose-600` / `bg-rose-50` | `FAILED`, `PURCHASE_FAILED`, `DELIVERY_FAILED`, `OUT_OF_STOCK`, `REFUND_REQUESTED`, `Overdue 24h` |
| **Info / Pending** | Sky / Blue | `#0284C7` | `sky-600` / `bg-sky-50` | `QUEUED`, `PENDING_CONFIRMATION`, `UPDATING` |
| **Neutral / Unknown** | Slate Gray | `#64748B` | `slate-600` / `bg-slate-100` | `UNKNOWN` ("Chưa xác minh"), `CANCELED`, `REJECTED`, `NONE` |

---

## 3. Hệ thống Typography & Spacing Scale (Density 8/10)

### 3.1 Typography
- **Font gia đình chính thức:** `Be Vietnam Pro` (đầy đủ weights 300–800, subsets `latin` + `vietnamese`, tối ưu tiếng Việt chuẩn Unicode, áp dụng toàn cục cho cả text, form controls, biểu đồ SVG, KPI, bảng giá và thời gian).
- **Số liệu căn cột:** `tabular-nums` trên nền `Be Vietnam Pro` (cho số tiền VNĐ, KPI, số lượng, tỷ lệ %, thời gian, phân trang để thẳng hàng nhưng giữ đồng bộ chữ số).
- **Font kỹ thuật / Mã hệ thống:** `font-mono` (chỉ áp dụng cho mã đơn `Public Code`, mã tham chiếu `Transaction Ref`, mã băm SHA-256, lệnh Bot `/command`, URL/domain).
- **Thang phân cấp chữ:**
  - **H1 (Page Title):** `text-lg font-bold tracking-tight text-slate-900 sm:text-xl`
  - **H2 (Section Title):** `text-sm font-semibold text-slate-800`
  - **Body / Table Data:** `text-xs font-normal text-slate-700 leading-normal`
  - **Form Labels & Table Headings:** `text-[11px] font-semibold text-slate-500 uppercase tracking-wider`
  - **Caption / Metadata / Timestamps:** `text-[11px] font-normal text-slate-400`
  - **Badge / Chip Text:** `text-[11px] font-semibold leading-none`

### 3.2 Spacing Scale (Dashboard Dense Rhythm)
Theo khuyến nghị UI UX Pro Max (Density 8/10: 8–32px):
- **Base rhythm:** 4px / 8px / 12px / 16px / 20px / 24px / 32px.
- **Card Padding:** `p-4 sm:p-5`
- **Table Cell Padding:** `py-2.5 px-3.5` (gọn gàng, đọc được nhiều dòng trên màn hình)
- **Toolbar Height:** `h-9` (36px) đồng bộ cho Search input, Filter pills, Action buttons
- **Gaps giữa các khối:** `gap-4 sm:gap-6`, `space-y-4 sm:space-y-6`

---

## 4. Nguyên tắc Nghiệp vụ Trạng thái Bắt buộc (P08–P17 Rules)

Không bao giờ làm mờ hoặc đánh đồng các trạng thái tài chính - kho vận sau đây:

1. **`PAID` KHÔNG PHẢI LÀ `DELIVERED`:**  
   - Đơn khách đã thanh toán qua payOS (`paymentStatus: PAID`) nhưng chưa giao hàng nhà cung cấp hoặc đang mua (`purchaseState: PURCHASING`/`RECONCILING`) phải hiển thị huy hiệu `Đã thanh toán · Chưa giao` rõ ràng kèm lý do.
2. **`RECONCILING` KHÔNG PHẢI LÀ "HẾT HÀNG":**  
   - `RECONCILING` là trạng thái chờ nhà cung cấp đối soát giao dịch mua mã; tuyệt đối không thông báo "hết hàng" khiến Admin hiểu nhầm.
3. **`REFUND_REQUESTED` KHÔNG PHẢI LÀ `REFUNDED`:**  
   - `REFUND_REQUESTED`: Khách đề nghị hoàn tiền.  
   - `REFUND_REVIEW`: Admin đang xác minh giao dịch.  
   - `REFUND_PENDING_CONFIRMATION`: Đã nộp chứng từ hoàn tiền, chờ xác nhận.  
   - `REFUNDED`: Chỉ hiển thị khi có bằng chứng giao dịch hoàn tất từ backend.  
   - Nút hoàn tiền chỉ mở cho vai trò `OWNER` và bắt buộc có chứng từ.
4. **Phân biệt rạch ròi `0`, `null`, và `stale`:**  
   - `0`: Tồn kho = 0 thật hoặc doanh thu = 0đ.
   - `null` / `undefined`: Hiển thị rõ `"Chưa xác minh"`, không được hiển thị số 0 giả lập.
   - `stale`: Dữ liệu quá hạn kiểm tra hiển thị nhãn `"Dữ liệu cũ · Cần kiểm tra"`.
5. **Tiền tệ & Thời gian Việt Nam:**  
   - Luôn định dạng tiền VNĐ có dấu phân cách hàng nghìn (ví dụ: `150.000 ₫`).
   - Thời gian hiển thị theo múi giờ Việt Nam (`UTC+7`, định dạng `DD/MM/YYYY HH:mm`).

---

## 5. Quy chuẩn Bộ Thành phần Dùng chung (Shared UI Patterns)

### 5.1 `PageHeader` Pattern
```tsx
<div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2">
  <div>
    <h1 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900">{title}</h1>
    {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
  </div>
  <div className="flex items-center gap-2">{/* Actions toolbar */}</div>
</div>
```

### 5.2 `FilterToolbar` Pattern
- Search input `h-9` có icon kính lúp trái, nút xóa tìm kiếm (X) phải.
- Filter pills: Active dùng `bg-brand-500 text-white font-semibold shadow-xs` hoặc `bg-slate-900 text-white`; Inactive dùng `bg-white text-slate-600 border border-slate-200 hover:bg-slate-50`.
- Nút "Làm mới": `h-9 inline-flex items-center gap-1.5 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 shadow-xs`.

### 5.3 `DataTable` Pattern
- Container: `rounded-2xl border border-slate-200 bg-white shadow-subtle overflow-hidden`.
- Header: `bg-slate-50/80 border-b border-slate-200 text-slate-500 font-semibold uppercase tracking-wider text-[11px]`.
- Cells: `py-2.5 px-3.5 text-xs text-slate-700`.
- Hover row: `hover:bg-slate-50/75 transition-colors cursor-pointer`.
- Phân trang: `DataPagination` gọn gàng ở footer bảng, hiển thị rõ tổng số dòng và nút Trước/Sau.

### 5.4 `Drawer` Pattern
- Overlay: `bg-slate-900/40 backdrop-blur-xs animate-dialog-backdrop`.
- Panel: Desktop trượt từ phải (`max-w-xl animate-drawer-slide-right`), Mobile trượt từ đáy (`rounded-t-2xl animate-drawer-slide-bottom`).
- Header cố định với tiêu đề, mã tham chiếu, huy hiệu trạng thái và nút Đóng (X).

---

## 6. Tiêu chuẩn Accessibility & Responsive

1. **Breakpoints chuẩn:**
   - Desktop rộng: `1440px` (hiển thị đầy đủ bảng, đồ thị 2 cột, sidebar cố định)
   - Desktop vừa: `1024px` (thu gọn khoảng cách cột)
   - Tablet: `768px` (sidebar chuyển sang drawer, table cho phép cuộn ngang có chỉ báo)
   - Mobile: `390px` (sidebar drawer trượt, bảng chuyển sang card list gọn gàng, nút touch target >= 44px, không tràn ngang)
2. **Keyboard Navigation & Focus:**
   - `:focus-visible` sử dụng `outline: 2px solid #35977D` kèm `outline-offset: 2px`.
   - Tất cả nút icon đều có `aria-label` mô tả rõ hành động.
   - Các bảng có `scope="col"` trên `th` và `aria-sort` khi có tính năng sắp xếp.
3. **Reduced Motion:**
   - Tôn trọng thuộc tính `prefers-reduced-motion: reduce`, tắt toàn bộ animation chuyển cảnh đối với người dùng bật cấu hình giảm chuyển động.


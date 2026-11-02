# Bàn giao Giao diện Quản trị Admin Dashboard (P01 UI Handoff)

**Dự án:** SumiStore Telegram Auto Sales Bot  
**Người thực thi:** Gemini / Antigravity (UI Engineer & Product Designer)  
**Phạm vi:** `apps/admin/**` (Hoàn toàn không sửa các file backend/bot/worker/root của Codex)  
**Trạng thái QA:** Typecheck: **PASS** | Lint: **PASS** | Build: **PASS** | Demo States: **Hoàn thiện**  

---

## 1. Tổng quan kiến trúc giao diện (Architecture Overview)

Giao diện Quản trị Admin Dashboard được xây dựng bằng **Next.js 14 App Router**, **TypeScript**, **Tailwind CSS**, hệ thống biểu tượng **Lucide Icons** và đồ thị **Recharts**, tuân thủ 100% định hướng thiết kế:
- **Phong cách:** Modern Minimalist SaaS Dashboard, giao diện sáng ấm (`#F9FAF9`), tương phản cao, phông chữ **Be Vietnam Pro**.
- **Màu chủ đạo (Primary Brand):** `#35977D` (Emerald Forest).
- **Ngôn ngữ:** 100% Tiếng Việt thân thiện, rõ ràng, không dùng raw enum tiếng Anh trực tiếp trên UI.
- **Trạng thái minh họa (Demo Mode):** Banner cảnh báo dữ liệu mẫu cố định ở đầu trang; thanh switcher cho phép chuyển đổi tức thì giữa các trạng thái **[Dữ liệu mẫu | Loading Skeleton | Chế độ Trống Empty | Chế độ Lỗi Error]** để đội ngũ kiểm thử mà không cần sửa code.
- **Tuân thủ hợp đồng ViewModel:** Khớp 100% với file hợp đồng `docs/P01_HANDOFF_CONTRACT.md` do Codex ban hành.

---

## 2. Danh mục Routes & Màn hình (Screen IA)

Tất cả các route hoạt động với giao diện tương thích hoàn chỉnh trên Desktop (1440px), Tablet (768px) và Mobile (375px):

| Route | Tên màn hình | Mô tả & Thành phần chính |
|---|---|---|
| `/` & `/dashboard` | **Tổng quan (Overview)** | 4 thẻ KPI chính (Doanh thu VND, Lợi nhuận gộp, Tổng đơn hôm nay, Đơn cần xử lý). Hàng trạng thái phụ (Bot health, Số dư ví SumiStore, Thời điểm đồng bộ). Biểu đồ Recharts theo dõi doanh thu/lợi nhuận theo giờ. Khối cảnh báo đơn cần đối soát (`RECONCILING`). Bảng đơn hàng gần đây. |
| `/products` | **Sản phẩm (Products)** | Bảng desktop & Card view mobile. Lọc theo trạng thái (Đang bán, Tạm ẩn, Hết hàng). Tìm kiếm nhanh. Bật/tắt trạng thái bán demo. **Slide-over Drawer sửa giá bán** tích hợp tính toán tự động biên lợi nhuận, tỷ suất %, cảnh báo bán lỗ vốn và kiểm tra validation số nguyên dương `> 0`. |
| `/orders` | **Đơn hàng (Orders)** | Hiển thị đầy đủ **11 trạng thái máy đơn hàng (Order State Machine)**. Bộ lọc phân tab (Tất cả, Cần chú ý, Cần đối soát, Đã giao, Đang mua...). Sắp xếp theo giá tiền / thời gian. Tìm kiếm theo mã `SMS-...`, khách, sản phẩm. Hỗ trợ query params `?focus=<id>` và `?filter=ATTENTION`. |
| `/customers` | **Khách hàng (Customers)** | Thống kê số lượng khách, tổng chi tiêu tích luỹ, trung bình đơn. Bảng danh sách khách hàng tương tác qua bot Telegram (Telegram Handle, Chat ID, số đơn, tổng tiền, lần mua gần nhất). Ghi chú bảo mật không lưu trữ PII thật ở client. |
| `/wallet` | **Ví SumiStore (Wallet)** | Thẻ quản trị ví số dư nhà cung cấp. Banner cảnh báo tự động khi số dư dưới mức an toàn (420.000 ₫ < 500.000 ₫). **Ghi chú kiến trúc rõ ràng:** Phân định rõ ví SumiStore là quỹ tiền nạp sẵn để bot mua hàng, *không phải* tiền khách thanh toán qua payOS. Lịch sử biến động số dư (nạp, trừ mua key, hoàn tiền). Nút kiểm tra số dư giả lập. |
| `/settings` | **Cài đặt (Settings)** | Giám sát trạng thái Bot. Nút công tắc khẩn cấp "Tạm dừng bán hàng trên Bot" (Emergency Switch). Form cấu hình ngưỡng cảnh báo số dư ví. Thông tin kênh tích hợp (payOS hiển thị rõ "Chưa kết nối" theo yêu cầu P01; SumiStore API ở chế độ Read-only Verified). Chú thích bảo mật không nhập secret key vào giao diện. |

---

## 3. Cấu trúc Components & Tái sử dụng

Tất cả components đặt tập trung tại `apps/admin/src/components/`:

- **App Shell & Điều hướng:**
  - `AdminShell.tsx`: Wrapper khung trang tổng thể, quản lý responsive layout và slide-over drawer toàn cục.
  - `AdminSidebar.tsx`: Thanh điều hướng bên trái cho desktop và drawer trượt cho thiết bị di động.
  - `AdminHeader.tsx`: Thanh tiêu đề, breadcrumb, thanh tìm kiếm nhanh mã đơn hàng với dropdown xem trước, chuông thông báo đơn lỗi/đối soát, avatar admin.
  - `DemoBanner.tsx`: Dải thông báo chế độ P01 Mock UI ở đầu trang.
- **Hiển thị dữ liệu & Đồ thị:**
  - `KpiCard.tsx`: Thẻ chỉ số tài chính/vận hành với màu sắc ngữ nghĩa (`default`, `success`, `warning`, `info`).
  - `StatusBadge.tsx`: Badge hiển thị trạng thái chuẩn hóa (`OrderStatusBadge`, `ProductStatusBadge`, `BotHealthBadge`) với dot indicator và nhãn tiếng Việt rõ ràng.
  - `OrdersTable.tsx`: Bảng dữ liệu đơn hàng linh hoạt, chuyển đổi thành danh sách Card tối ưu trên mobile.
  - `RevenueChart.tsx`: Biểu đồ diện tích (AreaChart) thể hiện trực quan doanh thu và lãi gộp.
  - `WalletBalanceCard.tsx`: Thẻ hiển thị số dư ví đối tác kèm cảnh báo ngưỡng thấp.
- **Drawers & Forms tương tác (Local State):**
  - `OrderDetailDrawer.tsx`: Slide-over drawer hiển thị chi tiết đơn hàng, dòng thời gian từng bước (Tạo đơn → VietQR → Worker SumiStore → Giao Bot), giải thích chuyên sâu nguyên tắc **RECONCILING** (chặn retry POST mù, hướng dẫn quản trị viên tra cứu đối soát thủ công).
  - `ProductPriceDrawer.tsx`: Form sửa giá bán sản phẩm với validation client tức thì, dự phóng lãi gộp/tỷ suất và nút gợi ý nhanh (+15%, +20%, +25%, +30%).
- **Trạng thái UI (Resilience):**
  - `LoadingSkeleton.tsx`: Hiệu ứng skeleton loading thanh lịch cho thẻ KPI và bảng dữ liệu.
  - `EmptyState.tsx`: Khung hiển thị khi không có kết quả tìm kiếm/dữ liệu trống.
  - `ErrorState.tsx`: Giao diện báo lỗi kèm nút thử lại giả lập.

---

## 4. Tuân thủ Contract & Formatters

### 4.1. Khớp hợp đồng dữ liệu (`apps/admin/src/types/dashboard-view.ts`)
Toàn bộ field names khớp chính xác với `docs/P01_HANDOFF_CONTRACT.md`:
- `CurrencyVnd`: Định dạng số nguyên (VND), không âm.
- `OrderStatus`: `PENDING_PAYMENT`, `PAID`, `QUEUED`, `PURCHASING`, `RECONCILING`, `PURCHASE_FAILED`, `DELIVERING`, `DELIVERED`, `DELIVERY_FAILED`, `REFUND_PENDING`, `REFUNDED`.
- `ProductStatus`: `ACTIVE`, `DISABLED`, `OUT_OF_STOCK`, `UNKNOWN`.
- `BotHealth`: `ONLINE`, `OFFLINE`, `DEGRADED`, `UNKNOWN`.
- `AdminOverview`, `AdminProduct`, `AdminOrder`.

### 4.2. Định dạng chuẩn (`apps/admin/src/lib/formatters.ts`)
- **Tiền tệ:** Sử dụng `Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 })`.
- **Thời gian:** Múi giờ chuẩn `Asia/Ho_Chi_Minh`, định dạng hiển thị `vi-VN` 24 giờ.

---

## 5. Điểm tích hợp cho Codex (Backend Integration Points)

Để nối API thật trong giai đoạn P02 - P06, Codex chỉ cần triển khai adapter thay thế `MockAdminDataProvider` trong `apps/admin/src/lib/mock-dashboard.ts`:

```typescript
export interface AdminDataProvider {
  getOverview(): Promise<AdminOverview>;
  getProducts(): Promise<AdminProduct[]>;
  updateProductPrice(productId: string, newPriceVnd: number): Promise<{ success: boolean; message: string }>;
  toggleProductStatus(productId: string): Promise<{ success: boolean; newStatus: AdminProduct['status'] }>;
  getOrders(): Promise<AdminOrder[]>;
  getCustomers(): Promise<AdminCustomer[]>;
  getWalletInfo(): Promise<AdminWalletInfo>;
  getSettings(): Promise<AdminSettings>;
}
```

### Các việc cần làm tiếp theo (TODOs for Backend/Codex):
1. **P02 Catalog & Balance:** Nối API route GET danh sách sản phẩm và GET số dư ví từ Supabase/SumiStore.
2. **P04 Payment Webhooks:** Cập nhật trạng thái `payosChannelStatus` từ `"DISCONNECTED"` thành `"CONNECTED"` khi webhook verify thành công.
3. **P05 Worker State Engine:** Khi worker chuyển trạng thái đơn hàng trong DB (`PAID` -> `PURCHASING` -> `RECONCILING` / `DELIVERED`), giao diện sẽ tự động cập nhật qua provider.
4. **P06 Admin Auth & Security:** Thiết lập Next.js Server Actions / Session cookies bảo vệ các route `/`, `/products`, `/orders`, `/wallet`, `/settings`.

---

## 6. Lệnh kiểm thử & Vận hành cục bộ (Verification Commands)

Tất cả lệnh sau đã được chạy kiểm tra thành công trong không gian workspace:

```bash
# 1. Chạy Typecheck Next.js Admin
pnpm --filter @sumistore/admin typecheck
# Kết quả: EXIT 0 (Không có lỗi kiểu dữ liệu)

# 2. Chạy ESLint Next.js Admin
pnpm --filter @sumistore/admin lint
# Kết quả: EXIT 0 (✔ No ESLint warnings or errors)

# 3. Chạy Production Build
pnpm --filter @sumistore/admin build
# Kết quả: EXIT 0 (Tất cả 8 route được render thành công)

# 4. Khởi chạy Development Server
pnpm dev:admin
# Hoặc: pnpm --filter @sumistore/admin dev (mặc định tại http://localhost:3000)
```


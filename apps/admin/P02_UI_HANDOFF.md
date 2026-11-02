# Bàn giao Kỹ thuật Giao diện P02: Catalog & Wallet UX (UI-Only Handoff)

**Dự án:** SumiStore Telegram Auto Sales Bot  
**Người thực thi:** Gemini / Antigravity (UI/UX Engineering & Product Design)  
**Phạm vi:** `apps/admin/**` (Tuyệt đối không sửa các file ngoài `apps/admin/**`)  
**Giai đoạn:** P02 — Quản trị Danh mục Sản phẩm, Giá bán, Đồng bộ Kho & Quản trị Ví đối tác (UI Mock Shell)  
**Kết quả QA:** Typecheck: **PASS** | Lint: **PASS** | Build: **PASS (10/10 pages)**  

---

## 1. Tóm tắt Cải tiến Giao diện trong P02

Trong giai đoạn P02, toàn bộ kiến trúc nền tảng P01 tiếp tục được duy trì ổn định, đồng thời nâng cấp sâu trải nghiệm người dùng (UX) cho 2 phân hệ trọng tâm: **Quản lý danh mục sản phẩm (`/products`)** và **Quản trị ví đối tác (`/wallet`)**, kèm các điểm chạm đồng bộ liên quan trên **Tổng quan (`/`)** và **Cài đặt (`/settings`)**.

### 1.1. Phân hệ Sản phẩm & Bảng giá (`/products`)
1. **Header & Chỉ báo Đồng bộ kho**:
   - Hiển thị thời gian đồng bộ gần nhất dạng tương đối (*"25 phút trước"*) kèm tooltip tuyệt đối chuẩn giờ Việt Nam ICT (`Asia/Ho_Chi_Minh`).
   - Nút **"Đồng bộ từ SumiStore (Demo)"** với trạng thái tương tác mượt mà (`idle` → `running` với spinner xoay → `success`).
   - Nhãn rõ ràng: Toàn bộ hành động chỉ thay đổi dữ liệu minh họa cục bộ, không tự tiện gọi API nhà cung cấp thật.
2. **4 Thẻ Chỉ số Kho (KPI Metrics)**:
   - *Tổng sản phẩm từ kho*: Đếm tổng số SKU nhận diện từ catalogue đối tác.
   - *Đang bật bán*: Số sản phẩm có trạng thái `ACTIVE` đang hiển thị cho khách trên bot Telegram.
   - *Hết hàng*: Số sản phẩm có tồn kho đối tác báo `= 0` (`OUT_OF_STOCK`).
   - *Cần xem xét*: Lọc các sản phẩm chưa đặt giá bán (onboarding), giá vốn đối tác vừa tăng, hoặc biên lợi nhuận mỏng.
3. **Bộ lọc, Tìm kiếm & Sắp xếp**:
   - Tìm kiếm tức thì theo tên gói, tên hiển thị trên bot, danh mục hoặc mã SKU.
   - Lọc theo từng danh mục sản phẩm (dropdown dynamic sinh từ dữ liệu).
   - Thanh tab trạng thái: **Tất cả | Đang bán | Tạm ẩn | Hết hàng | Chưa đặt giá (Mới) | Cần xem xét**.
   - Sắp xếp linh hoạt: Theo giá bán (tăng/giảm), lãi gộp, tồn kho hoặc mặc định.
4. **Bảng Desktop & Danh sách Card Mobile**:
   - **Desktop Table**: Cột Tên & Danh mục, Giá vốn đối tác (kèm icon Khóa và nhãn *"Chỉ admin xem"*), Giá bán Bot, Lãi gộp & Tỷ suất %, Tồn kho (phân biệt rõ *Còn hàng*, *Hết hàng*, *Không giới hạn*), Trạng thái và Thao tác nhanh.
   - **Mobile Cards**: Bố cục dạng thẻ độc lập cho màn hình nhỏ, ưu tiên giá bán, tỷ suất lợi nhuận và nút primary action *"Sửa giá & thông tin"*, tránh ép bảng ngang gây khó dùng.
5. **Nâng cấp Toàn diện Product Drawer (`ProductPriceDrawer.tsx`)**:
   - Chỉnh sửa giá bán VND với định dạng phân cách hàng nghìn trực quan (ví dụ: `290.000 ₫`).
   - Kiểm tra validation client: Không chấp nhận số âm, bắt buộc số nguyên dương `> 0`.
   - Cảnh báo trực quan khi giá bán `<= giá vốn` (Bán lỗ vốn).
   - Dự phóng biên lợi nhuận gộp (VND) và tỷ suất (%) theo thời gian thực khi gõ phím.
   - Gợi ý nhanh mức tỷ suất phổ biến: `+15%`, `+20%`, `+25%`, `+30%`.
   - Cho phép nhập **Tên hiển thị tùy chỉnh trên Bot** (`customTitle`) và **Mô tả quyền lợi/bảo hành** (`description`).
   - Công tắc chuyển đổi trạng thái mở bán (`ACTIVE` / `DISABLED`).
   - **Trạng thái Onboarding cho sản phẩm mới**: Đối với sản phẩm mới tải về từ kho chưa có giá bán (`isPriceConfigured: false` hoặc `salePriceVnd: 0`), drawer hiển thị banner hướng dẫn thiết lập giá bán đầu tiên và mặc định khóa mở bán cho đến khi có giá hợp lệ.
   - **Theo dõi Dirty State & Hộp thoại Xác nhận Hủy (Confirm Discard)**: Khi người dùng đã chỉnh sửa dữ liệu mà bấm Hủy, bấm nút Đóng (X), click ra ngoài backdrop hoặc bấm phím Escape, giao diện sẽ kích hoạt modal cảnh báo *"Bạn có thay đổi chưa lưu"* với 2 nút: `Tiếp tục sửa` và `Hủy thay đổi`.
   - Toast thông báo minh bạch: *"Thay đổi chỉ áp dụng cho bản demo (chưa lưu lên server)"*.
6. **Xử lý Trạng thái Trống (Empty State)**:
   - Phân biệt rõ: *Không có sản phẩm nào trong kho* VS *Không có sản phẩm nào khớp với bộ lọc/tìm kiếm*.

---

### 1.2. Phân hệ Quản trị Ví SumiStore (`/wallet` & `WalletBalanceCard.tsx`)
1. **Giữ nguyên Số dư Lần cuối khi Lỗi (Stale/Error Invariant)**:
   - Tuân thủ quy định: Khi API tra cứu số dư gặp lỗi (`error`) hoặc dữ liệu cũ (`stale`), **giao diện giữ nguyên giá trị số dư lần kiểm tra gần nhất** kèm nhãn `Dữ liệu cũ (Stale)` và thời điểm kiểm tra ICT; tuyệt đối **không đặt về 0 ₫**.
2. **Trạng thái Freshness của Số dư**:
   - `fresh`: Số dư mới nhất, đã xác thực qua API đối tác.
   - `stale`: Dữ liệu lần kiểm tra cuối đã quá thời hạn.
   - `error`: Lỗi kết nối cổng API đối tác, hiển thị thông báo lỗi chi tiết.
   - Bổ sung thanh công cụ giả lập nhanh: `[Mới nhất (Fresh) | Dữ liệu cũ (Stale) | Mô phỏng lỗi (Error)]` để kiểm thử viên xác minh ngay trên giao diện.
3. **Cảnh báo Số dư Thấp (Low-balance Alert)**:
   - Banner cảnh báo tự động kích hoạt khi số dư khả dụng thấp hơn ngưỡng an toàn (mặc định 500.000 ₫).
4. **Minh bạch Kiến trúc**:
   - Làm rõ: Ví SumiStore là quỹ tiền ký quỹ nạp trước tại nhà cung cấp để bot trừ tiền khi lấy key bản quyền; hoàn toàn không liên thông tự động với doanh thu khách trả qua payOS.
   - Nút tham khảo cổng đối tác chính thức của SumiStore (`https://sumistore.me`) chỉ hiển thị trên giao diện quản trị Admin, không bao giờ gửi link cho khách hàng bot Telegram.

---

### 1.3. Cập nhật trên Tổng quan (`/`) và Cài đặt (`/settings`)
1. **Trang Tổng quan (`/` & `/dashboard`)**:
   - Giữ nguyên toàn bộ 4 KPI doanh thu/đơn hàng và biểu đồ Recharts của P01.
   - Thêm thẻ giám sát đồng bộ kho: Hiển thị tỷ lệ `7 đang bán / 10 kho` và số sản phẩm cần duyệt (`2 cần xem`).
   - Thêm banner cảnh báo số dư ví SumiStore sắp hết (< 500.000 ₫) ngay trên trang chủ điều hành.
2. **Trang Cài đặt (`/settings`)**:
   - Bổ sung khối cấu hình **Chu kỳ tự động đồng bộ kho (P02 Catalog Sync)** (5 phút, 15 phút, 30 phút, 1 giờ, 6 giờ).
   - Nút bật/tắt tự động quét kho ngầm.
   - Giữ nguyên nguyên tắc bảo mật: Không hiển thị hoặc yêu cầu nhập bất kỳ API key, Secret hay Token nào.

---

## 2. Mô hình Dữ liệu & Điểm tích hợp với Codex (Data Contract Mapping)

Các định nghĩa kiểu dữ liệu trong `apps/admin/src/types/dashboard-view.ts` kế thừa 100% hợp đồng chuẩn `docs/P01_HANDOFF_CONTRACT.md` và `packages/contracts/src/index.ts`, đồng thời bổ sung các trường mở rộng phục vụ UI P02:

```typescript
// Định nghĩa cơ sở từ P01 (KHÔNG THAY ĐỔI)
export type CurrencyVnd = number;
export type OrderStatus =
  | 'PENDING_PAYMENT' | 'PAID' | 'QUEUED' | 'PURCHASING'
  | 'RECONCILING' | 'PURCHASE_FAILED' | 'DELIVERING'
  | 'DELIVERED' | 'DELIVERY_FAILED' | 'REFUND_PENDING' | 'REFUNDED';
export type ProductStatus = 'ACTIVE' | 'DISABLED' | 'OUT_OF_STOCK' | 'UNKNOWN';
export type BotHealth = 'ONLINE' | 'OFFLINE' | 'DEGRADED' | 'UNKNOWN';

// Mở rộng UI cho AdminProduct trong P02
export interface AdminProduct {
  id: string;
  title: string;
  categoryName: string;
  salePriceVnd: CurrencyVnd;
  supplierCostVnd: CurrencyVnd | null; // Admin-only
  availableStock: number | null;
  status: ProductStatus;
  lastSyncedAt: string | null;

  // Trường mở rộng P02 (Tất cả là optional để tương thích ngược)
  customTitle?: string;                     // Tên hiển thị trên menu Bot
  description?: string;                     // Mô tả bảo hành & quyền lợi
  isPriceConfigured?: boolean;              // false = Sản phẩm mới đồng bộ, chưa đặt giá bán
  supplierPriceChangeNote?: string | null;  // Thông báo biến động giá vốn từ đối tác
  marginWarning?: string | null;            // Cảnh báo biên lợi nhuận thấp
}

// Mở rộng UI cho AdminWalletInfo trong P02
export type BalanceFreshness = 'fresh' | 'stale' | 'error';

export interface AdminWalletInfo {
  supplierBalanceVnd: CurrencyVnd | null;
  supplierBalanceCheckedAt: string | null;
  lowBalanceThresholdVnd: CurrencyVnd;
  isLowBalance: boolean;

  // Trường mở rộng P02
  balanceFreshness?: BalanceFreshness;      // Trạng thái mới/cũ/lỗi của số dư
  lastKnownGoodBalanceVnd?: CurrencyVnd | null; // Lưu số dư tốt cuối cùng khi gặp lỗi mạng
  errorNote?: string | null;
  recentTransactions: Array<{ ... }>;
}

// Thông tin chu trình đồng bộ kho
export type SyncState = 'idle' | 'running' | 'success' | 'partial_failure' | 'failed' | 'stale';

export interface CatalogSyncInfo {
  status: SyncState;
  lastSyncedAt: string;
  totalItems: number;
  activeItems: number;
  outOfStockItems: number;
  attentionItems: number;
  message?: string;
}
```

### Interface Data Provider dành cho Codex nối Backend sau:
Trong file [apps/admin/src/lib/mock-dashboard.ts](file:///e:/phohoccodeshop_bot/apps/admin/src/lib/mock-dashboard.ts), `AdminDataProvider` đã sẵn sàng cho backend adapter:

```typescript
export interface AdminDataProvider {
  getOverview(): Promise<AdminOverview>;
  getProducts(): Promise<AdminProduct[]>;
  updateProduct(
    productId: string,
    data: {
      salePriceVnd: number;
      customTitle?: string;
      description?: string;
      status?: AdminProduct['status'];
    }
  ): Promise<{ success: boolean; message: string; product: AdminProduct }>;
  toggleProductStatus(productId: string): Promise<{ success: boolean; newStatus: AdminProduct['status'] }>;
  syncCatalog(): Promise<CatalogSyncInfo>;
  getOrders(): Promise<AdminOrder[]>;
  getCustomers(): Promise<AdminCustomer[]>;
  getWalletInfo(state?: BalanceFreshness): Promise<AdminWalletInfo>;
  getSettings(): Promise<AdminSettings>;
}
```

---

## 3. Danh sách File Tạo & Thay đổi trong `apps/admin/**`

Gemini xác nhận **chỉ chỉnh sửa bên trong thư mục `apps/admin/**`**:

- [apps/admin/src/types/dashboard-view.ts](file:///e:/phohoccodeshop_bot/apps/admin/src/types/dashboard-view.ts): Bổ sung các kiểu dữ liệu mở rộng cho Catalog Sync, Onboarding State và Balance Freshness.
- [apps/admin/src/lib/formatters.ts](file:///e:/phohoccodeshop_bot/apps/admin/src/lib/formatters.ts): Thêm format thời gian tương đối (`formatRelativeTimeVi`), phân cách hàng nghìn (`formatThousandSeparated`, `parseNumberString`), meta cho `SYNC_STATE_META` và `BALANCE_FRESHNESS_META`.
- [apps/admin/src/lib/mock-dashboard.ts](file:///e:/phohoccodeshop_bot/apps/admin/src/lib/mock-dashboard.ts): Thêm sản phẩm onboarding mới (`prod-09`), sản phẩm giá vốn tăng (`prod-10`), mock sync catalog và cơ chế giữ số dư cuối cùng khi lỗi.
- [apps/admin/src/components/ProductPriceDrawer.tsx](file:///e:/phohoccodeshop_bot/apps/admin/src/components/ProductPriceDrawer.tsx): Nâng cấp toàn diện form sửa giá, dirty state check, confirm discard modal, onboarding banner, custom title & description.
- [apps/admin/src/components/WalletBalanceCard.tsx](file:///e:/phohoccodeshop_bot/apps/admin/src/components/WalletBalanceCard.tsx): Bổ sung freshness status badge, giữ nguyên số dư khi lỗi, thanh công cụ giả lập phản hồi ví.
- [apps/admin/src/app/products/page.tsx](file:///e:/phohoccodeshop_bot/apps/admin/src/app/products/page.tsx): 4 thẻ KPI kho hàng, thanh đồng bộ với relative time, bộ lọc danh mục/trạng thái/sắp xếp, desktop table & mobile cards.
- [apps/admin/src/app/wallet/page.tsx](file:///e:/phohoccodeshop_bot/apps/admin/src/app/wallet/page.tsx): Cập nhật tương tác freshness của ví và liên kết cổng đối tác chính thức.
- [apps/admin/src/app/page.tsx](file:///e:/phohoccodeshop_bot/apps/admin/src/app/page.tsx): Cập nhật widget theo dõi đồng bộ kho và banner số dư thấp.
- [apps/admin/src/app/settings/page.tsx](file:///e:/phohoccodeshop_bot/apps/admin/src/app/settings/page.tsx): Thêm cấu hình chu kỳ đồng bộ kho định kỳ.
- [apps/admin/P02_UI_HANDOFF.md](file:///e:/phohoccodeshop_bot/apps/admin/P02_UI_HANDOFF.md): Tài liệu bàn giao kỹ thuật P02.

---

## 4. Bằng chứng QA (Verification Commands & Results)

Tất cả các lệnh kiểm tra tự động đã được chạy trong không gian workspace và đạt kết quả tuyệt đối:

1. **Kiểm tra Kiểu dữ liệu (TypeScript Typecheck):**
   ```bash
   pnpm --filter @sumistore/admin typecheck
   # Output: tsc --noEmit
   # Exit Code: 0 (Không có lỗi)
   ```

2. **Kiểm tra Quy tắc Code (ESLint):**
   ```bash
   pnpm --filter @sumistore/admin lint
   # Output: ✔ No ESLint warnings or errors
   # Exit Code: 0 (Không có cảnh báo hoặc lỗi)
   ```

3. **Kiểm tra Đóng gói Production (Next.js Build):**
   ```bash
   pnpm --filter @sumistore/admin build
   # Output:
   # Route (app)                              Size     First Load JS
   # ┌ ○ /                                    185 B           222 kB
   # ├ ○ /_not-found                          876 B          88.4 kB
   # ├ ○ /customers                           3.38 kB         115 kB
   # ├ ○ /dashboard                           185 B           222 kB
   # ├ ○ /orders                              2.33 kB         117 kB
   # ├ ○ /products                            10.6 kB         122 kB
   # ├ ○ /settings                            3.8 kB          115 kB
   # └ ○ /wallet                              5.51 kB         117 kB
   # ✓ Generating static pages (10/10)
   # Exit Code: 0 (Thành công hoàn toàn)
   ```

---

## 5. Danh sách việc cần Codex hỗ trợ ở Phase tiếp theo (TODOs for Codex)

1. **Mapping Product DTO**: Khi Codex triển khai endpoint GET sản phẩm từ DB/SumiStore, map các trường:
   - `cost_price_vnd` → `supplierCostVnd` (chỉ gửi trong admin route có xác thực).
   - `stock_quantity` → `availableStock`.
   - `is_active` → `status`.
2. **Catalog Sync Mutation**: Nối Server Action hoặc API Route `POST /api/admin/catalog/sync` vào `AdminDataProvider.syncCatalog()`.
3. **Price Update Mutation**: Nối Server Action hoặc API Route `PATCH /api/admin/products/:id` vào `AdminDataProvider.updateProduct()`.
4. **Wallet Balance Poll**: Cung cấp endpoint lấy số dư ví đối tác kèm thời điểm cache cuối cùng để map vào `AdminWalletInfo`.


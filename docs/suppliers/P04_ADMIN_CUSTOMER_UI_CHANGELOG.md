# P04 — Multi-Supplier Admin & Customer UI Changelog (SumiStore + CanBoSo)

**Dự án**: PhoStore Monorepo
**Tác giả**: Gemini (Frontend / UI Role)
**Ngày thực hiện**: 16/11/2026
**Phạm vi**: Next.js App Router (`apps/admin`), Shared Contracts (`packages/contracts`), Admin Server Client (`packages/admin-server`), UI Components, Hooks, BFF Integration và Test Suites.

---

## 1. Tóm tắt tổng quan

Giai đoạn P04 triển khai hoàn chỉnh giao diện đa nhà cung cấp (SumiStore + CanBoSo) cho cả phân hệ Quản trị viên (Admin) và Khách hàng (Customer Storefront), tuân thủ nghiêm ngặt 2 phong cách thiết kế khác biệt:
1. **Admin (`/admin/*`)**: Giữ nguyên **Card-Based UI**, hệ thống shadow/radius, card lồng, KPI metric cards, drawer chi tiết, badge system và các luồng tác vụ hiện hữu.
2. **Customer Storefront (`/`, `/products/*`, `/cart`, `/checkout`, `/account/*`)**: Giữ nguyên **Strict Flat UI / Open Layout**, typography rõ ràng, không lồng card dashboard, không Payment/Form Card, sử dụng divider mảnh, tôn trọng nền tổ ong mờ và thumbnail full-bleed.

---

## 2. Chi tiết thay đổi theo từng file

### 2.1. Shared Contracts & Admin Server Client
- `packages/contracts/src/catalog.ts`:
  - Mở rộng `PublicCatalogProduct` với các thuộc tính tùy chọn:
    - `productType?: string | null` (`'account' | 'slot' | 'upgrade_account' | 'slot_chatgpt_business' | 'unknown'`)
    - `purchaseRequirements?: { customerEmail?: boolean; customerAccounts?: boolean; slotMonths?: boolean; allowedMonths?: readonly number[]; quantityFixed?: number; } | null`
  - Rebuilt package via `tsc -b`.

- `packages/admin-server/src/index.ts`:
  - Bổ sung 4 phương thức truy vấn và refresh cho CanBoSo vào `AdminServerClient`:
    - `getCanbosoProducts(input?: { page?: number; limit?: number })`
    - `getCanbosoBalance()`
    - `getCanbosoOrders(input?: { page?: number; limit?: number })`
    - `refreshCanboso(endpoint: 'products' | 'balance' | 'orders')`
  - Rebuilt package via `tsc -b`.

---

### 2.2. Admin BFF & Data Provider Integration
- `apps/admin/src/lib/server/admin-bff-read-handler.ts`:
  - Thêm xử lý route `suppliers/canboso/products`, `suppliers/canboso/balance`, `suppliers/canboso/orders` thông qua `AdminServerClient`.
  - Hỗ trợ pagination query params (`page`, `limit`) an toàn.

- `apps/admin/src/app/api/admin/[...path]/route.ts`:
  - Bổ sung handler POST cho `suppliers/canboso/refresh` với kiểm tra Origin, `sec-fetch-site` và CSRF token đầy đủ.

- `apps/admin/src/lib/admin-data-provider.ts`:
  - Khai báo interface và triển khai trong `LiveAdminDataProvider` cho 4 phương thức:
    - `getCanbosoProducts`, `getCanbosoBalance`, `getCanbosoOrders`, `refreshCanboso`.

---

### 2.3. Admin UI (Card-Based Design)
- `apps/admin/src/types/dashboard-view.ts`:
  - Bổ sung trường `supplier`, `supplierId`, `productType`, `purchaseRequirements` vào `AdminProduct`.

- `apps/admin/src/lib/product-view.ts`:
  - Map dữ liệu từ `CatalogProductDto` sang `AdminProduct`:
    - `supplierId`: `dto.supplier?.id || 'sumistore'`
    - `productType`: `dto.productType || 'account'`
    - `purchaseRequirements`: `dto.purchaseRequirements || null`

- `apps/admin/src/components/StatusBadge.tsx`:
  - Bổ sung `SupplierBadge`:
    - Hiển thị chip nguồn hàng SumiStore (tone `info` xanh dương) và CanBoSo (tone `purple` tím).
    - Hỗ trợ linh hoạt cả `supplierId`, `supplierName`, `supplierTitle`.
  - Bổ sung `ProductTypeBadge`:
    - Nhận diện `account` (Tài khoản), `slot` / `slot_chatgpt_business` (Slot dùng chung), `upgrade_account` (Nâng cấp chính chủ).

- `apps/admin/src/lib/formatters.ts`:
  - Loại bỏ hoàn toàn các chuỗi hardcode "SumiStore" trong:
    - `ORDER_PURCHASE_STAGE_META` (chuyển sang "nhà cung cấp / đối tác cung ứng").
    - `PURCHASE_STATE_META` (chuyển sang "đối tác cung ứng").
    - Hướng dẫn tác vụ và cảnh báo lỗi.

- `apps/admin/src/app/admin/(protected)/wallet/page.tsx`:
  - Thiết kế lại trang Ví với 2 Card riêng biệt độc lập:
    1. **SumiStore Wallet (VND)**: Hiển thị số dư VND, ngưỡng cảnh báo, kiểm tra lần cuối và giao dịch gần nhất.
    2. **CanBoSo Wallet (Multi-Currency)**: Hiển thị số dư VND, USD, USDT; nút Làm mới nguồn CanBoSo độc lập; xử lý lỗi `CANBOSO_NOT_CONFIGURED` và `CANBOSO_RATE_LIMITED` với badge cảnh báo rõ ràng.

- `apps/admin/src/components/ProductPriceDrawer.tsx`:
  - Cập nhật dòng giá vốn nhập hiển thị động: `Giá vốn nhập từ ${product.supplier?.title || 'SumiStore'}:`.
  - Bổ sung Card **"Nguồn hàng & Định dạng gói"** (Card-Based UI):
    - Hiển thị `SupplierBadge` và `ProductTypeBadge`.
    - Hiển thị Source ID (mã sản phẩm nguồn read-only).
    - Hiển thị tóm tắt các yêu cầu đầu vào từ khách hàng (email, số tháng, danh sách tài khoản).
    - Ghi chú bảo mật: dữ liệu cấu hình nguồn là read-only.

- `apps/admin/src/app/admin/(protected)/products/page.tsx`:
  - Bổ sung bộ lọc nguồn hàng `Nguồn hàng: Tất cả / SumiStore / CanBoSo` đồng bộ với URL parameter `?supplier=`.
  - Hiển thị `SupplierBadge` và `ProductTypeBadge` ngay tại cột "Tên sản phẩm" (bản Desktop) và đầu thẻ sản phẩm (bản Mobile).
  - Cập nhật KPI card subValue tổng quát ("Danh mục đối tác cung ứng").

---

### 2.4. Customer Website UI (Strict Flat UI / Open Layout)
- `apps/admin/src/components/storefront/product-purchase-requirements.tsx` (Mới):
  - Component quản lý form thu thập thông tin động theo Strict Flat UI (không card lồng, typography sắc nét, border viền mảnh `slate-200`, open layout).
  - Hỗ trợ đầy đủ ma trận yêu cầu mua:
    - `slot_chatgpt_business`: Email nhận kích hoạt + Selector số tháng (`1, 3, 6, 12` tháng).
    - `slot`: Email nhận kích hoạt.
    - `upgrade_account`: Danh sách $N$ ô nhập tài khoản tương ứng chính xác số lượng đặt hàng (`quantity`).
    - `normal` / `account`: Tự động ẩn, không đòi hỏi trường thừa.
    - `unknown`: Cảnh báo trung thực "Sản phẩm cần hỗ trợ kỹ thuật viên trước khi hoàn tất giao dịch trực tuyến".
  - Cam kết bảo mật hiển thị trực tiếp: "Chúng tôi không bao giờ yêu cầu mật khẩu email hay mã xác thực OTP của bạn."
  - Hàm kiểm tra tính hợp lệ `validatePurchaseInputs` hỗ trợ inline errors.

- `apps/admin/src/components/storefront/product-purchase-actions.tsx`:
  - Tích hợp `ProductPurchaseRequirements` ngay phía trên cụm nút hành động.
  - Chặn nhấn "Thêm vào giỏ" và "Mua ngay" nếu input chưa điền đủ hoặc sai định dạng.
  - Vô hiệu hóa hành động đặt mua tự động nếu sản phẩm thuộc loại `unknown`.

- `apps/admin/src/lib/cart-context.tsx`:
  - Mở rộng `CartItem` và `CheckoutDraft` với các trường `productType`, `purchaseRequirements`, `purchaseInputs`.
  - Lưu giữ thông tin kích hoạt trong in-memory state và `sessionStorage` ngắn hạn, tránh lộ lọt qua `localStorage`.

- `apps/admin/src/components/checkout/cart-view.tsx`:
  - Hiển thị thông tin tóm tắt kích hoạt (email, số tháng, số lượng tài khoản) bên dưới từng sản phẩm trong giỏ hàng.

- `apps/admin/src/components/checkout/checkout-view.tsx`:
  - Hiển thị khối xem lại thông tin kích hoạt đã cung cấp trong Open Flat layout.
  - Khớp nối validation trước khi gọi tạo checkout.

- `apps/admin/src/lib/checkout-client.ts`:
  - Bổ sung thông điệp tiếng Việt thân thiện cho các mã lỗi CanBoSo:
    - `CANBOSO_PURCHASE_INPUT_UI_REQUIRED`: Yêu cầu nhập thông tin kích hoạt trước khi thanh toán.
    - `CANBOSO_PURCHASE_DISABLED`: Chức năng mua tự động CanBoSo đang tạm dừng an toàn.
    - `CANBOSO_RATE_LIMITED`: Hệ thống kết nối nhà cung cấp đang bị giới hạn tốc độ.
    - `CANBOSO_NOT_CONFIGURED`: Chưa thiết lập kết nối hoàn chỉnh.

- `apps/admin/src/app/account/orders/[id]/page.tsx`:
  - Tách bạch trạng thái mua nguồn:
    - Khi `order.purchaseState === 'RECONCILING'`: Hiển thị thông báo "Nhà cung cấp đang xử lý đơn hàng" với hướng dẫn thời gian xử lý dự kiến 5-30 phút; không để khách hàng hiểu lầm là lỗi hệ thống.
    - Khi `order.purchaseState === 'PURCHASE_FAILED'`: Hiển thị thông báo cần hỗ trợ đối soát nguồn.
  - Bước 2 trong tiến trình Milestone hiển thị rõ "Nhà cung cấp đang xử lý" khi trạng thái là `RECONCILING`.
  - Nút tải gói tài nguyên `.ZIP` được khóa an toàn, chỉ bật khi `delivery?.access === 'AVAILABLE'` đã được backend xác nhận.

---

### 2.5. Kiểm thử tự động (Automated UI Tests)
- `apps/admin/src/components/storefront/product-purchase-requirements.test.ts`:
  - 8 test cases kiểm thử:
    1. Sản phẩm normal/account không cần input phụ.
    2. Sản phẩm slot bắt buộc email hợp lệ, báo lỗi khi format sai.
    3. Sản phẩm slot_chatgpt_business bắt buộc email và thời hạn hợp lệ.
    4. Sản phẩm upgrade_account bắt buộc đủ số tài khoản theo quantity, cấm rỗng, cấm trùng lặp.
    5. Sản phẩm unknown chặn đặt hàng với thông báo rõ ràng.
    6. Render null cho sản phẩm không yêu cầu input.
    7. Render Strict Flat UI với email input, slot buttons và cam kết bảo mật không đòi hỏi OTP/mật khẩu.
    8. Render đúng $N$ ô nhập tài khoản tương ứng với quantity.
- `apps/admin/src/lib/multi-supplier-ui.test.ts`:
  - 3 test cases kiểm thử `SupplierBadge`, `ProductTypeBadge` và xác thực không còn hardcode "SumiStore" trong stage/state meta.

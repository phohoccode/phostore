# PhoStore — Báo Cáo Kiểm Thử Giao Diện Vuavia (UI QA Report)

**Ngày thực hiện**: 19/11/2026 (Asia/Saigon)
**Tác giả**: Gemini (Frontend UI/UX & QA Role)
**Phạm vi**: Next.js App Router (`apps/admin`), Admin BFF, Data Provider, Components, Hooks, View Models, Responsive Design, Bảo mật và Hồi quy.

---

## 1. Tóm tắt Kết quả Kiểm thử

| Hạng mục kiểm thử | Công cụ / Lệnh thực hiện | Kết quả thực tế | Ghi chú |
|---|---|:---:|---|
| **TypeScript Typecheck (Admin)** | `pnpm --filter @sumistore/admin typecheck` | **PASS** | 0 lỗi; tuân thủ nghiêm ngặt strict mode. |
| **TypeScript Typecheck (Monorepo)** | `pnpm typecheck` | **PASS** | Toàn bộ 16 packages trong workspace đều PASS. |
| **Production Build (Next.js)** | `pnpm --filter @sumistore/admin build` | **PASS** | 53/53 routes biên dịch thành công; SSR, SSG và standalone bundle hoàn tất. |
| **Wallet View Model Unit Tests** | `pnpm --filter @sumistore/admin exec tsx --tsconfig tsconfig.json --test src/lib/supplier-wallet-view-model.test.ts` | **PASS (9/9)** | Bao gồm 3 tests chuyên sâu mới cho Vuavia wallet view model. |
| **Catalog Query Unit Tests** | `pnpm --filter @sumistore/admin exec tsx --tsconfig tsconfig.json --test src/lib/catalog-query.test.ts` | **PASS (3/3)** | Bao gồm test round-trip query parameter `?supplier=vuavia`. |
| **Catalog Supplier Contract Tests** | `pnpm --filter @sumistore/admin exec tsx --tsconfig tsconfig.json --test src/lib/catalog-supplier-contract.test.ts` | **PASS (4/4)** | Bao gồm test `productView` và data provider hỗ trợ nguồn Vuavia & `deliveryType`. |
| **Toàn bộ Wallet Suite** | `pnpm --filter @sumistore/admin exec tsx --tsconfig tsconfig.json --test "src/lib/*wallet*.test.ts"` | **PASS (24/24)** | Không có hồi quy trên ví SumiStore và CanBoSo. |
| **Toàn bộ Catalog Suite** | `pnpm --filter @sumistore/admin exec tsx --tsconfig tsconfig.json --test "src/lib/*catalog*.test.ts"` | **PASS (25/25)** | Đồng bộ, sync polling và bộ lọc catalog chạy chuẩn xác. |
| **Admin Server SDK Suite** | `pnpm --filter @sumistore/admin-server exec tsx --test --test-concurrency=1 src/*.test.ts` | **PASS (20/20)** | Các method SDK Vuavia kết nối đúng contract API. |
| **Git Diff Whitespace Check** | `git diff --check` | **PASS** | 0 lỗi ký tự thừa hoặc thụt lề sai. |
| **Kiểm tra Rò rỉ Thông tin Bí mật** | Quét mã nguồn và bundle | **PASS** | Không có `VUAVIA_API_KEY`, raw credentials hoặc chuỗi nhạy cảm trên browser. |

---

## 2. Chi tiết Kiểm thử Từng Phân Hệ

### 2.1. Quản lý Ví Nhà Cung Cấp (`/admin/wallet`)
- **Hiển thị Số dư Đơn vị Nguồn**:
  - Dữ liệu trả về `money: { amount: '1500000', currency: 'UNVERIFIED' }`.
  - Kết quả hiển thị: `1.500.000` kèm chú thích *"Chưa xác minh (UNVERIFIED) - Không quy đổi gộp vào tổng VND"*.
  - **Xác nhận**: Tuyệt đối KHÔNG xuất hiện ký hiệu `₫` hay `VND` bên cạnh số dư Vuavia.
- **Trạng thái Hết Số dư**:
  - Khi `amount: '0'`, trạng thái chuyển sang badge đỏ *"Hết số dư"*, `isPrimaryZero = true`.
- **Trạng thái Chưa Cấu Hình**:
  - Khi chưa cấu hình key trên server, thẻ hiển thị *"Chưa cấu hình"* kèm hướng dẫn cấu hình `VUAVIA_API_KEY`.
- **Xử lý Lỗi Tách Biệt**:
  - Lỗi `VUAVIA_AUTH_FAILED` (401/403) hiển thị rõ lỗi xác thực trên thẻ ví nhưng **KHÔNG kích hoạt đăng xuất phiên làm việc của Admin**.
  - Lỗi `VUAVIA_RATE_LIMITED` (429) hiển thị nhãn *"Giới hạn tần suất"* và tự động chờ hết cooldown.
- **Chống Request Storm & Click Đúp**:
  - Nút Làm mới có state `isRefreshing`, chặn double-click bằng `ref` và gate `vuaviaGate`.

### 2.2. Quản lý Kho Hàng & Catalog Sản phẩm (`/admin/products`)
- **Bộ lọc Nguồn hàng**:
  - Dropdown có đầy đủ 4 tùy chọn: *Tất cả nguồn hàng / SumiStore / CanBoSo / Vuavia*.
  - Chọn "Vuavia" -> URL cập nhật `?supplier=vuavia` -> gọi API `getCatalogProducts({ supplierId: 'vuavia' })`.
- **Badge Định danh**:
  - Sản phẩm Vuavia hiển thị chip `Vuavia` (tone `brand` tím đậm) nổi bật, dễ nhìn.
  - Hình thức giao hàng nguồn hiển thị chip `Giao tự động` (xanh lá) cho `AUTO`, hoặc `Giao thủ công` (vàng hổ phách) cho `MANUAL`.
- **Drawer Chỉnh sửa Giá Bán**:
  - Dòng giá vốn hiển thị đúng: *"Giá vốn nhập từ Vuavia: [Số tiền] ₫"*.
  - Phân biệt rõ giá vốn nhập và giá bán PhoStore; trường giá vốn là read-only.
  - Khối thông tin nguồn hiển thị Source ID và ghi chú: *"Sản phẩm tiêu chuẩn, không yêu cầu thông tin phụ trợ"*.
- **Đồng bộ Catalog (Sync)**:
  - Khi kích hoạt đồng bộ, hiển thị thông báo tiến trình *"Vuavia: Trang X, Y sản phẩm"*.
  - Thất bại hoặc timeout không xóa trắng danh sách sản phẩm hiện tại trong UI.

### 2.3. Đơn Hàng & Đối Soát (`/admin/orders`, `/admin/fulfillment`)
- **Phân biệt Mã đơn**:
  - Mã đơn khách: `#PS-...` (PhoStore Public Code).
  - Mã đơn đối tác nguồn: mã số nguyên từ Vuavia (ví dụ `10234`).
  - Hai trường được hiển thị ở các ô riêng biệt, không bị nhầm lẫn.
- **Bảo mật Dữ liệu Bàn giao**:
  - Không render chuỗi `deliveredItems` (tài khoản/mật khẩu) trên bảng Admin, logs hay HTML tĩnh.
  - Thao tác đối soát yêu cầu quyền OWNER và nhập chứng từ xác nhận có kiểm tra format.

### 2.4. Customer Storefront & Luồng Mua Hàng
- **Catalog & Trang Chi Tiết**:
  - Sản phẩm Vuavia đã publish xuất hiện bình thường trong danh mục PhoStore.
  - Khách hàng mua theo giá bán PhoStore; không hiển thị giá vốn nguồn hoặc tên nhà cung cấp ra ngoài storefront.
  - Nút "Thêm vào giỏ" và "Mua ngay" không đòi hỏi các form nhập email/tài khoản thừa như CanBoSo slot.
- **Trang Chi Tiết Đơn Hàng (`/account/orders/[id]`)**:
  - Đơn hàng ở trạng thái `RECONCILING` hiển thị: *"Nhà cung cấp đang xử lý đơn hàng"*.
  - Nút tải tài nguyên được bảo vệ bằng token và quyền truy cập (`access === 'AVAILABLE'`), chỉ hiển thị khi đơn đã `DELIVERED`.

---

## 3. Kiểm tra Responsive & A11y

| Kích thước màn hình | Thiết bị mô phỏng | Đánh giá hiển thị |
|---|---|---|
| **320px** | Mobile siêu nhỏ (iPhone SE cũ) | Grid ví xếp chồng 1 cột; bảng sản phẩm chuyển sang thẻ mobile gọn gàng; không tràn ngang (no horizontal overflow). |
| **375px - 390px** | iPhone 13/14/15/16 | Bố cục thoáng, khoảng đệm hợp lý, nút bấm tối thiểu 44px chống chạm nhầm. |
| **768px** | iPad / Máy tính bảng | Grid ví hiển thị 2 cột cân đối; filter bar co giãn mượt mà. |
| **1024px - 1440px** | Desktop / Laptop | Grid ví 3 cột đầy đủ (SumiStore, CanBoSo, Vuavia); bảng sản phẩm hiển thị đầy đủ các cột và badge. |

---

## 4. Kiểm tra Không Hồi Quy (Non-Regression)

- **SumiStore**: Toàn bộ luồng ví VND, catalog, check stock, sync và mua hàng cũ hoạt động bình thường, không suy giảm tính năng.
- **CanBoSo**: Form thu thập yêu cầu mua hàng động (`slot_chatgpt_business`, `slot`, `upgrade_account`), ví đa tệ VND/USD/USDT và tỷ giá giữ nguyên vẹn 100%.
- **Telegram Bot & Kênh Bán Hàng**: Các bộ lọc kênh (`WEBSITE`, `TELEGRAM_QR`, `TELEGRAM_STARS`) hoạt động độc lập, không bị ảnh hưởng bởi việc thêm nguồn Vuavia.
- **PayOS VietQR**: Luồng tạo mã thanh toán, countdown hết hạn và webhook xác minh biên nhận không bị can thiệp.

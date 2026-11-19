# PhoStore — Báo Cáo Triển Khai Giao Diện Vuavia (UI Implementation Report)

**Ngày thực hiện**: 19/11/2026 (Asia/Saigon)
**Tác giả**: Gemini (Frontend UI/UX Role)
**Phạm vi**: Next.js App Router (`apps/admin`), Admin BFF Integration, Data Provider, Components, Hooks, View Models, QA & Tests.
**Nguyên tắc**: Dữ liệu thật từ backend Fastify API V1; không mock; không live purchase; giữ nguyên 2 hệ thiết kế Admin Card-Based & Customer Strict Flat.

---

## 1. Tóm tắt kết quả triển khai

Giao diện tích hợp nhà cung cấp **Vuavia** đã được triển khai hoàn chỉnh vào cả phân hệ Quản trị viên (Admin Dashboard) và Website Khách hàng (Customer Storefront) của PhoStore. Hệ thống hiện hoạt động nhất quán như một nhà cung cấp thứ ba bổ sung bên cạnh **SumiStore** và **CanBoSo**, mà không làm xáo trộn bất kỳ luồng nghiệp vụ hiện hữu nào.

### Các thành tựu kỹ thuật cốt lõi:
1. **Admin Provider & BFF Integration**:
   - Mở rộng `AdminDataProvider` và `LiveAdminDataProvider` với đầy đủ 8 phương thức typed truy xuất trạng thái, số dư, danh mục sản phẩm, đơn hàng, chi tiết đơn, đối soát và refresh của Vuavia.
   - Kết nối liền mạch với các endpoint backend qua BFF `/api/admin/suppliers/vuavia/*` với cơ chế xác thực HttpOnly Session, RBAC và CSRF token bảo mật.
2. **Quản lý Ví Nhà Cung Cấp (`/admin/wallet`)**:
   - Xây dựng View Model chuẩn hóa `toVuaviaWalletViewModel` với logic tuân thủ nghiêm ngặt: **Đơn vị tiền tệ chưa xác minh (UNVERIFIED) -> Không bao giờ tự động gắn ký hiệu `₫` hay `VND`**.
   - Bổ sung Card thứ 3 **Vuavia Wallet Card** trên trang quản lý ví theo layout 3 cột linh hoạt (`grid-cols-1 md:grid-cols-2 lg:grid-cols-3`), có khả năng làm mới độc lập, cooldown chống click đúp, tách biệt hoàn toàn lỗi 401/403 của supplier khỏi phiên đăng nhập Admin.
3. **Quản lý Kho Hàng & Catalog (`/admin/products`)**:
   - Thêm lựa chọn `Vuavia` vào bộ lọc Nguồn hàng (`SupplierFilter`) trên giao diện Desktop & Mobile, đồng bộ qua URL parameter `?supplier=vuavia`.
   - Bổ sung nhận diện thương hiệu `Vuavia` trong `SupplierBadge` (tone `brand` tương phản cao) và bổ sung `DeliveryTypeBadge` phản ánh hình thức giao nguồn `AUTO` (Giao tự động) hoặc `MANUAL` (Giao thủ công).
   - Tích hợp Vuavia vào bộ điều phối đồng bộ danh mục (`useProductSync` & `catalog-supplier-sync`), kích hoạt đúng route `POST /admin/catalog/suppliers/vuavia/sync` với timeout dài 125s.
   - Nâng cấp Drawer chỉnh sửa giá bán (`ProductPriceDrawer`): hiển thị nhãn giá vốn linh hoạt theo nguồn Vuavia, hiển thị badge định dạng giao hàng, phân biệt rõ giá vốn nguồn và giá bán PhoStore.
4. **Theo dõi Đơn Hàng & Đối Soát Fulfillment (`/admin/orders`, `/admin/fulfillment`)**:
   - Phân biệt rõ mã đơn PhoStore (`publicCode`, `#PS-...`) và mã đơn đối tác nguồn (`externalId` / `supplierRef`), ngăn chặn nhầm lẫn mã vận hành.
   - Giữ nguyên cơ chế bảo mật: không bao giờ render raw payload credentials hoặc chuỗi tài khoản/mật khẩu trong bảng hoặc console.
5. **Customer Storefront & Checkout Chung**:
   - Sản phẩm nguồn Vuavia được bán thông qua Catalog PhoStore đã publish; khách hàng thanh toán theo giá bán PhoStore, không dùng giá nhập.
   - Luồng Giỏ hàng, Đặt hàng, VietQR PayOS, khôi phục đơn và nhận hàng qua Token bảo mật dùng chung 100% kiến trúc của PhoStore; không tạo checkout riêng cho Vuavia.
   - Trạng thái `RECONCILING` / manual pending hiển thị rõ ràng: *"Nhà cung cấp đang xử lý đơn hàng"*; chỉ mở quyền tải bản quyền khi đơn đã sang `DELIVERED`.

---

## 2. Chi tiết các File đã Thay Đổi

| STT | Đường dẫn file | Nội dung thay đổi |
|---|---|---|
| 1 | `apps/admin/src/lib/admin-data-provider.ts` | Import DTOs Vuavia từ `@sumistore/contracts`. Bổ sung 8 phương thức `getVuaviaStatus`, `getVuaviaBalance`, `getVuaviaProducts`, `getVuaviaOrders`, `getVuaviaOrder`, `getVuaviaReconciliation`, `refreshVuavia`, `bindVuaviaReference` vào interface `AdminDataProvider` và class `LiveAdminDataProvider`. Mở rộng `supplierId` chấp nhận `'vuavia'` trong `getCatalogProducts` và `getCatalogProductStats`. |
| 2 | `apps/admin/src/lib/supplier-wallet.ts` | Import `VuaviaReadSnapshot`. Mở rộng `SupplierWalletViewModel.supplierId` hỗ trợ `'vuavia'`. Xây dựng hàm chuẩn hóa `toVuaviaWalletViewModel`: định dạng raw amount, cấm tự ý gán `₫` khi currency là `UNVERIFIED`, hỗ trợ giải thích rõ ràng không gộp vào tổng VND, phân loại lỗi auth 503, rate limit 429 và lưu vết dữ liệu cũ (stale retention). |
| 3 | `apps/admin/src/components/StatusBadge.tsx` | Cập nhật `SupplierBadge`: nhận diện `vuavia` (tone `brand`, nhãn `Vuavia`). Bổ sung component `DeliveryTypeBadge` hiển thị hình thức giao hàng nguồn (`AUTO` -> Giao tự động / tone success, `MANUAL` -> Giao thủ công / tone warning). |
| 4 | `apps/admin/src/app/admin/(protected)/wallet/page.tsx` | Bổ sung state độc lập (`vuaviaSnapshot`, `isVuaviaLoading`, `isVuaviaRefreshing`, `vuaviaError`, `vuaviaCooldown`, `vuaviaGate`), hàm `readVuavia` và `refreshVuavia`. Tích hợp Vuavia Wallet Card vào layout grid 3 cột responsive, hỗ trợ skeleton loading và periodic polling 60s. |
| 5 | `apps/admin/src/lib/catalog-query.ts` | Mở rộng kiểu `SupplierFilter` gồm `'ALL' \| 'sumistore' \| 'canboso' \| 'vuavia'`. Cập nhật `parseCatalogQuery` để nhận diện parameter `?supplier=vuavia` và xử lý category cô lập an toàn. |
| 6 | `apps/admin/src/components/products/ProductFilters.tsx` | Thêm `<option value="vuavia">Vuavia</option>` vào selector Nguồn hàng. |
| 7 | `apps/admin/src/types/dashboard-view.ts` | Thêm trường tùy chọn `deliveryType?: 'AUTO' \| 'MANUAL' \| string` vào `AdminProduct`. |
| 8 | `apps/admin/src/lib/product-view.ts` | Map trường `deliveryType` từ DTO nguồn sang `AdminProduct`. |
| 9 | `apps/admin/src/lib/catalog-supplier-sync.ts` | Bổ sung mã lỗi `VUAVIA_NOT_CONFIGURED`, `VUAVIA_REFRESH_COOLDOWN`, `VUAVIA_SNAPSHOT_NOT_AVAILABLE` cho luồng trigger sync Vuavia. |
| 10 | `apps/admin/src/lib/use-product-sync.ts` | Cập nhật danh sách nhà cung cấp khi chọn `ALL` thành `['sumistore', 'canboso', 'vuavia']`. Cập nhật hiển thị tiến trình và thông báo lỗi riêng biệt cho Vuavia. |
| 11 | `apps/admin/src/components/ProductPriceDrawer.tsx` | Import `DeliveryTypeBadge`. Hiển thị nhãn giá vốn động: `Giá vốn nhập từ ${product.supplier?.title || (product.supplierId === 'vuavia' ? 'Vuavia' : ...)}:`. Hiển thị badge hình thức giao hàng nguồn nếu có. |
| 12 | `apps/admin/src/components/products/ProductTable.tsx` | Thêm `DeliveryTypeBadge` bên cạnh `SupplierBadge` và `ProductTypeBadge` tại cột Tên sản phẩm trên Desktop. |
| 13 | `apps/admin/src/components/products/ProductMobileCards.tsx` | Thêm `DeliveryTypeBadge` vào thẻ sản phẩm mobile. |
| 14 | `apps/admin/src/lib/supplier-wallet-view-model.test.ts` | Thêm 3 bài unit test cho `toVuaviaWalletViewModel`: kiểm tra balance unverified, zero balance, unconfigured state, auth error 503, rate limit 429 và stale retention. |
| 15 | `apps/admin/src/lib/catalog-query.test.ts` | Thêm bài test kiểm tra round-trip query parameter `?supplier=vuavia`. |
| 16 | `apps/admin/src/lib/catalog-supplier-contract.test.ts` | Thêm bài test kiểm tra `productView` và data provider hỗ trợ nguồn Vuavia cùng thuộc tính `deliveryType`. |

---

## 3. Ảnh hưởng Giao diện & Trải nghiệm Người dùng (UX)

### 3.1. Phân hệ Admin Dashboard (Card-Based UI)
- **Trang Ví (`/admin/wallet`)**:
  - Giao diện 3 Card ngang bằng nhau trên màn hình lớn (SumiStore VND, CanBoSo Đa Tệ, Vuavia Đơn Vị Nguồn).
  - Thẻ Vuavia thể hiện rõ ràng: Con số số dư nguyên bản, đơn vị tiền tệ "Chưa xác minh (UNVERIFIED)", cảnh báo ghi rõ không gộp vào tổng tài sản VND.
  - Nút "Kiểm tra" / "Làm mới" có hiệu ứng xoay, disable chống click lặp và tôn trọng cooldown 60s của Fastify API.
- **Trang Kho Hàng (`/admin/products`)**:
  - Quản trị viên dễ dàng lọc riêng các sản phẩm thuộc nguồn Vuavia bằng cách chọn "Vuavia" tại dropdown Nguồn hàng.
  - Bảng hiển thị chip `Vuavia` (màu tím thương hiệu / emerald rõ nét), kèm chip `Giao tự động` (màu xanh lá) hoặc `Giao thủ công` (màu hổ phách) giúp nhân viên vận hành nhận biết ngay lập tức bản chất sản phẩm.
  - Nút Đồng bộ (Sync) catalog hoạt động chính xác cho cả chế độ Tất cả nguồn hàng và khi lọc riêng Vuavia.

### 3.2. Phân hệ Khách hàng (Strict Flat UI / Open Layout)
- **Storefront & Trang Chi Tiết Sản Phẩm**:
  - Sản phẩm hiển thị phẳng, sạch sẽ, không lộ tên nhà cung cấp nguồn.
  - Giá bán là giá VND do Admin quy định; thông tin tồn kho và tình trạng khả dụng do backend PhoStore kiểm soát.
  - Không có các trường nhập liệu dư thừa gây phiền hà khách hàng; nút Đặt mua hoạt động nhanh gọn.
- **Chi Tiết Đơn Hàng (`/account/orders/[id]`)**:
  - Đơn hàng mới thanh toán đang chờ Worker xử lý hoặc nhà cung cấp giao hiển thị trạng thái chuẩn mực: *"Nhà cung cấp đang xử lý đơn hàng"* kèm ghi chú thời gian dự kiến (5-30 phút).
  - Nút tải tệp bản quyền chỉ xuất hiện khi trạng thái đơn đạt `DELIVERED`, ngăn chặn triệt để tình trạng khách tải tệp rỗng hoặc lộ dữ liệu chưa sẵn sàng.

---

## 4. Các Giới hạn Vận hành Cần Ghi Nhận

1. **Live Purchase Mặc định Tắt**: Theo đúng thiết kế bảo mật của Codex, hệ thống hiện giữ `vuavia_purchase_control.enabled=false`. Mọi thao tác Admin chỉ dừng ở mức xem số dư, đồng bộ danh mục, quản lý giá và xem đơn. Tuyệt đối chưa có luồng gọi `POST /api/v2/orders` thật đến Vuavia.
2. **Tiền tệ UNVERIFIED**: Backend lưu nhận tiền tệ nguồn là `UNVERIFIED`. Giao diện Frontend tuyệt đối không tự ý cộng dồn số dư này vào tổng tài sản VND của PhoStore để tránh sai lệch kế toán.
3. **Phê duyệt Bán Hàng**: Đã bổ sung công tắc Vuavia tại `/admin/settings` và hộp thoại OWNER xác nhận VND, mua bằng ví thật và thông tin đối chiếu lần đầu. Endpoint `/admin/catalog/suppliers/vuavia/sales` thực hiện bật/tắt sau kiểm tra readiness; thiếu phê duyệt trả HTTP 409 `VUAVIA_APPROVAL_REQUIRED`. ADMIN/OWNER được tắt, chỉ OWNER được bật. Chi tiết contract và QA đợt bổ sung ở [IMPLEMENTATION_REPORT.md, mục 9](./IMPLEMENTATION_REPORT.md#9-bổ-sung-công-tắc-vuavia-theo-yêu-cầu-tiếp-theo). Chưa bật mua thật trong quá trình triển khai.

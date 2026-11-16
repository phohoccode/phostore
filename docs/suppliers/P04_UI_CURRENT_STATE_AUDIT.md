# P04 — Audit Giao Diện Thực Tế & Đánh Giá Hiện Trạng

**Dự án**: PhoStore Monorepo
**Mục tiêu**: Hỗ trợ đa nhà cung cấp (SumiStore + CanBoSo), hiển thị trạng thái mua/giao đúng bản chất kỹ thuật, thu thập Dynamic Purchase Requirements trên Customer UI; bảo tồn 2 hệ thiết kế độc lập (Admin Card-Based UI vs Customer Strict Flat UI).
**Ngày thực hiện**: 2026-11-16
**Trạng thái cơ sở**: P01 (Multi-Supplier Architecture), P02 (CanBoSo Read-only Integration), P03 (CanBoSo Purchase & Fulfillment - live purchase disabled).

---

## 1. Cấu Trúc Tuyến Đường & Tệp Giao Diện Thực Tế

Hệ thống PhoStore sử dụng Next.js App Router kết hợp cả Admin và Customer trong cùng ứng dụng `apps/admin`:

### 1.1 Quản trị Admin (`/admin/*`) — Card-Based UI
- **Catalog / Danh sách sản phẩm**: `apps/admin/src/app/admin/(protected)/products/page.tsx`
  - Cấu trúc: PageHeader, KpiCard (4 thẻ chỉ số), Filter tabs, Bảng sản phẩm Card/Table desktop, Grid Cards mobile, Pagination.
  - Hiện tại: Đang gắn cứng với danh mục SumiStore (`subValue="Danh mục đối tác SumiStore"`), chưa có bộ lọc nhà cung cấp (Supplier Filter).
- **Drawer chỉnh sửa sản phẩm**: `apps/admin/src/components/ProductPriceDrawer.tsx`
  - Cấu trúc: Drawer trượt phải với các Card bo tròn, phần giá bán, giá vốn, tỷ suất lợi nhuận, upload ảnh sản phẩm.
  - Hiện tại: Nhãn giá vốn bị hardcode: `Giá vốn nhập từ SumiStore:`. Chưa có card thông tin chi tiết nguồn hàng (Supplier ID, Product Type, Purchase Requirements).
- **Ví & Số dư nhà cung cấp**: `apps/admin/src/app/admin/(protected)/wallet/page.tsx`
  - Cấu trúc: `WalletBalanceCard.tsx`, Card sao kê lịch sử `sumistore.me`.
  - Hiện tại: Chỉ hiển thị ví SumiStore VND. Backend Fastify đã có `/admin/suppliers/canboso/balance` và refresh endpoint nhưng UI chưa tích hợp.
- **Danh sách đơn hàng & Drawer chi tiết**:
  - `apps/admin/src/app/admin/(protected)/orders/page.tsx`
  - `apps/admin/src/components/OrdersTable.tsx`
  - `apps/admin/src/components/OrderDetailDrawer.tsx`
- **Fulfillment & Quản trị đối soát**:
  - `apps/admin/src/app/admin/(protected)/fulfillment/page.tsx`
  - `apps/admin/src/components/FulfillmentDetailDrawer.tsx`
  - `apps/admin/src/components/OrderResolutionDrawer.tsx`
  - `apps/admin/src/lib/admin-display.ts`: Xử lý nhãn kênh (`salesChannelLabel`, `deliveryChannelLabel`, `deliverySecurityDescription`). Đã tách đúng `WEBSITE` vs `TELEGRAM` nhưng copy tiến trình mua nguồn ở một số nơi vẫn còn nhắc tên cứng "SumiStore".

### 1.2 Khách hàng (`/`, `/products`, `/products/[slug]`, `/cart`, `/checkout`, `/account/*`) — Strict Flat UI / Open Layout
- **Trang chủ & Danh mục**:
  - `apps/admin/src/app/page.tsx`
  - `apps/admin/src/app/products/page.tsx`
  - `apps/admin/src/components/storefront/product-grid.tsx`
  - `apps/admin/src/components/storefront/product-card.tsx`
- **Chi tiết sản phẩm**: `apps/admin/src/app/products/[slug]/page.tsx`
  - Cấu trúc: Split layout mở, Gallery bên trái (16:10 object-contain), Thông tin mua hàng & Price Box phẳng bên phải, Action buttons, Markdown description bên dưới.
  - Component hành động mua: `apps/admin/src/components/storefront/product-purchase-actions.tsx`. Hiện tại chỉ có stepper số lượng (Quantity Stepper), chưa có form thu thập Dynamic Purchase Requirements.
- **Giỏ hàng**:
  - `apps/admin/src/app/cart/page.tsx`
  - `apps/admin/src/components/checkout/cart-view.tsx`
  - `apps/admin/src/lib/cart-context.tsx`: Lưu trữ giỏ hàng, `CartItem` và `CheckoutDraft` hiện chưa chứa metadata input động của khách (`customerEmail`, `slotMonths`, `customerAccounts`).
- **Thanh toán**:
  - `apps/admin/src/app/checkout/page.tsx`
  - `apps/admin/src/app/checkout/[token]/page.tsx`
  - `apps/admin/src/components/checkout/checkout-view.tsx`
  - `apps/admin/src/components/checkout/checkout-payment-view.tsx`
  - `apps/admin/src/lib/checkout-client.ts`: Client gọi `/api/checkout` và `/api/checkout/quote`.
- **Đơn hàng khách hàng**:
  - `apps/admin/src/app/account/orders/page.tsx`
  - `apps/admin/src/app/account/orders/[id]/page.tsx`
  - `apps/admin/src/components/customer-auth/account-payment-card.tsx` (hiển thị VietQR canvas và countdown)

### 1.3 Lớp BFF & Client Integration
- **Next.js BFF Handler**: `apps/admin/src/app/api/admin/[...path]/route.ts` và `apps/admin/src/lib/server/admin-bff-read-handler.ts`.
- **Client SDK Wrapper**: `packages/admin-server/src/index.ts` (`AdminServerClient`).
- **Data Provider**: `apps/admin/src/lib/admin-data-provider.ts` (`AdminDataProvider`, `LiveAdminDataProvider`).

---

## 2. Đối Chiếu Hợp Đồng P01–P03 & Bằng Chứng API

1. **Hợp đồng CanBoSo normalized (`packages/sumistore/src/canboso/*`)**:
   - `CanbosoProductType`: `'account' | 'slot' | 'upgrade_account'`.
   - `CanbosoPurchaseRequirements`: `{ customerEmail?: boolean, customerAccounts?: boolean, slotMonths?: boolean, quantityFixed?: number, allowedMonths?: readonly number[] }`.
   - `SupplierOfferSnapshot`: Giữ nguyên số thập phân nguyên bản của giá nguồn `price: { amount: string, currency: string }`, `metadata: { purchaseSupported: boolean, purchaseRequirements?: ... }`.
   - `SupplierWallet`: `{ money: SupplierMoney, balanceVnd?: string, balanceUsd?: string, usdtBalance?: string, usdRate?: string, updatedAt: string }`. Không được quy đổi gộp USD và VND thành một con số.
2. **State Machine P03 (`docs/suppliers/P03_PURCHASE_STATE_MACHINE.md`)**:
   - `PURCHASED`: Chỉ khi nhận được bản quyền thật đã được mã hóa an toàn.
   - `RECONCILING` với outcome `PENDING`: Biểu thị nhà cung cấp đang xử lý thủ công (manual processing), KHÔNG phải thất bại và KHÔNG tự ý mua lại. Copy UI: *"Nhà cung cấp đang xử lý đơn"*.
   - Khách hàng delivery: `NOT_READY` -> `DELIVERING` -> `DELIVERED`. `supplier paid != customer delivered`. Không hiển thị nút tải gói dữ liệu khi chưa có entitlement hợp lệ.
3. **Kênh đặt hàng & Kênh giao hàng (`packages/contracts/src/channels.ts`)**:
   - Kênh đặt: `WEBSITE`, `TELEGRAM_QR`, `TELEGRAM_STARS`.
   - Kênh giao: `WEBSITE`, `TELEGRAM`.
   - `telegram-buyer` là tên endpoint của nhà cung cấp CanBoSo, tuyệt đối không được coi là sales_channel hay delivery_channel. Đơn Website phải bàn giao trên Website.

---

## 3. Khoảng Trống (Gaps) Xác Minh Được

1. **Admin Catalog & Product Edit**:
   - Bảng sản phẩm Admin thiếu Badge định danh nhà cung cấp (`SupplierBadge`), thiếu bộ lọc theo nhà cung cấp.
   - `ProductPriceDrawer` hardcode tên "SumiStore" tại nhãn giá vốn và thiếu Card thông tin metadata nguồn (loại sản phẩm, yêu cầu khách hàng, mã nguồn `externalId`).
   - `LiveAdminDataProvider` và `admin-bff-read-handler.ts` chưa nối với các endpoint CanBoSo read-only mà Fastify đã cung cấp (`/admin/suppliers/canboso/products`, `/admin/suppliers/canboso/balance`, `/admin/suppliers/canboso/orders`, `/admin/suppliers/canboso/refresh`).
2. **Admin Wallet**:
   - Trang `/admin/wallet` chỉ hiển thị ví SumiStore; chưa hiển thị ví CanBoSo (số dư gốc, tiền tệ, tỷ giá, trạng thái đồng bộ và nút làm mới số dư).
3. **Customer Dynamic Purchase Requirements**:
   - `product-purchase-actions.tsx` chỉ có bộ chọn số lượng. Khi sản phẩm thuộc loại `slot_chatgpt_business`, catalog `slot`, hoặc `upgrade_account`, khách hàng không có giao diện nhập email hoặc tài khoản.
   - Giỏ hàng (`CartItem`) và checkout draft (`CheckoutDraft`) chưa có trường lưu trữ tạm thời các thông tin cấu hình này.
   - Fastify API hiện tại (`apps/api/src/server.ts`) có schema `publicCheckoutBody` là `.strict()` và chỉ nhận `{ productToken, productId, checkoutKey, idempotencyKey, quantity, quoteToken }`. Backend DB trigger (`guard_canboso_order_snapshot`) đang chủ động chặn các đơn hàng CanBoSo cần input (`CANBOSO_PURCHASE_INPUT_UI_REQUIRED`) vì P03 chưa có UI thu thập. Đây là **khoảng trống backend cần Codex bổ sung** (sẽ lập tài liệu handoff riêng).
4. **Bảo mật & Quyền riêng tư thông tin khách**:
   - Không được lưu thông tin nhạy cảm (danh sách tài khoản, email khách nhập) vào `localStorage`, URL query string hoặc logs. Phải dùng React state / in-memory draft hoặc scoped `sessionStorage` ngắn hạn.
   - Không bao giờ hỏi mật khẩu, OTP hay khóa bảo mật của khách hàng.
5. **Đồng bộ trạng thái đơn hàng phía khách hàng**:
   - `apps/admin/src/app/account/orders/[id]/page.tsx` cần phân biệt rõ đơn hàng đang chờ nhà cung cấp xử lý (`RECONCILING`/manual pending) với đơn hàng lỗi, và chỉ cho phép tải file khi `delivery.access === 'AVAILABLE'`.

---

## 4. Kế Hoạch Thay Đổi Nhỏ Nhất & An Toàn (Minimal Safe Plan)

1. **Phần Admin (Giữ nguyên Card-Based UI)**:
   - Thêm `SupplierBadge` và bộ lọc nguồn hàng vào `apps/admin/src/app/admin/(protected)/products/page.tsx`.
   - Kết nối `AdminDataProvider` và BFF với các route CanBoSo của Fastify để Admin xem được danh mục CanBoSo nội bộ (read-only) và số dư ví CanBoSo.
   - Bổ sung Card thông tin nguồn hàng vào `ProductPriceDrawer.tsx`, sửa nhãn giá vốn linh hoạt theo nhà cung cấp.
   - Nâng cấp `apps/admin/src/app/admin/(protected)/wallet/page.tsx` thành giao diện hiển thị 2 ví tách biệt: Ví SumiStore (VND) và Ví CanBoSo (đa tệ VND/USD/USDT kèm cooldown & nút làm mới).
   - Chuẩn hóa copy trạng thái mua nguồn trong `formatters.ts` sang thuật ngữ "nhà cung cấp / đối tác cung ứng", phản ánh chính xác trạng thái P03.
2. **Phần Customer (Giữ nguyên Strict Flat UI / Open Layout)**:
   - Xây dựng component `ProductPurchaseRequirements.tsx` với Zod validator:
     - `normal`: chỉ chọn số lượng.
     - `slot_chatgpt_business`: `customer_email` + `slot_months` (từ `allowedMonths`).
     - `slot`: `customer_email` (không có slot_months).
     - `upgrade_account`: `customer_accounts` (mảng N chuỗi tài khoản tương ứng N số lượng, tự động sinh ô nhập khi tăng/giảm số lượng).
     - `unknown`: Chặn thao tác mua và hiển thị thông báo ngắn gọn.
   - Tích hợp vào `product-purchase-actions.tsx`, `cart-view.tsx`, `cart-context.tsx`, và `checkout-view.tsx`.
   - Cập nhật trang chi tiết đơn hàng `/account/orders/[id]` để phản ánh đúng bản chất kỹ thuật của trạng thái nhà cung cấp đang xử lý và kênh bàn giao.
3. **Tài liệu Handoff & Blocker cho Codex**:
   - Lập `docs/suppliers/P04_BACKEND_GAPS_FOR_CODEX.md` mô tả cụ thể payload `POST /checkout` cần mở rộng và trigger DB cần cập nhật để tiếp nhận dữ liệu đã được UI validate an toàn.

---

## 5. Nguy Cơ Regression & Biện Pháp Phòng Ngừa

| Nguy cơ | Biện pháp phòng ngừa |
|---|---|
| Làm hỏng luồng mua hàng thông thường của SumiStore | Giữ nguyên schema dữ liệu cho sản phẩm `normal`, fallback an toàn khi không có `purchaseRequirements`. Chạy lại toàn bộ 137 unit/integration tests hiện có. |
| Xung đột thiết kế Admin (Card) và Customer (Flat) | Tuân thủ tuyệt đối: Admin dùng Card, Shadow, Badge hiện có; Customer dùng Strict Flat UI, typography, hairline borders, không bọc Card. |
| Lộ secrets hoặc dữ liệu cá nhân khách hàng | Không render API keys, tokens; không lưu identifiers nhạy cảm vào localStorage hay URL; che mờ (mask) email hiển thị. |
| Request storm khi làm mới số dư hoặc kiểm tra đơn | Tái sử dụng `walletReadGate` và debounce/cooldown tối thiểu 60s cho CanBoSo theo đúng quota của P02 backend. |

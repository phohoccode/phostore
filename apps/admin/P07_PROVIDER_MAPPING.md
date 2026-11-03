# P07 PROVIDER MAPPING & DTO SPECIFICATION
**Dự án**: SumiStore Telegram Auto Sales Bot  
**Chủ sở hữu UI**: Gemini / Antigravity (phạm vi: `apps/admin/**`)  
**Ngày phát hành**: 2026-11-03  
**Trạng thái**: TOÀN BỘ MAPPING 100% REAL DATA — 0 RUNTIME MOCKS  

---

## 1. KIẾN TRÚC TỔNG QUAN SSR BFF & DATA FLOW

```
[ Trình duyệt Admin ]
       │
       │ (1) Cookie: sumistore_admin_sid (HttpOnly; SameSite=Lax; Secure)
       │ (2) Header: x-csrf-token (cho PATCH/POST)
       │ (3) Header: origin (so khớp chính xác Origin)
       ▼
[ Next.js BFF Gateway ] (apps/admin/src/app/api/admin/[...path]/route.ts)
       │
       │ • Giải mã phiên: AdminSessionManager.requireAdminSession()
       │ • Kiểm tra Mutation: protectMutation(expectedOrigin, csrfToken)
       │ • Lấy access token bảo vệ: session.accessToken (Server-only)
       │ • Chặn browser-supplied Authorization header
       ▼
[ @sumistore/admin-server SDK Client ] (packages/admin-server)
       │
       │ • Header: authorization: Bearer <server_held_access_token>
       │ • Header: cache-control: no-store
       │ • Header: x-request-id: <uuid>
       ▼
[ Fastify Admin API :3001 ] (apps/api/src/server.ts)
       │
       │ • Xác thực Supabase Auth bearer token
       │ • Kiểm tra quyền admin_users: role IN ('OWNER', 'ADMIN') AND active = true
       ▼
[ PostgreSQL Database / Upstream Provider ]
```

---

## 2. BẢNG MAPPING CHI TIẾT THEO CHỨC NĂNG

| Màn hình / ViewModel | BFF Route | Phương thức | SDK Client Call | Fastify API Path | DTO Hợp đồng | Trạng thái Dữ liệu |
|---|---|---|---|---|---|---|
| **Tổng quan (Overview)**<br>`AdminOverview` | `/api/admin/overview` | `GET` | `client.getOverview({ from, to })` | `/admin/overview` | `AdminOverviewDto` | 100% Real PostgreSQL (`orders`, `supplierBalance`) |
| **Đơn hàng (Orders)**<br>`AdminOrderPage` | `/api/admin/orders` | `GET` | `client.listOrders(query)` | `/admin/orders` | `AdminOrderPage` (`AdminOrderDto[]`) | 100% Real PostgreSQL |
| **Chi tiết Đơn (Order Detail)**<br>`AdminOrderDetail` | `/api/admin/orders/:id` | `GET` | `client.getOrder(id)` | `/admin/orders/:id` | `AdminOrderDetail` | 100% Real PostgreSQL + timeline events |
| **Khách hàng (Customers)**<br>`AdminCustomerPage` | `/api/admin/customers` | `GET` | `client.listCustomers(query)` | `/admin/customers` | `AdminCustomerPage` (`AdminCustomerDto[]`) | 100% Real PostgreSQL (PII redacted) |
| **Chi tiết Khách (Customer Detail)**<br>`AdminCustomerDetail` | `/api/admin/customers/:id` | `GET` | `client.getCustomer(id)` | `/admin/customers/:id` | `AdminCustomerDetail` | 100% Real PostgreSQL |
| **Danh mục Sản phẩm (Catalog)**<br>`CatalogProductPage` | `/api/admin/catalog/products` | `GET` | `client.getCatalogProducts(query)` | `/admin/catalog/products` | `CatalogProductPage` | 100% Real PostgreSQL (`store_products`, `supplier_products`) |
| **Chi tiết Sản phẩm**<br>`CatalogProductDto` | `/api/admin/catalog/products/:id` | `GET` | `client.getCatalogProduct(id)` | `/admin/catalog/products/:id` | `CatalogProductDto` | 100% Real PostgreSQL |
| **Cập nhật Giá bán**<br>`ProductPriceDrawer` | `/api/admin/catalog/products/:id` | `PATCH` | `client.updateCatalogProduct(id, patch)` | `/admin/catalog/products/:id` | `CatalogProductDto` | Real Versioned PATCH (yêu cầu version >= 1, CSRF, Origin) |
| **Đồng bộ Danh mục**<br>`CatalogSyncInfo` | `/api/admin/catalog/sync-runs` | `POST` | `client.startCatalogSync(input)` | `/admin/catalog/sync-runs` | `CatalogSyncStart` (`{ id, status: 'RUNNING' }`) | Real Sync Trigger (CSRF, Origin) |
| **Kiểm tra Tiến trình Đồng bộ** | `/api/admin/catalog/sync-runs/:id` | `GET` | `client.getCatalogSyncRun(id)` | `/admin/catalog/sync-runs/:id` | `CatalogSyncRunDto` | 100% Real PostgreSQL (`catalog_sync_runs`) |
| **Sức khỏe Danh mục (Health)** | `/api/admin/catalog/health` | `GET` | `client.getCatalogHealth()` | `/admin/catalog/health` | `CatalogHealthDto` | 100% Real API (:3001) |
| **Số dư Ví Đối tác (Wallet)**<br>`AdminWalletInfo` | `/api/admin/supplier/wallet` | `GET` | `client.getWallet()` | `/admin/supplier/wallet` | `CatalogWalletDto` | 100% Real SumiStore Snapshot Cache |
| **Thanh toán payOS (Payments)**<br>`PaymentPage` | `/api/admin/payments` | `GET` | `client.listPayments(query)` | `/admin/payments` | `PaymentPage` (`AdminPaymentListItem[]`) | TEST Mode (`PLATFORM_COMPLIANCE_BLOCKED`) |
| **Chi tiết Thanh toán**<br>`AdminPaymentDetail` | `/api/admin/payments/:id` | `GET` | `client.getPayment(id)` | `/admin/payments/:id` | `AdminPaymentDetail` | TEST Mode |
| **Tổng hợp Thanh toán**<br>`PaymentMetrics` | `/api/admin/payments/summary` | `GET` | `client.getPaymentMetrics()` | `/admin/payments/summary` | `PaymentMetrics` | TEST Mode |
| **Sức khỏe payOS (Health)** | `/api/admin/payments/health` | `GET` | `client.getPaymentHealth()` | `/admin/payments/health` | `PaymentHealth` | TEST Mode |
| **Hộp thư Đối soát Thanh toán** | `/api/admin/payments/reconciliation` | `GET` | `client.getPaymentReconciliation(query)` | `/admin/payments/reconciliation` | `PaymentPage` | TEST Mode |
| **Thực hiện Đơn (Fulfillment)**<br>`FulfillmentPage` | `/api/admin/fulfillment` | `GET` | `client.listFulfillments(query)` | `/admin/fulfillment` | `FulfillmentPage` (`FulfillmentView[]`) | TEST Mode (`PURCHASE_LIVE_DISABLED`) |
| **Chi tiết Thực hiện Đơn**<br>`FulfillmentDetail` | `/api/admin/fulfillment/:id` | `GET` | `client.getFulfillment(id)` | `/admin/fulfillment/:id` | `FulfillmentDetail` | TEST Mode (Secrets Redacted) |
| **Sức khỏe Mua/Giao (Health)** | `/api/admin/fulfillment/health` | `GET` | `client.getFulfillmentHealth()` | `/admin/fulfillment/health` | `FulfillmentHealth` | TEST Mode |
| **Số liệu Mua/Giao (Metrics)** | `/api/admin/fulfillment/metrics` | `GET` | `client.getFulfillmentMetrics()` | `/admin/fulfillment/metrics` | `FulfillmentMetrics` | TEST Mode |
| **Đối soát Mua/Giao** | `/api/admin/fulfillment/reconciliation` | `GET` | `client.getFulfillmentReconciliation(query)` | `/admin/fulfillment/reconciliation` | `FulfillmentPage` | TEST Mode |
| **Cài đặt Hệ thống (Settings)**<br>`AdminSettingsDto` | `/api/admin/settings` | `GET` | `client.getSettings()` | `/admin/settings` | `AdminSettingsDto` | Read-only Operational Flags (no secret display) |
| **Đăng nhập SSR** | `/api/admin/auth/login` | `POST` | `AdminSessionManager.establish` | Auth Verifier | `{ user, csrfToken, expiresAt }` | HttpOnly Cookie `sumistore_admin_sid` |
| **Đăng xuất SSR** | `/api/admin/auth/logout` | `POST` | `AdminSessionManager.revoke` | Session Revocation | `{ success: true }` | Xóa Cookie `Max-Age=0` |
| **Kiểm tra Phiên SSR** | `/api/admin/auth/session` | `GET` | `AdminSessionManager.getServerSession` | Local Session Store | `{ authenticated, user }` | Zero Token Serialization |

---

## 3. BẢO TOÀN QUY TẮC NGỮ NGHĨA DỮ LIỆU (DTO INVARIANTS)

1. **`salePriceVnd: null` (Sản phẩm chưa cấu hình giá)**:
   - UI hiển thị: Nhãn cảnh báo màu hổ phách **"Chưa đặt giá"** qua hàm `formatSalePriceVnd(null)`.
   - **Tuyệt đối không** biến `null` thành `0 ₫` hoặc tự động gán giá mặc định.
   - Nút bật bán (`handleToggleStatus`) bị khóa nếu sản phẩm chưa đặt giá bán hợp lệ (> 0 VND).

2. **`availableStock: null` / `stockStatus: UNKNOWN`**:
   - UI hiển thị: **"Không xác định"** (hoặc trạng thái từ nhà cung cấp).
   - **Tuyệt đối không** suy diễn thành "Không giới hạn" hoặc "Hết hàng".

3. **`supplierBalanceVnd: null` (Chưa kết nối hoặc chưa đồng bộ ví)**:
   - UI hiển thị: **"Chưa xác minh"** qua hàm `formatSupplierBalanceVnd(null)`.
   - Giữ nguyên số dư lần kiểm tra gần nhất (`lastKnownGoodBalanceVnd`) nếu xảy ra lỗi mạng gián đoạn, không hạ về 0 ₫.

4. **`recentTransactions: []` (Lịch sử giao dịch ví)**:
   - Giao diện ví hiển thị thông báo minh bạch:
     *"Chưa có lịch sử giao dịch từ API đối tác (Cổng API đối tác SumiStore v1 chỉ cung cấp số dư tức thời `supplierBalanceVnd` và không có endpoint trích xuất lịch sử biến động qua API)."*
   - Không bịa đặt các bản ghi nạp/trừ tiền giả lập.

5. **`mode: 'TEST'` & `PLATFORM_COMPLIANCE_BLOCKED`**:
   - Banner cảnh báo tuân thủ chính sách Telegram Stars xuất hiện liên tục trên màn hình Thanh toán & Thực hiện đơn.
   - Doanh thu từ các giao dịch TEST không được cộng gộp và công bố là doanh thu thương mại thực tế.

6. **Chặn Mua Trùng (Idempotency) & Nguyên tắc Khắc phục Lỗi**:
   - Đơn hàng ở trạng thái `RECONCILING`: Bị cấm gửi lại lệnh mua qua API POST để ngăn chặn trừ tiền ví đối tác 2 lần.
   - Đơn hàng ở trạng thái `DELIVERY_FAILED`: Chỉ hỗ trợ thử gửi lại tin nhắn bot Telegram (`retry delivery`), tuyệt đối không mua mới mã thẻ.
   - Mã thẻ và thông tin nhạy cảm đã giao tới khách hàng luôn được che giấu (`secretsRedacted: true`), không bao giờ gửi nguyên văn về browser console hoặc table HTML.


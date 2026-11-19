# PhoStore — Vuavia UI & Contract Audit

**Ngày thực hiện**: 19/11/2026 (Asia/Saigon)
**Phân công**: Gemini (Next.js UI/UX, Client SDK/BFF wrappers, Components, Hooks, View Models, QA giao diện).
**Dự án**: PhoStore Monorepo (`phohoccodeshop_bot`).
**Tài liệu cơ sở**: Fastify API V1, DB Migration `0061_vuavia_integration.sql`, `packages/contracts/src/vuavia.ts`, `docs/integrations/vuavia/IMPLEMENTATION_REPORT.md`.

> Bản audit dưới đây ghi nhận thời điểm trước khi triển khai UI. Các mục PARTIAL và kế hoạch là lịch sử khảo sát, không phải trạng thái cuối. Kết quả UI ở `UI_IMPLEMENTATION_REPORT.md`; công tắc bán hàng và hộp thoại phê duyệt OWNER đã được bổ sung theo `IMPLEMENTATION_REPORT.md`, mục 9.

---

## 1. Tổng quan & Phạm vi Audit

Nhiệm vụ: Triển khai giao diện thật cho supplier Vuavia trong Admin Dashboard và Customer Website của PhoStore, đồng bộ với backend Fastify API V1 và Worker do Codex đã xây dựng.

### Nguyên tắc bất biến tuân thủ:
1. **Audit trước khi code**: Xác minh chính xác routes, components, design tokens, hooks, API/BFF, quyền Admin và hợp đồng DTO thực tế; không bịa đặt route, schema hay field.
2. **Không mock/demo data**: Không có dữ liệu giả trong runtime, không fallback giả lập khi API lỗi; chỉ hiển thị dữ liệu thật từ backend PhoStore.
3. **Bảo mật tuyệt đối**: Không gọi `api.vuavia.io` từ browser; không dùng `X-Api-Key` phía client; không rò rỉ `deliveredItems` (chứa tài khoản/mật khẩu) hoặc raw credentials trên Admin table, URL, console, network logs hay error UI.
4. **Không tự tạo giao dịch mua thật**: Live purchase Vuavia mặc định tắt (`vuavia_purchase_control.enabled=false`, `currency_verified=false`); không gọi `POST /orders` mua thật; không tạo PayOS QR thật để test.
5. **Bảo tồn 2 hệ thiết kế độc lập**:
   - **Admin UI**: Giữ nguyên Card-Based UI, shadow/border radius hiện có, drawer trượt, table/filter thống nhất, không chấm tròn trang trí trong badge, không đổi theme toàn hệ thống.
   - **Customer Website**: Giữ nguyên Strict Flat / Open Layout, typography sắc nét, spacing thoáng đãng, divider mảnh, không lồng card dashboard phức tạp.
6. **Bảo toàn multi-supplier**: Không ảnh hưởng hoạt động của SumiStore và CanBoSo; không phá vỡ kênh Telegram và luồng checkout chung.

---

## 2. Inventory Tuyến đường & Components Thực tế

### 2.1. Phân hệ Quản trị Admin (`apps/admin/src/app/admin/(protected)`) — Card-Based UI
| Tuyến đường (Route) | File thực tế | Chức năng hiện hữu | Hiện trạng tích hợp Vuavia |
|---|---|---|---|
| `/admin/wallet` | `apps/admin/src/app/admin/(protected)/wallet/page.tsx` | Quản lý ví nhà cung cấp, hiển thị số dư, trạng thái kết nối, nút làm mới số dư với debounce & cooldown | Đã có card SumiStore & CanBoSo; **PARTIAL** — Chưa có card Vuavia |
| `/admin/products` | `apps/admin/src/app/admin/(protected)/products/page.tsx` | Bảng quản lý catalog sản phẩm, KPI cards, bộ lọc danh mục/nguồn/trạng thái, phân trang, drawer sửa giá | **PARTIAL** — Bộ lọc `supplierFilter` mới có `sumistore` và `canboso`, thiếu option `vuavia` |
| Drawer sửa giá | `apps/admin/src/components/ProductPriceDrawer.tsx` | Điều chỉnh giá bán PhoStore, xem giá vốn nhập, biên lợi nhuận, thông tin nguồn hàng và định dạng gói | **PARTIAL** — Cần hiển thị đúng `SupplierBadge` cho Vuavia và hình thức giao `AUTO` / `MANUAL` |
| `/admin/orders` | `apps/admin/src/app/admin/(protected)/orders/page.tsx` | Quản lý danh sách đơn hàng, tìm kiếm, lọc theo kênh và trạng thái | **READY** — Cần đảm bảo phân biệt mã đơn PhoStore và mã đơn Vuavia |
| Drawer chi tiết đơn | `apps/admin/src/components/OrderDetailDrawer.tsx` | Hiển thị chi tiết đơn hàng khách, thông tin thanh toán, tiến trình mua nguồn và bàn giao | **READY** — Dùng chung component hiện có, không leak raw credentials |
| `/admin/fulfillment` | `apps/admin/src/app/admin/(protected)/fulfillment/page.tsx` | Theo dõi vòng đời mua nguồn, giao hàng, danh sách ca đối soát | **READY** — Dùng chung pipeline và layout hiện có |
| Drawer đối soát | `apps/admin/src/components/OrderResolutionDrawer.tsx` | Thao tác đối soát thủ công, nhập mã đối soát và chứng từ xác nhận | **PARTIAL** — Cần hỗ trợ action bind Vuavia reference cho role OWNER |
| Badges & Status | `apps/admin/src/components/StatusBadge.tsx` | Hiển thị chip trạng thái nguồn hàng, loại sản phẩm, thanh toán | **PARTIAL** — `SupplierBadge` chưa nhận diện id `vuavia` |

### 2.2. Phân hệ Khách hàng (`apps/admin/src/app/...`) — Strict Flat UI / Open Layout
| Tuyến đường (Route) | File thực tế | Chức năng hiện hữu | Hiện trạng với Vuavia |
|---|---|---|---|
| `/` | `apps/admin/src/app/page.tsx` | Trang chủ, danh mục sản phẩm nổi bật | **READY** — Hiển thị sản phẩm Vuavia đã publish qua catalog chung |
| `/products` | `apps/admin/src/app/products/page.tsx` | Danh sách sản phẩm public | **READY** — Dùng chung Catalog PhoStore |
| `/products/[slug]` | `apps/admin/src/app/products/[slug]/page.tsx` | Chi tiết sản phẩm, giá bán PhoStore, nút mua hàng | **READY** — Không yêu cầu input thừa cho sản phẩm Vuavia tiêu chuẩn |
| `/cart` | `apps/admin/src/app/cart/page.tsx` | Giỏ hàng khách | **READY** — Dùng chung CartContext hiện có |
| `/checkout` | `apps/admin/src/app/checkout/page.tsx` | Thanh toán đơn hàng, tích hợp VietQR PayOS | **READY** — Backend Fastify tính giá/tồn kho; UI không tính lại |
| `/account/orders/[id]` | `apps/admin/src/app/account/orders/[id]/page.tsx` | Chi tiết đơn khách, mã đơn, tiến trình xử lý và nhận hàng | **READY** — Đã có mapping `RECONCILING` -> "Nhà cung cấp đang xử lý đơn hàng"; chỉ tải khi `DELIVERED` |

---

## 3. Ma trận Hợp đồng Backend & Lớp BFF (Codex Handoff Verification)

| Endpoint Backend Fastify | BFF Route tương ứng | Phương thức SDK (`AdminServerClient`) | Trạng thái Codex | Đánh giá UI |
|---|---|---|:---:|---|
| `GET /admin/suppliers/vuavia/status` | `GET /api/admin/suppliers/vuavia/status` | `client.getVuaviaStatus()` | **READY** | Sẵn sàng; trả về configured, status, purchaseEnabled, currencyVerified, reads. |
| `GET /admin/suppliers/vuavia/balance` | `GET /api/admin/suppliers/vuavia/balance` | `client.getVuaviaBalance()` | **READY** | Sẵn sàng; `{ snapshot: { data: { money: { amount, currency: 'UNVERIFIED' } } } }`. UI tuyệt đối không gắn ký hiệu `₫` / `VND`. |
| `GET /admin/suppliers/vuavia/products` | `GET /api/admin/suppliers/vuavia/products` | `client.getVuaviaProducts(query)` | **READY** | Sẵn sàng; phân trang `page` (0-based backend), `size`, `q`, `categoryId`, `sort`. Giá là raw supplier units, không phải giá bán. |
| `GET /admin/suppliers/vuavia/orders` | `GET /api/admin/suppliers/vuavia/orders` | `client.getVuaviaOrders(query)` | **READY** | Sẵn sàng; phân trang lịch sử đơn nguồn Vuavia trong Admin. |
| `GET /admin/suppliers/vuavia/orders/:id` | `GET /api/admin/suppliers/vuavia/orders/:id` | `client.getVuaviaOrder(id)` | **READY** | Sẵn sàng; metadata + `deliveredCount`, không chứa `deliveredItems`/`deliveryNote`. |
| `GET /admin/suppliers/vuavia/reconciliation` | `GET /api/admin/suppliers/vuavia/reconciliation` | `client.getVuaviaReconciliation(query)` | **READY** | Sẵn sàng; danh sách các đơn cần đối soát với Vuavia. |
| `POST /admin/suppliers/vuavia/refresh` | `POST /api/admin/suppliers/vuavia/refresh` | `client.refreshVuavia(endpoint)` | **READY** | Sẵn sàng; body `{ endpoint: 'products' \| 'balance' \| 'orders' }`. Cooldown 60s phía server. |
| `POST /admin/suppliers/vuavia/reconciliation/:orderId/reference` | `POST /api/admin/suppliers/vuavia/reconciliation/:orderId/reference` | `client.bindVuaviaReference(orderId, input)` | **READY** | Sẵn sàng; bắt buộc quyền **OWNER**. Body `{ externalOrderId, verificationReference, confirmedWithSupplier: true }`. Gán reference để poll GET, không POST mua. |
| `GET /admin/catalog/suppliers/vuavia/health` | `GET /api/admin/catalog/suppliers/vuavia/health` | `client.getCatalogSupplierHealth('vuavia')` | **READY** | Sẵn sàng; kiểm tra trạng thái sức khỏe kết nối catalog Vuavia. |
| `POST /admin/catalog/suppliers/vuavia/sync` | `POST /api/admin/catalog/suppliers/vuavia/sync` | `client.syncCatalogSupplier('vuavia')` | **READY** | Sẵn sàng; kích hoạt đồng bộ toàn bộ catalog từ Vuavia vào kho drafts PhoStore. |
| `GET /admin/catalog/offers?supplierId=vuavia` | `GET /api/admin/catalog/offers?supplierId=vuavia` | `client.getCatalogOffers({ supplierId: 'vuavia' })` | **READY** | Sẵn sàng; danh sách offers nguồn từ Vuavia. |
| `GET /admin/catalog/products?supplierId=vuavia` | `GET /api/admin/catalog/products?supplierId=vuavia` | `client.getCatalogProducts({ supplierId: 'vuavia' })` | **READY** | Sẵn sàng; danh sách sản phẩm store drafts/published của PhoStore từ nguồn Vuavia. |
| `POST /admin/catalog/suppliers/vuavia/sales` | `POST /api/admin/catalog/suppliers/vuavia/sales` | `client.setSupplierSalesEnabled('vuavia', enabled, approval?)` | **READY (bổ sung sau audit)** | Công tắc tại `/admin/settings`; OWNER phê duyệt lần đầu và bật sau readiness checks. ADMIN/OWNER được tắt. Contract chi tiết ở `IMPLEMENTATION_REPORT.md`, mục 9. |

---

## 4. Các điểm thiếu sót (Gaps) phía Frontend UI cần triển khai

1. **`apps/admin/src/lib/admin-data-provider.ts`**:
   - Chưa định nghĩa các phương thức gọi API Vuavia (`getVuaviaStatus`, `getVuaviaBalance`, `getVuaviaProducts`, `getVuaviaOrders`, `getVuaviaOrder`, `getVuaviaReconciliation`, `refreshVuavia`, `bindVuaviaReference`).
   - `getCatalogProducts` và `getCatalogProductStats` cần mở rộng `supplierId` chấp nhận `'vuavia'`.
2. **`apps/admin/src/lib/supplier-wallet.ts`**:
   - Chưa có hàm chuẩn hóa `toVuaviaWalletViewModel` để chuyển đổi `VuaviaReadSnapshot` thành view model chuẩn cho card ví.
   - Cần tuân thủ nguyên tắc: `currency === 'UNVERIFIED'` -> không gắn ký hiệu `₫`, hiển thị cảnh báo chưa xác minh tiền tệ, giải thích rõ ràng không gộp vào tổng tài sản VND.
3. **`apps/admin/src/app/admin/(protected)/wallet/page.tsx`**:
   - Chưa tích hợp Vuavia Wallet Card song song với SumiStore và CanBoSo.
   - Cần thêm state quản lý snapshot, loading, refreshing, cooldown, và gate cho Vuavia.
4. **`apps/admin/src/components/StatusBadge.tsx`**:
   - `SupplierBadge` chưa nhận diện `supplierId: 'vuavia'`, cần thêm badge cho Vuavia (tone `emerald` nổi bật, nhãn `Vuavia`).
5. **`apps/admin/src/components/products/ProductFilters.tsx` & `types.ts`**:
   - Selector Nguồn hàng thiếu `<option value="vuavia">Vuavia</option>`.
   - Kiểu `supplierFilter` chưa có `'vuavia'`.
6. **`apps/admin/src/lib/use-products-controller.ts`**:
   - Controller sản phẩm cần hỗ trợ lọc `vuavia` và điều phối trigger sync tương ứng `syncCatalogSupplier('vuavia')`.
7. **`apps/admin/src/components/ProductPriceDrawer.tsx`**:
   - Hiển thị thông tin nguồn Vuavia linh hoạt, hiển thị hình thức giao hàng (`AUTO` / `MANUAL`) nếu có trong metadata.
8. **`apps/admin/src/components/OrderResolutionDrawer.tsx`**:
   - Bổ sung form đối soát liên kết external reference cho đơn Vuavia dành cho vai trò OWNER khi đơn ở trạng thái RECONCILING.

---

## 5. Kế hoạch triển khai theo Checkpoint

- **Checkpoint A**: Hoàn thành tài liệu Audit (`UI_AUDIT.md`), xác nhận contracts và route mapping. (Đang thực hiện)
- **Checkpoint B**: Mở rộng `admin-data-provider.ts`, `supplier-wallet.ts`, tích hợp Vuavia Wallet Card trong `/admin/wallet`, bổ sung `SupplierBadge`.
- **Checkpoint C**: Tích hợp Vuavia vào bộ lọc catalog `/admin/products`, cập nhật controller, drawer chỉnh sửa giá và đối soát fulfillment.
- **Checkpoint D**: Kiểm tra xác thực luồng Customer Website (Catalog -> Detail -> Cart -> Checkout -> PayOS -> Delivery), bảo đảm không regression.
- **Checkpoint E**: QA toàn diện (typecheck, lint, build, test suites), xuất các báo cáo nghiệm thu `UI_IMPLEMENTATION_REPORT.md` và `UI_QA_REPORT.md`.

# P03 Storefront & Product Catalog UI/UX QA Report

**Ngày thực hiện:** 14/11/2026  
**Dự án:** PhoStore — Customer Storefront & Product Catalog (Phase P03)  
**Agent thực hiện:** Gemini (Frontend UI/UX)  
**Đầu vào đã đối soát:** `docs/P03_CATALOG_API_CONTRACT.md`, `docs/P03_HANDOFF_TO_GEMINI.md`, `docs/P03_CATALOG_QA_RESULTS.md`  
**Quyết định thẩm định:** ✅ **GO (Conditional Go on Production DB Migration & Verification)**

---

## 1. Tổng quan kiểm tra & Kết quả tự động (Test Summary)

Hệ thống giao diện Cửa hàng sản phẩm công khai và Chi tiết sản phẩm (`/`, `/products`, `/products/[slug]`) đã được triển khai hoàn tất trên ứng dụng Next.js App Router (`apps/admin`), kết nối trực tiếp với Fastify Public Catalog API V1 thông qua cùng BFF cùng nguồn gốc (`/api/catalog/*`) và Server Components trực tiếp.

### Kết quả chạy lệnh thực tế:
- **TypeScript Typecheck (`pnpm --filter @sumistore/admin typecheck`):** ✅ **PASS** (0 lỗi type / compilation)
- **ESLint Code Quality (`pnpm --filter @sumistore/admin lint`):** ✅ **PASS** (0 warnings, 0 errors)
- **Unit Test Suite (`pnpm --filter @sumistore/admin test`):** ✅ **PASS** (77/77 tests passed, bao gồm 4 tests mới cho `catalog-client.test.ts`)
- **Next.js Production Build (`pnpm --filter @sumistore/admin build`):** ✅ **PASS** (35/35 pages static & dynamic tạo thành công)

---

## 2. Ma trận Route & Chức năng Storefront (QA Matrix)

| Tuyến đường (Route) | Mục tiêu chức năng | Dữ liệu tiêu thụ từ Fastify API V1 | Trạng thái UI/UX | Ghi chú & Ranh giới Phase |
|---|---|---|:---:|---|
| `/` (Trang chủ) | Storefront Homepage | `GET /catalog/home` (trả về danh mục hoạt động & tối đa 12 sản phẩm mới nhất) | ✅ PASS | Hero định vị công cụ cho developer, danh mục thực từ API, lưới sản phẩm nổi bật/mới nhất, cam kết dịch vụ và Footer chuyên nghiệp. |
| `/products` | Danh mục & Tìm kiếm sản phẩm | `GET /catalog/categories` & `GET /catalog/products` (`q`, `category`, `availability`, `sort`, `page`, `limit`) | ✅ PASS | Ô tìm kiếm có debounce 300ms, hủy request cũ bằng `AbortController`, lọc danh mục động, lọc trạng thái kho (`AVAILABLE`, `OUT_OF_STOCK`, `UNKNOWN`), sắp xếp (`newest`, `price_asc`, `price_desc`), lưu query params vào URL, phân trang server-side, High-Fidelity Skeletons. |
| `/products/[slug]` | Chi tiết sản phẩm số | `GET /catalog/products/:slug` (nhận slug `product-{uuid}`, trả về DTO công khai hoặc 404) | ✅ PASS | Breadcrumbs, visual box trung tính cho bản quyền số, giá VND nguyên bản (`formatVnd`), nhãn còn/hết hàng, mô tả chi tiết, hướng dẫn sử dụng (`usageInstructions`), chính sách bảo hành (`warrantyPolicy`), nút liên hệ Telegram `@phohoccode`, thông báo trung thực về tính năng giỏ hàng/thanh toán (P04). |
| `/api/catalog/*` | BFF API Proxies | `proxyPublicCatalog` chuyển tiếp yêu cầu đến Fastify Catalog API | ✅ PASS | Header cache `public, max-age=30, stale-while-revalidate=60`. Không phơi bày bí mật admin, không yêu cầu xác thực người dùng. |

---

## 3. Bản đồ dữ liệu & Ánh xạ Public Product DTO

Dựa trên hợp đồng dữ liệu chuẩn hóa từ `@sumistore/contracts` (`PublicCatalogProduct` & `PublicCatalogProductPage`):

| Trường dữ liệu API | Kiểu dữ liệu | Cách hiển thị trên UI Storefront |
|---|---|---|
| `id` | `string` (UUID) | Mã định danh kỹ thuật phía dưới trang chi tiết. |
| `slug` | `string` (`product-{uuid}`) | Đường dẫn URL `/products/[slug]`, mã SKU sản phẩm. |
| `title` | `string` | Tên tiêu đề sản phẩm (giới hạn 2 dòng trên thẻ card, tiêu đề lớn H1 trên trang chi tiết). |
| `shortDescription` / `description` | `string \| null` | Mô tả ngắn trên card và mô tả đầy đủ phân đoạn trên trang chi tiết. Xử lý khoảng trắng bằng `whitespace-pre-line`. |
| `category` | `{ id, slug, name, productCount? }` | Huy hiệu nhãn danh mục trên thẻ card và trang chi tiết, bộ lọc tabs. |
| `priceVnd` | `number` (integer) | Định dạng tiền tệ VND chuẩn qua `Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 })`. |
| `currency` | `'VND'` | Đơn vị tiền tệ hiển thị `₫` chuẩn Việt Nam. |
| `availability` | `'AVAILABLE' \| 'OUT_OF_STOCK' \| 'UNKNOWN'` | `AVAILABLE`: Huy hiệu xanh ngọc "Còn hàng"; `OUT_OF_STOCK`: Huy hiệu xám "Tạm hết hàng"; `UNKNOWN`: Huy hiệu hổ phách "Kiểm tra khi đặt". |
| `stockFreshness` | `'FRESH' \| 'STALE' \| 'UNKNOWN'` | Kiểm soát độ tin cậy của tồn kho, hiển thị ngày đồng bộ `lastSyncedAt`. |
| `lastSyncedAt` | `string` (ISO date) | Định dạng thời gian Việt Nam qua `formatDateTime` (`Asia/Ho_Chi_Minh`). |
| `usageInstructions` | `string \| null` | Khung hướng dẫn kích hoạt và sử dụng trên trang chi tiết. |
| `warrantyPolicy` | `string \| null` | Khung chính sách bảo hành chính hãng trên trang chi tiết. |
| `imageUrl` | *Vắng mặt trong DTO* | Sử dụng Visual Graphic Fallback trung tính (icon hộp bản quyền, gradient xanh ngọc dịu, pattern hình học nhẹ) bảo đảm tính thẩm mỹ mà không sử dụng ảnh giả mạo. |

---

## 4. Kiểm định Responsive, CLS & A11y

- **Responsive Viewports:**
  - Mobile (320px–375px): Grid 1 cột, thanh tìm kiếm và bộ lọc xếp chồng mượt mà, thanh cuộn ngang danh mục không làm tràn chiều ngang (`overflow-x` an toàn).
  - Tablet (768px): Grid 2–3 cột, thanh lọc co giãn linh hoạt.
  - Desktop (1024px–1280px): Grid 4 cột, bố cục trang chi tiết 2 cột (5/12 visual, 7/12 thông tin).
- **Trạng thái Skeleton & Tránh giật layout (Zero-CLS):**
  - Đã tích hợp `catalog-skeletons.tsx` và các file `loading.tsx` trên Next.js App Router:
    - `/loading.tsx`: Mô phỏng Hero và Lưới sản phẩm trang chủ.
    - `/products/loading.tsx`: Mô phỏng thanh tìm kiếm, bộ lọc và 8 thẻ sản phẩm.
    - `/products/[slug]/loading.tsx`: Mô phỏng thẻ chi tiết sản phẩm 2 cột và khung hướng dẫn.
- **Bảo mật & Ranh giới:**
  - Không để lộ giá vốn nhà cung cấp (`supplierCostVnd`), biên lợi nhuận (`marginVnd`), tên nhà cung cấp (`supplier`) hay bất kỳ token nào.
  - Không fake nút thanh toán / giỏ hàng. Tuân thủ tuyệt đối quy định Phase P04 cho giỏ hàng và thanh toán payOS.

---

## 5. Đánh giá Hồi quy (Regression Impact on Admin & Customer Auth)

- **Khu vực Admin (`/admin/*`):** Không bị ảnh hưởng. Giữ nguyên toàn bộ logic phân quyền, sidebar, và các route API quản trị.
- **Khu vực Customer Dashboard (`/account/*`):** Không bị ảnh hưởng. Header đã được bổ sung liên kết "Sản phẩm" để khách hàng dễ dàng chuyển đổi giữa cửa hàng và khu vực quản lý đơn hàng.
- **Customer Auth (`/login`, `/register`, `/auth/callback`):** Tiếp tục hoạt động bình thường trên nền tảng Supabase Auth.

---

## 6. Kết luận & Quyết định

- **Đánh giá:** ✅ **GO (Conditional Go on Production DB Migration & Verification)**
- Giao diện Storefront & Catalog P03 đã sẵn sàng kết nối trực tiếp với backend Fastify Catalog V1 khi hệ thống cơ sở dữ liệu production được migrate đầy đủ.

# Bàn giao Kỹ thuật Giao diện P06: Admin Dashboard Real Data Integration & UX Finalization

**Dự án:** SumiStore Telegram Auto Sales Bot  
**Người thực thi:** Gemini / Antigravity (UI/UX Engineering, Presentational Components & Thin SDK Wiring)  
**Phạm vi ghi file:** `apps/admin/**` duy nhất (Tuyệt đối không can thiệp backend, database, bot logic, webhook server, packages ngoài apps/admin hoặc root config/lockfile).  
**Giai đoạn:** P06 — Nối giao diện P01–P05 với backend P02–P05 an toàn, nhất quán trạng thái; hoàn thiện UX quản trị.  
**Kết quả QA & Kiểm thử Tĩnh:**  
- TypeScript Strict Typecheck: **PASS (exit code 0, 0 type errors)** (`tsc --noEmit`)  
- ESLint: **PASS (exit code 0, 0 errors, 0 warnings)** (`next lint`)  
- Next.js Production Build: **PASS (exit code 0, 13/13 routes)** (`next build`)  

---

## 1. Mục tiêu Giai đoạn P06 & Các Nguyên tắc An toàn Cốt lõi

P06 chuyển đổi Dashboard Admin từ bản mẫu UI (prototype/mock) sang giao diện quản trị có khả năng kết nối dữ liệu thật an toàn, nói thật về trạng thái dữ liệu và tuân thủ các quy tắc bất biến của hệ thống:

1. **Bảo tồn Phong cách Thiết kế & Thành quả P01–P05:**
   - Giữ nguyên màu chủ đạo `#35977D`, typography `Be Vietnam Pro`, phong cách tối giản shadcn/ui + Tailwind CSS.
   - Giữ nguyên layout responsive, thanh điều hướng sidebar, các drawer chi tiết và toàn bộ 8+ kịch bản xử lý ngoại lệ từ P05.
2. **Quản lý Phiên Đăng nhập & Bảo vệ Tuyến Private (Auth & Session UX):**
   - Bổ sung màn hình `/login` tiếng Việt, hỗ trợ chọn chế độ hoạt động (`DEMO` vs `LOCAL_REAL_READ`), xác thực mật khẩu/Bearer Token an toàn.
   - Mọi trang quản trị (`/`, `/dashboard`, `/products`, `/orders`, `/payments`, `/fulfillment`, `/wallet`, `/customers`, `/settings`) được bảo vệ bằng component `<RequireAdminAuth>`. Người dùng chưa đăng nhập sẽ bị điều hướng tức thì về `/login?redirect=...`, **tuyệt đối không render một phần dữ liệu nhạy cảm ra DOM trước khi redirect**.
   - Quyền `OWNER` / `ADMIN` chỉ mang tính hiển thị trên UI; quyền thực tế do backend kiểm tra qua Supabase JWT và bảng `admin_users`.
   - Nút Đăng xuất (`Logout`) có trạng thái spinner và xóa sạch phiên làm việc trong `sessionStorage`.
3. **Kiến trúc Kết nối API An toàn (Same-Origin BFF Thin Wrapper):**
   - Trình duyệt **không bao giờ gọi trực tiếp nhà cung cấp SumiStore hay payOS**, và **không bao giờ nhận Service Role Key**.
   - Tạo Next.js App Router API Route Handler tại `apps/admin/src/app/api/admin/[...path]/route.ts` đóng vai trò cổng chuyển tiếp (thin proxy wrapper) cùng nguồn gốc (same-origin) tới Fastify Backend (`http://127.0.0.1:3001/admin/...`).
   - Mọi phản hồi API đều mang cờ `Cache-Control: no-store` để chống rò rỉ dữ liệu qua bộ nhớ đệm trình duyệt.
4. **Nguyên tắc "Không Fallback Sang Mock Khi Gặp Lỗi API" (No Silent Mock Fallback):**
   - `LiveAdminDataProvider` kết nối API thật. Khi API trả về lỗi `401 Unauthorized`, `409 Conflict`, `503 Unavailable` hoặc `500 Internal Error`, giao diện hiển thị thông báo lỗi trung thực hoặc điều hướng đăng nhập; **tuyệt đối không tự ý fallback sang mock data làm người dùng tưởng lầm là dữ liệu thật**.
5. **Chính sách Xử lý Null / Unknown Trung thực:**
   - `salePriceVnd: null` => Hiển thị **"Chưa đặt giá"**, không dùng `0 ₫`.
   - `availableStock: null` hoặc `UNKNOWN` => Hiển thị **"Không xác định"**, không nói "Không giới hạn" hay "Vô hạn".
   - `supplierBalanceVnd: null` => Hiển thị **"Chưa xác minh"**, không dùng `0 ₫`.
   - `recentTransactions: []` => Hiển thị thông báo trung thực chưa có lịch sử, không tự tạo giao dịch nạp/trừ giả.
   - `PLATFORM_COMPLIANCE_BLOCKED` & `mode: 'TEST'` => Luôn hiển thị cảnh báo tuân thủ quy định Telegram Stars và nhãn Sandbox, không tô xanh là "Production Ready".

---

## 2. Chi tiết Triển khai Theo Từng Phân hệ

### 2.1. Xác thực & Quản lý Phiên (`/login` & `AdminAuthProvider`)
- **Tạo trang `/login` ([`login/page.tsx`](file:///e:/phohoccodeshop_bot/apps/admin/src/app/login/page.tsx)):**
  - Giao diện tiếng Việt chuẩn mực, form nhập email, mật khẩu hoặc Bearer Token.
  - Tab chuyển đổi nhanh giữa *Dữ liệu mẫu (Demo)* và *Kết nối Cục bộ (API :3001)*.
  - Nút điền nhanh tài khoản demo `owner@sumistore.me` và `admin@sumistore.me` hỗ trợ kiểm thử nhanh chóng.
  - Trạng thái submit có spinner, xử lý lỗi an toàn không làm lộ thông tin hệ thống.
- **Provider & Hook `useAdminAuth()` ([`auth-context.tsx`](file:///e:/phohoccodeshop_bot/apps/admin/src/lib/auth-context.tsx)):**
  - Quản lý trạng thái phiên: `user`, `status`, `dataMode` (`'DEMO' | 'LOCAL_REAL_READ' | 'TEST_WORKFLOW'`), `token`.
  - Lưu trữ phiên an toàn trong `sessionStorage`, không lưu token vào `localStorage` vĩnh viễn.
  - Wrapper `<RequireAdminAuth>` bảo vệ toàn bộ các trang quản trị.
- **Header Profile & Logout ([`AdminHeader.tsx`](file:///e:/phohoccodeshop_bot/apps/admin/src/components/AdminHeader.tsx)):**
  - Dropdown hiển thị thông tin tài khoản, vai trò `OWNER` / `ADMIN`, nguồn dữ liệu đang kích hoạt.
  - Hỗ trợ đổi nhanh chế độ dữ liệu (`DEMO` <-> `LOCAL_REAL_READ`).
  - Nút Đăng xuất (`LogOut`) có animation spinner và chuyển hướng về trang đăng nhập.

---

### 2.2. Phân hệ Danh mục Sản phẩm & Giá bán (`/products`)
- **Nối với Data Provider ([`products/page.tsx`](file:///e:/phohoccodeshop_bot/apps/admin/src/app/products/page.tsx)):**
  - Tích hợp gọi `dataProvider.getCatalogProducts()` và `getCatalogCategories()`.
  - Hỗ trợ phân trang phía máy chủ (Server Pagination): hiển thị trang hiện tại, tổng số trang và tổng số sản phẩm từ backend.
  - Tìm kiếm và lọc theo danh mục, trạng thái gửi tham số trực tiếp tới API.
- **Chính sách Hiển thị & Định dạng:**
  - `salePriceVnd: null` hiển thị huy hiệu màu vàng **"Chưa đặt giá"**, không bao giờ hiển thị `0 ₫`.
  - `availableStock: null` hoặc `UNKNOWN` hiển thị **"Không xác định"**, loại bỏ hoàn toàn các chuỗi "Không giới hạn" hay "Vô hạn".
  - Sản phẩm chỉ mang nhãn "Có thể bán" khi thỏa mãn đồng thời các điều kiện effective sellable.
- **Slide-over Sửa Giá & Xung đột Phiên bản ([`ProductPriceDrawer.tsx`](file:///e:/phohoccodeshop_bot/apps/admin/src/components/ProductPriceDrawer.tsx)):**
  - Khi lưu, gửi kèm trường `version` đã đọc gần nhất.
  - Bắt lỗi `409 STALE_PRODUCT_VERSION`: Hiển thị banner cảnh báo đỏ nổi bật, cung cấp nút *"Tải lại dữ liệu mới nhất để so sánh"*, tuyệt đối không tự ý ghi đè.
  - Cho phép để trống giá để chuyển sản phẩm về trạng thái "Chưa đặt giá" khi sản phẩm đang ở trạng thái Tạm ẩn (`isPublished = false`).
- **Đồng bộ Danh mục Đối tác (Catalog Sync):**
  - Bấm nút "Đồng bộ từ SumiStore" gửi `POST /catalog/sync-runs` nhận mã `202 RUNNING`.
  - Tiến hành thăm dò (polling) `GET /catalog/sync-runs/:id` theo chu kỳ 1.5 giây để cập nhật tiến độ (số trang, số sản phẩm đã đọc).
  - Chỉ hiển thị thông báo thành công khi trạng thái trả về dứt khoát là `SUCCEEDED`.
  - Xử lý mượt mà lỗi `409 SYNC_ALREADY_RUNNING` nếu có tiến trình khác đang chạy ngầm.

---

### 2.3. Phân hệ Ví Đối tác SumiStore (`/wallet`)
- **Nối với Data Provider ([`wallet/page.tsx`](file:///e:/phohoccodeshop_bot/apps/admin/src/app/wallet/page.tsx) & [`WalletBalanceCard.tsx`](file:///e:/phohoccodeshop_bot/apps/admin/src/components/WalletBalanceCard.tsx)):**
  - Gọi `dataProvider.getSupplierWallet()` lấy snapshot số dư thực tế.
  - Khi `supplierBalanceVnd: null`, thẻ số dư hiển thị chữ **"Chưa xác minh"**, không dùng `0 ₫`.
  - Hiển thị badge độ tươi dữ liệu (`FRESH` màu xanh lá, `STALE` màu vàng, `UNKNOWN` màu xám).
  - Khi API lỗi mạng, giữ nguyên giá trị số dư đã xác thực lần gần nhất (`lastKnownGoodBalanceVnd`) kèm ghi chú lỗi, không bịa về 0.
  - Khi backend trả về `recentTransactions: []`, hiển thị hộp thông báo trung thực chưa có lịch sử nạp/trừ, không tạo các dòng giao dịch giả định.
  - Không có nút Nạp tiền tự động qua API (chỉ dẫn nạp thủ công qua cổng `https://sumistore.me`).

---

### 2.4. Phân hệ Giao dịch Thanh toán payOS (`/payments`)
- **Nối với Data Provider ([`payments/page.tsx`](file:///e:/phohoccodeshop_bot/apps/admin/src/app/payments/page.tsx)):**
  - Trong chế độ `LOCAL_REAL_READ`, nạp dữ liệu từ `dataProvider.getPayments()` và `dataProvider.getPaymentSummary()`.
  - Nếu cơ sở dữ liệu thật chưa có giao dịch nào, hiển thị `EmptyState` trung thực thay vì hiển thị dữ liệu giả như thật.
  - Duy trì cờ cảnh báo `PLATFORM_COMPLIANCE_BLOCKED` và nhãn `TEST` mode.
  - Bắt đúng các sự cố `PAYMENT_REVIEW` (lệch tiền, timeout, chữ ký sai).
  - Tuyệt đối không có nút can thiệp cưỡng chế `force PAID` hay hoàn tiền giả lập khi thiếu endpoint backend được cấp phép.

---

### 2.5. Phân hệ Vận hành Mua & Giao hàng (`/fulfillment`)
- **Khớp nối với Hợp đồng P05 ([`fulfillment/page.tsx`](file:///e:/phohoccodeshop_bot/apps/admin/src/app/fulfillment/page.tsx)):**
  - Tách riêng 2 trạng thái Mua hàng kho (`purchaseState`) và Giao hàng bot (`deliveryState`).
  - Hỗ trợ đầy đủ các trạng thái chuẩn: `NOT_STARTED`, `QUEUED`, `PURCHASING`, `RECONCILING`, `PURCHASE_FAILED`, `READY_TO_DELIVER`, `DELIVERING`, `DELIVERED`, `DELIVERY_FAILED`, `DELIVERY_UNCERTAIN`.
  - Trong trường hợp đối tác SumiStore gặp timeout (`RECONCILING`), hiển thị nhãn "Cần đối soát" và **nghiêm cấm nút thử lại lệnh mua (No Retry POST)** để bảo vệ số dư.
  - Trong trường hợp gửi tin bot lỗi (`DELIVERY_FAILED`), chỉ cho phép thử lại gửi tin nhắn, không bao giờ mua lại tài khoản mới.
  - Bảo mật tuyệt đối: Mã tham chiếu nhà cung cấp đã được che giấu (`supplierOrderRefRedacted: 16 ký tự`), không hiển thị raw credentials hoặc ciphertext.

---

### 2.6. Các Trang Tổng quan, Đơn hàng, Cài đặt & Khách hàng
- **Tổng quan ([`app/page.tsx`](file:///e:/phohoccodeshop_bot/apps/admin/src/app/page.tsx)):**
  - Gọi `dataProvider.getOverview()` để lấy số liệu thực.
  - Trong chế độ `LOCAL_REAL_READ`, thay thế biểu đồ giả lập bằng thông báo trung thực về việc đang tích lũy dữ liệu chuỗi thời gian Sandbox.
- **Đơn hàng ([`orders/page.tsx`](file:///e:/phohoccodeshop_bot/apps/admin/src/app/orders/page.tsx)):**
  - Liên kết an toàn sang phân hệ `/payments` và `/fulfillment` bằng mã đơn công khai `publicCode`.
  - Ghi chú rõ ràng tình trạng chờ endpoint danh sách đơn hàng tổng hợp từ Codex (`WAITING_FOR_CODEX_SDK`).
- **Cài đặt ([`settings/page.tsx`](file:///e:/phohoccodeshop_bot/apps/admin/src/app/settings/page.tsx)):**
  - Hiển thị các cờ an toàn read-only (`PURCHASE_LIVE_DISABLED`, `WORKER_TEST_ONLY`, `SUPPLIER_IDEMPOTENCY_UNVERIFIED`, `PLATFORM_COMPLIANCE_BLOCKED`).
  - Không cho phép người dùng bật live purchase hoặc gỡ bỏ compliance block bằng công tắc giao diện.
- **Khách hàng ([`customers/page.tsx`](file:///e:/phohoccodeshop_bot/apps/admin/src/app/customers/page.tsx)):**
  - Ghi nhận trạng thái `WAITING_FOR_CODEX_SDK`. Không để lộ Telegram ID nhạy cảm khi chưa có phân hệ bảo mật riêng.

---

## 3. Danh mục Tuyến Đã Nối Backend Thật vs Chờ Codex SDK

| Tuyến Đường (Route) | Trạng thái Kết nối | Nguồn Dữ Liệu & Endpoint Backend | Ghi chú & Giới hạn An toàn |
| :--- | :--- | :--- | :--- |
| `/login` | **ĐÃ NỐI** | `auth-context.tsx` & BFF session verification | Hỗ trợ đăng nhập `DEMO` và `LOCAL_REAL_READ` |
| `/api/admin/[...path]` | **ĐÃ NỐI** | Next.js App Router Proxy -> `http://127.0.0.1:3001` | Chuyển tiếp Bearer Token, chặn browser CORS |
| `/products` | **ĐÃ NỐI** | `GET/PATCH /admin/catalog/products`, `/sync-runs` | Phân trang server, chống xung đột version 409 |
| `/wallet` | **ĐÃ NỐI** | `GET /admin/supplier/wallet` | Giữ số dư khi lỗi, không bịa lịch sử rỗng |
| `/payments` | **ĐÃ NỐI** | `GET /admin/payments`, `/summary`, `/health` | Chế độ TEST Sandbox, chặn vi phạm Stars |
| `/fulfillment` | **ĐÃ NỐI** | `GET /admin/fulfillment`, `/metrics`, `/health` | Cấm retry POST khi `RECONCILING`, che giấu secret |
| `/` & `/dashboard` | **ĐÃ NỐI** | `GET /admin/catalog/health`, metrics tổng hợp | Hiển thị dữ liệu thực tế, tắt chart giả trong live |
| `/settings` | **ĐÃ NỐI** | Read-only configuration flags | Không có công tắc mở mua thật |
| `/orders` | **TẠM NỐI PROJECTION** | `GET /admin/orders/:id` (501) / Chiếu theo payment | Đánh dấu `WAITING_FOR_CODEX_SDK` cho full list API |
| `/customers` | **CHỜ BACKEND** | Đánh dấu `WAITING_FOR_CODEX_SDK` | Bảo mật PII Telegram ID, hiển thị notice rõ ràng |

---

## 4. Kết quả Kiểm thử Kỹ thuật (QA Verification Commands)

```powershell
# 1. Kiểm tra TypeScript Strict Typecheck
pnpm --filter @sumistore/admin typecheck
# Output: tsc --noEmit -> Exit code 0 (PASS, hoàn toàn 0 lỗi kiểu)

# 2. Kiểm tra ESLint
pnpm --filter @sumistore/admin lint
# Output: next lint -> ✔ No ESLint warnings or errors -> Exit code 0 (PASS)

# 3. Đóng gói Next.js Production Build
pnpm --filter @sumistore/admin build
# Output:
# Route (app)                              Size     First Load JS
# ┌ ○ /                                    187 B           239 kB
# ├ ○ /_not-found                          876 B          88.4 kB
# ├ ƒ /api/admin/[...path]                 0 B                0 B (BFF Proxy)
# ├ ○ /customers                           3.6 kB          127 kB
# ├ ○ /dashboard                           188 B           239 kB
# ├ ○ /fulfillment                         9.54 kB         138 kB
# ├ ○ /login                               5.09 kB        92.7 kB (MỚI P06)
# ├ ○ /orders                              3.14 kB         129 kB
# ├ ○ /payments                            9.53 kB         138 kB
# ├ ○ /products                            11.2 kB         140 kB
# ├ ○ /settings                            5.44 kB         128 kB
# └ ○ /wallet                              5.54 kB         134 kB
# Total: 13/13 static/dynamic routes generated successfully -> Exit code 0 (PASS)
```

---

## 5. Danh mục File Sở hữu Được Tạo / Chỉnh Sửa Trong P06

Toàn bộ 100% file nằm trong `apps/admin/**`:
1. `apps/admin/src/lib/auth-context.tsx`: Context quản lý phiên, xác thực người dùng, bảo vệ route `<RequireAdminAuth>`.
2. `apps/admin/src/lib/admin-data-provider.ts`: Lớp dữ liệu hợp nhất `LiveAdminDataProvider` và `MockAdminDataProvider`.
3. `apps/admin/src/app/api/admin/[...path]/route.ts`: Thin BFF proxy forwarding cùng origin tới `:3001`.
4. `apps/admin/src/app/login/page.tsx`: Màn hình đăng nhập quản trị viên tiếng Việt.
5. `apps/admin/src/app/layout.tsx`: Tích hợp `AdminAuthProvider` vào toàn bộ ứng dụng.
6. `apps/admin/src/components/AdminHeader.tsx`: Bổ sung menu người dùng, hiển thị vai trò OWNER/ADMIN và chức năng đăng xuất.
7. `apps/admin/src/components/AdminShell.tsx`: Tích hợp bảo vệ phiên `<RequireAdminAuth>`.
8. `apps/admin/src/components/DemoBanner.tsx`: Hiển thị dải băng trạng thái động theo `dataMode`.
9. `apps/admin/src/components/ProductPriceDrawer.tsx`: Bổ sung kiểm tra version 409, banner xung đột phiên bản, hỗ trợ `salePriceVnd: null`.
10. `apps/admin/src/app/products/page.tsx`: Nối data provider, phân trang server, polling sync run, xử lý stock null an toàn.
11. `apps/admin/src/app/wallet/page.tsx`: Nối data provider, xử lý số dư null = "Chưa xác minh", giữ số dư khi lỗi.
12. `apps/admin/src/components/WalletBalanceCard.tsx`: Hiển thị "Chưa xác minh" khi số dư null.
13. `apps/admin/src/app/payments/page.tsx`: Nối data provider, tôn trọng cờ TEST và tuân thủ Telegram Stars.
14. `apps/admin/src/app/fulfillment/page.tsx`: Nối data provider theo hợp đồng P05, timeline an toàn, cấm retry POST.
15. `apps/admin/src/app/page.tsx`: Nối overview provider, tắt chart giả trong live read mode.
16. `apps/admin/src/app/customers/page.tsx`: Gắn nhãn `WAITING_FOR_CODEX_SDK` bảo vệ thông tin PII.
17. `apps/admin/tsconfig.json`: Ánh xạ alias `@sumistore/contracts` tới gói chia sẻ.
18. `apps/admin/P06_PROVIDER_MAPPING.md`: Bảng đặc tả khớp nối mô hình dữ liệu chi tiết.
19. `apps/admin/P06_UI_HANDOFF.md`: Tài liệu bàn giao kỹ thuật này.
20. `apps/admin/P06_UI_QA_REPORT.md`: Báo cáo kiểm thử chất lượng giao diện toàn diện P06.

*Giao diện Quản trị SumiStore P06 đã hoàn thiện việc tích hợp dữ liệu, đảm bảo tính trung thực, an toàn bảo mật và sẵn sàng đồng hành cùng các bài kiểm thử tích hợp toàn diện của hệ thống.*


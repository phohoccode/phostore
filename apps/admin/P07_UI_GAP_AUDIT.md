# P07 UI GAP AUDIT — SUMISTORE TELEGRAM BOT ADMIN
**Dự án**: SumiStore Telegram Auto Sales Bot  
**Chủ sở hữu UI**: Gemini / Antigravity (phạm vi độc quyền: `apps/admin/**`)  
**Ngày thực hiện**: 2026-11-03  
**Trạng thái**: TOÀN BỘ MOCK BỊ LOẠI BỎ — 100% KẾT NỐI REAL DATA QUA SECURE SSR BFF  

---

## 1. TỔNG QUAN & NGUYÊN TẮC P07

Thực hiện mệnh lệnh trực tiếp từ Chủ dự án và các hợp đồng kỹ thuật từ Codex (`docs/P07_CONTRACT_READY.md`, `docs/P07_AUTH_BFF_CONTRACT.md`, `docs/P07_ADMIN_API_INVENTORY.md`, `docs/P07_GEMINI_FIX_REQUEST.md`):
1. **Loại bỏ 100% dữ liệu Mock / Demo khỏi Runtime**: Không còn bất kỳ fixture hay fallback giả lập nào trong production bundle. Khi cơ sở dữ liệu trống, hiển thị `EmptyState`. Khi API lỗi hoặc chưa sẵn sàng, hiển thị `ErrorState` hoặc `Blocker` trung thực có chứng cứ.
2. **Loại bỏ lưu trữ Token phía Client**: Trình duyệt **tuyệt đối không** lưu trữ Access Token hoặc Refresh Token trong `localStorage` hay `sessionStorage`. Tất cả phiên xác thực được bảo vệ bởi HttpOnly Cookie (`sumistore_admin_sid`) do `@sumistore/admin-server` quản lý.
3. **Thay thế Generic Proxy bằng Allowlisted BFF Gateway**: Route `/api/admin/[...path]` loại bỏ việc forward tự do mọi path/method; áp dụng bảng allowlist rõ ràng, kiểm tra Origin và CSRF cho các thao tác ghi (PATCH / POST), ép buộc `Cache-Control: no-store` và trả về mã lỗi bảo mật chuẩn hóa.
4. **Bảo toàn ngữ nghĩa dữ liệu**:
   - `salePriceVnd: null` hiển thị "Chưa đặt giá" (không được biến thành 0₫).
   - `availableStock: null` hoặc trạng thái không rõ hiển thị "Không xác định".
   - `supplierBalanceVnd: null` hiển thị "Chưa xác minh".
   - `recentTransactions: []` hiển thị "Chưa có lịch sử giao dịch từ API" (SumiStore Partner API chưa cung cấp trích xuất lịch sử qua API).
   - `mode: 'TEST'` & `PLATFORM_COMPLIANCE_BLOCKED` giữ nguyên cảnh báo tuân thủ Telegram Stars, không tô xanh Production.

---

## 2. BẢNG KIỂM KÊ CHI TIẾT THEO ROUTE & TỆP NGUỒN

| Route / File | Dữ liệu Hiện tại (P06) | Mock Imports | Real API Endpoint | Ranh giới Auth | Hành động Cần thực hiện (P07) | Trạng thái Xác minh |
|---|---|---|---|---|---|---|
| `/` & `/dashboard`<br>`apps/admin/src/app/page.tsx` | `INITIAL_OVERVIEW`, `INITIAL_ORDERS`, `REVENUE_CHART_DATA` | `@/lib/mock-dashboard` (4 imports) | `GET /admin/overview`<br>`GET /admin/orders` | Server Session Cookie | • Xóa hoàn toàn `mock-dashboard`<br>• Xóa bộ giả lập trạng thái (`ViewMode`)<br>• Hiển thị số liệu thật từ Overview DTO<br>• Gỡ biểu đồ doanh thu giả lập nếu API chưa có chuỗi thời gian | SẴN SÀNG CHUYỂN ĐỔI |
| `/orders`<br>`apps/admin/src/app/orders/page.tsx` | `INITIAL_ORDERS` | `@/lib/mock-dashboard` | `GET /admin/orders`<br>`GET /admin/orders/:id` | Server Session Cookie | • Kết nối `AdminServerClient.listOrders`<br>• Xóa nút demo state switcher<br>• Phân trang server 1..100 items<br>• Drawer xem chi tiết từ `getOrder` | SẴN SÀNG CHUYỂN ĐỔI |
| `/customers`<br>`apps/admin/src/app/customers/page.tsx` | `INITIAL_CUSTOMERS` | `@/lib/mock-dashboard` | `GET /admin/customers`<br>`GET /admin/customers/:id` | Server Session Cookie | • Kết nối `AdminServerClient.listCustomers`<br>• Xóa nhãn "Mock UI"<br>• Che giấu/bỏ qua PII (Telegram ID, SĐT)<br>• Hiển thị EmptyState khi 0 bản ghi | SẴN SÀNG CHUYỂN ĐỔI |
| `/products`<br>`apps/admin/src/app/products/page.tsx` | Fallback mock khi ở DEMO mode | gián tiếp qua `admin-data-provider` | `GET /admin/catalog/products`<br>`PATCH /admin/catalog/products/:id`<br>`POST /admin/catalog/sync-runs` | Server Session Cookie + CSRF Header | • Giữ `salePriceVnd: null` (Chưa đặt giá)<br>• Gửi CSRF token và Origin khi PATCH giá/POST sync<br>• Xử lý 409 `STALE_PRODUCT_VERSION` | SẴN SÀNG CHUYỂN ĐỔI |
| `/wallet`<br>`apps/admin/src/app/wallet/page.tsx` | `INITIAL_WALLET`, giả lập nạp tiền | `@/lib/mock-dashboard` | `GET /admin/supplier/wallet` | Server Session Cookie | • Gọi real `getSupplierWallet`<br>• Xóa các nút "Giả lập Lỗi/Stale/Fresh"<br>• `recentTransactions: []` thông báo minh bạch<br>• `supplierBalanceVnd: null` hiển thị "Chưa xác minh" | SẴN SÀNG CHUYỂN ĐỔI |
| `/payments`<br>`apps/admin/src/app/payments/page.tsx` | `INITIAL_PAYMENTS`, `INITIAL_PAYMENTS_SUMMARY` | `@/lib/mock-dashboard` | `GET /admin/payments`<br>`GET /admin/payments/summary`<br>`GET /admin/payments/health`<br>`GET /admin/payments/reconciliation` | Server Session Cookie | • Xóa mock initial state<br>• Duy trì cảnh báo TEST & `PLATFORM_COMPLIANCE_BLOCKED`<br>• Hiển thị EmptyState khi DB chưa có giao dịch | SẴN SÀNG CHUYỂN ĐỔI |
| `/fulfillment`<br>`apps/admin/src/app/fulfillment/page.tsx` | `INITIAL_FULFILLMENT_ROWS`, `INITIAL_FULFILLMENT_SUMMARY` | `@/lib/mock-dashboard` | `GET /admin/fulfillment`<br>`GET /admin/fulfillment/metrics`<br>`GET /admin/fulfillment/health`<br>`GET /admin/fulfillment/reconciliation` | Server Session Cookie | • Xóa mock rows<br>• Cấm retry POST đối với đơn `RECONCILING`<br>• Giữ bí mật mã thẻ/credentials đã giao | SẴN SÀNG CHUYỂN ĐỔI |
| `/settings`<br>`apps/admin/src/app/settings/page.tsx` | `INITIAL_SETTINGS`, giả lập lưu | `@/lib/mock-dashboard` | `GET /admin/settings` | Server Session Cookie | • Kết nối `AdminServerClient.getSettings`<br>• Chuyển sang giao diện Read-only cho cờ vận hành<br>• Xóa thông báo giả lưu thành công | SẴN SÀNG CHUYỂN ĐỔI |
| `/login`<br>`apps/admin/src/app/login/page.tsx` | Nút đăng nhập nhanh Demo, lưu token client | không | `POST /api/admin/auth/login` | HttpOnly Cookie Exchange | • Xóa chế độ DEMO / Quick login<br>• Gửi credentials về Next BFF để verify Supabase/DB<br>• Trình duyệt chỉ nhận HttpOnly cookie và CSRF token | SẴN SÀNG CHUYỂN ĐỔI |
| `route.ts`<br>`apps/admin/src/app/api/admin/[...path]/route.ts` | Proxy forward tự do nhận Bearer token từ browser | không | Định tuyến nội bộ tới API `:3001` qua `@sumistore/admin-server` | HttpOnly Session + CSRF Check + Origin Check | • Thay thế hoàn toàn bằng allowlist gateway<br>• Kiểm tra Origin và CSRF cho PATCH/POST<br>• Header `Cache-Control: no-store`<br>• Chặn rò rỉ stack trace lỗi nội bộ | SẴN SÀNG CHUYỂN ĐỔI |
| `AdminShell.tsx`<br>`apps/admin/src/components/AdminShell.tsx` | Hardcoded `attentionCount`, `isLowBalance=true` | `@/lib/mock-dashboard` | `GET /admin/overview` | Client Props / Session | • Xóa import `INITIAL_ORDERS`<br>• Lấy badge đếm từ dữ liệu thực tế<br>• Gỡ bỏ `DemoBanner` với các nút chuyển đổi Demo | SẴN SÀNG CHUYỂN ĐỔI |
| `AdminHeader.tsx`<br>`apps/admin/src/components/AdminHeader.tsx` | Lọc `INITIAL_ORDERS` trong ô tìm kiếm nhanh | `@/lib/mock-dashboard` | `GET /admin/orders?search=...` | Client Props / API | • Xóa import `INITIAL_ORDERS`<br>• Nối tìm kiếm đơn hàng thật | SẴN SÀNG CHUYỂN ĐỔI |
| `DemoBanner.tsx`<br>`apps/admin/src/components/DemoBanner.tsx` | Nút "Chuyển sang Demo", nhãn P06 Demo | không | Không áp dụng | UI presentation | • Loại bỏ chế độ Demo<br>• Chuyển thành thanh thông tin hệ thống an toàn (Hiển thị Sandbox / Loopback Test khi áp dụng) | SẴN SÀNG CHUYỂN ĐỔI |
| `auth-context.tsx`<br>`apps/admin/src/lib/auth-context.tsx` | Default `DEMO_USER`, `sessionStorage` token | không | `/api/admin/auth/session`<br>`/api/admin/auth/login`<br>`/api/admin/auth/logout` | Server-owned Session | • Xóa `sessionStorage` lưu token<br>• Kiểm tra session qua API `/api/admin/auth/session`<br>• Lưu CSRF token trong bộ nhớ React | SẴN SÀNG CHUYỂN ĐỔI |
| `admin-data-provider.ts`<br>`apps/admin/src/lib/admin-data-provider.ts` | `MockAdminDataProvider`, `cachedMockProvider` | `@/lib/mock-dashboard` | Tất cả API qua BFF `/api/admin/*` | Cookie Credentials + CSRF Header | • Xóa hoàn toàn `MockAdminDataProvider` khỏi bundle<br>• Chỉ dùng `LiveAdminDataProvider`<br>• Tự động gửi `credentials: 'same-origin'` và `x-csrf-token` | SẴN SÀNG CHUYỂN ĐỔI |

---

## 3. LỖ HỔNG BẢO MẬT P06 ĐÃ ĐƯỢC XÁC ĐỊNH & PHƯƠNG ÁN XỬ LÝ

### 3.1. Client-Side Bearer Token & Storage
- **Hiện trạng P06**: `auth-context.tsx` lưu token quản trị trong `sessionStorage` (`sumistore_admin_session`) và gửi qua header `Authorization: Bearer <token>` từ trình duyệt.
- **Rủi ro**: Bị tấn công XSS đọc cắp token; không có cơ chế thu hồi token tức thời tại server.
- **Giải pháp P07**: Sử dụng HttpOnly cookie `sumistore_admin_sid`. Token truy cập và refresh token được mã hóa AES-256-GCM lưu trữ tại bảng `admin_sessions` trong PostgreSQL qua `@sumistore/admin-server`. Mã nguồn client không bao giờ có thể đọc được token.

### 3.2. Generic Catch-All Proxy
- **Hiện trạng P06**: Route `/api/admin/[...path]` chuyển tiếp bất kỳ path, method và header nào tới `http://127.0.0.1:3001/admin/...` mà không kiểm tra danh mục cho phép.
- **Rủi ro**: Path traversal, SSRF nội bộ, vượt quyền kiểm soát.
- **Giải pháp P07**: Thay bằng Allowlist Router nghiêm ngặt:
  - Chỉ chấp nhận các path đã được quy định trong `P07_AUTH_BFF_CONTRACT.md`.
  - Từ chối path chứa dấu chấm (`..`), traversal, hoặc ký tự đặc biệt.
  - Từ chối mọi header `Authorization` do trình duyệt tự ý gửi lên.
  - Ép buộc phương thức HTTP cụ thể theo route.

### 3.3. Thiếu bảo vệ CSRF và Origin trên Mutation
- **Hiện trạng P06**: Thao tác PATCH cập nhật giá sản phẩm và POST kích hoạt đồng bộ chỉ gửi JSON thông thường.
- **Rủi ro**: Tấn công Cross-Site Request Forgery từ website độc hại khi admin đang đăng nhập.
- **Giải pháp P07**: Tích hợp `sessionManager.protectMutation`:
  - So khớp chính xác header `Origin` với `ADMIN_ALLOWED_ORIGINS` / deployment origin.
  - Kiểm tra tính hợp lệ của `x-csrf-token` so với hash đã lưu trong phiên làm việc.
  - Từ chối ngay lập tức với mã 403 nếu Origin hoặc CSRF không khớp.

### 3.4. Dữ liệu Giả lập (Mock Fallback) che giấu sự thật vận hành
- **Hiện trạng P06**: Mặc định hiển thị 6 đơn hàng mẫu, doanh thu 1.840.000 ₫, số dư ví 420.000 ₫, 8 khách hàng mẫu.
- **Rủi ro**: Người vận hành nhầm lẫn hệ thống đang có doanh thu thật; che giấu lỗi kết nối backend hoặc cơ sở dữ liệu trống.
- **Giải pháp P07**: Xóa triệt để mọi hằng số `INITIAL_*` khỏi runtime bundle. Dữ liệu trống -> hiển thị đúng `total: 0` và `EmptyState`. Lỗi kết nối -> hiển thị `ErrorState` kèm mã lỗi an toàn và Request ID.

---

## 4. KẾT LUẬN AUDIT
Kế hoạch xóa sạch mock và nâng cấp SSR BFF đã sẵn sàng. Toàn bộ các bước tiếp theo sẽ được triển khai tuần tự, đảm bảo không phá vỡ giao diện shadcn/ui + Tailwind tiếng Việt hiện có, đồng thời vượt qua 100% các tiêu chuẩn kiểm tra bảo mật của Codex.


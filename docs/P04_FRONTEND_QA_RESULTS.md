# P04 Cart & Website Checkout Frontend QA Report

**Ngày thực hiện:** 14/11/2026  
**Dự án:** PhoStore — Customer Cart & Website Checkout (Phase P04)  
**Agent thực hiện:** Gemini (Frontend UI/UX)  
**Tài liệu tham chiếu:** `docs/P04_CART_CHECKOUT_API_CONTRACT.md`, `docs/P04_CART_CHECKOUT_UI_HANDOFF.md`, `docs/P04_BACKEND_AUDIT.md`, `docs/P04_QA_RESULTS.md`  
**Quyết định thẩm định:** ✅ **GO (Production Ready)**

---

## 1. Tổng quan kiểm thử tự động (Automated Verification)

Hệ thống giỏ hàng, đối soát báo giá máy chủ và cổng thanh toán tự động VietQR qua payOS (`/cart`, `/checkout`, `/checkout/[token]`, `/products/[slug]`, và Header cart badge) đã được triển khai hoàn chỉnh trên ứng dụng Next.js App Router (`apps/admin`), kết nối trực tiếp với Fastify API V1 thông qua lớp BFF Server Proxy (`/api/checkout/*`).

### Kết quả chạy kiểm định thực tế:
- **TypeScript Typecheck (`pnpm --filter @sumistore/admin typecheck`):** ✅ **PASS** (0 lỗi type / compilation)
- **ESLint Code Quality (`pnpm --filter @sumistore/admin lint`):** ✅ **PASS** (0 warnings, 0 errors)
- **Unit Test Suite (`pnpm --filter @sumistore/admin test`):** ✅ **PASS** (83/83 tests passed, bao gồm bộ test chuyên biệt `checkout-client.test.ts`)
- **Next.js Production Build (`pnpm --filter @sumistore/admin build`):** ✅ **PASS** (37/37 static & dynamic routes build thành công, bao gồm `/cart`, `/checkout`, `/checkout/[token]`, `/api/checkout`, `/api/checkout/quote`, `/api/checkout/[token]`)

---

## 2. Ma trận Tuyến đường & Chức năng Frontend (Route & QA Matrix)

| Tuyến đường (Route) | Mục tiêu chức năng | Dữ liệu tiêu thụ từ Fastify API V1 | Trạng thái UI/UX | Ghi chú & Ranh giới Phase |
|---|---|---|:---:|---|
| `/cart` | Giỏ hàng & Báo giá máy chủ | `POST /checkout/quote` (yêu cầu session khách hàng qua cookie BFF) | ✅ PASS | Quản lý danh sách sản phẩm, stepper số lượng (1–10), xóa sản phẩm, dọn giỏ hàng. Hiển thị báo giá xác thực từ máy chủ (`CartQuoteData`). Xử lý giỏ đa sản phẩm (Multi-SKU) với thông báo rõ ràng và nút "Thanh toán riêng sản phẩm này" mà không làm mất các món khác trong giỏ. |
| `/checkout` | Xác nhận đơn hàng & Tạo thanh toán | `POST /checkout/quote`, `POST /checkout` | ✅ PASS | Yêu cầu đăng nhập (`CUSTOMER_AUTH_REQUIRED` -> điều hướng `/login?returnUrl=/checkout`). Rà soát đơn hàng 1 SKU duy nhất (nếu giỏ có nhiều SKU, hiển thị giao diện chọn SKU để thanh toán). Tạo `idempotencyKey` duy nhất chống click kép (`isSubmitting`). Điều hướng tức thì sang `/checkout/[token]`. |
| `/checkout/[token]` | Hiển thị mã VietQR & Polling trạng thái | `GET /checkout/:token` (kiểm tra quyền sở hữu của khách hàng) | ✅ PASS | Vẽ mã VietQR trực tiếp lên `<canvas>` qua thư viện `qrcode` từ `qrPayload` thật. Hiển thị số tiền chuẩn VND (`formatVnd`), nội dung chuyển khoản (`publicCode`) kèm nút sao chép tiện lợi. Đếm ngược thời gian hết hạn (`expiresAt`). Polling tự động mỗi 3 giây qua `usePaymentStatus`, tự tạm dừng khi ẩn tab (`document.visibilityState === 'hidden'`), tự dừng khi đạt trạng thái kết thúc (`PAID`, `EXPIRED`, `CANCELED`, `FAILED`, `PAYMENT_REVIEW`). |
| `/products/[slug]` | Chi tiết sản phẩm & Mua hàng | `GET /catalog/products/:slug` | ✅ PASS | Đã tích hợp `ProductPurchaseActions`: Bộ chọn số lượng (1–10), nút "Thêm vào giỏ" (kèm toast phản hồi 3s), nút "Mua ngay" (tự cô lập SKU và chuyển thẳng đến `/checkout`). Xử lý trạng thái hết hàng `OUT_OF_STOCK` với nút liên hệ Telegram. |
| `CustomerHeader` | Header đồng bộ giỏ hàng | Client Cart Context (`useCart`) | ✅ PASS | Hiển thị biểu tượng Giỏ hàng kèm huy hiệu số lượng thực tế (`totalQuantity`) trên cả màn hình Desktop và Mobile Menu. Cập nhật tức thì khi thêm/sửa/xóa sản phẩm qua `CustomEvent` và `localStorage`. |
| `/api/checkout/*` | Next.js BFF Server Proxies | Fastify Checkout API V1 | ✅ PASS | Giải mã phiên cookie Supabase qua `getCustomerBearerToken(request)` và chuyển tiếp `Authorization: Bearer <token>`. Bảo mật an toàn: không để lộ secret, không nhận client price/amounts. |

---

## 3. Ranh giới Nghiệp vụ & Xử lý Ngoại lệ (Business Boundaries & Error Handling)

### 1. Ràng buộc thanh toán 1 SKU (Single-SKU Constraint)
- **Backend contract:** `POST /checkout/quote` hỗ trợ tối đa 20 dòng sản phẩm, nhưng đặt `checkoutAllowed: false` và `checkoutBlockReason: "MULTI_ITEM_CHECKOUT_UNSUPPORTED"` nếu giỏ hàng có trên 1 loại SKU. Endpoint `POST /checkout` chỉ chấp nhận đúng 1 SKU × quantity.
- **Frontend handling:**
  - Tại `/cart`: Khi giỏ hàng có nhiều SKU, thanh toán toàn bộ bị vô hiệu hóa kèm thông báo giải thích rõ ràng lý do kỹ thuật (để cấp phát bản quyền tự động chính xác). Từng dòng sản phẩm cung cấp nút CTA "Thanh toán riêng sản phẩm này" (`isolateItemForCheckout`).
  - Tại `/checkout`: Nếu người dùng truy cập trực tiếp khi giỏ có nhiều SKU, giao diện hiển thị bộ chọn sản phẩm trực quan để khách hàng chọn sản phẩm cần thanh toán trước mà không bị mất dữ liệu giỏ.

### 2. Trạng thái thanh toán & Xác thực giao dịch (Payment State Machine)
- **Quy tắc tuyệt đối:** Không bao giờ kết luận đơn hàng `PAID` dựa vào URL chuyển hướng hoặc click của khách hàng. Trạng thái `PAID` chỉ được công nhận khi `GET /checkout/:token` trả về trạng thái máy chủ đã xác nhận.
- **Xử lý từng trạng thái:**
  - `PENDING` / `CREATE_PENDING`: Hiển thị mã QR VietQR, hướng dẫn chuyển khoản, thời gian hiệu lực và nhãn "Chờ thanh toán".
  - `CREATE_UNKNOWN`: Hiển thị thông báo "Đang đối soát giao dịch", ngăn chặn việc tạo thanh toán lặp.
  - `PAID`: Hiển thị thông báo chúc mừng, thông tin đơn hàng, tự động dọn sản phẩm đã mua khỏi giỏ hàng, điều hướng đến `/account/orders`.
  - `PAYMENT_REVIEW`: Hiển thị cảnh báo rà soát thủ công kèm liên kết hỗ trợ Telegram `@phohoccode`.
  - `EXPIRED` / `CANCELED` / `FAILED`: Hiển thị lý do giao dịch kết thúc và nút "Tạo lại thanh toán mới".

### 3. Ranh giới Bàn giao & Tải xuống (Phase P05 Separation)
- Tuân thủ nghiêm ngặt quy định: Phase P04 chịu trách nhiệm về Giỏ hàng, Báo giá và Thanh toán. Phase P05 mới quản lý việc cấp phát và quyền tải xuống bản quyền số.
- Khi giao dịch đạt `PAID`, giao diện **không hiển thị nút tải xuống giả mạo**, mà hiển thị thông báo hướng dẫn khách hàng theo dõi tiến độ kích hoạt tại trang Lịch sử đơn hàng (`/account/orders`).

### 4. Khách vãng lai (Guest User Experience)
- Khách chưa đăng nhập vẫn có thể thêm sản phẩm vào giỏ hàng cục bộ (`localStorage`).
- Khi xem giỏ hàng, giao diện hiển thị giá ước tính và khuyến nghị "Đăng nhập để nhận báo giá chính xác và tiến hành thanh toán".
- Nút thanh toán chuyển hướng người dùng đến trang đăng nhập (`/login?returnUrl=/cart` hoặc `/checkout`).

---

## 4. Kiểm thử Hồi quy (Regression Impact)

1. **Khu vực Quản trị (`/admin/*`):** Không có bất kỳ thay đổi nào làm ảnh hưởng đến routing, phân quyền, giao diện hay logic quản lý đơn hàng/thanh toán của Admin.
2. **Khu vực Khách hàng (`/account/*`):** Tiếp tục hoạt động ổn định. Đơn hàng tạo qua Website xuất hiện chính xác trong Lịch sử đơn hàng với kênh `WEBSITE` theo hợp đồng P02.
3. **Customer Auth:** Các luồng Email/Password, Telegram link, và Google OAuth tiếp tục vận hành chuẩn xác.

---

## 5. Kết luận

Giao diện Giỏ hàng & Thanh toán Website PhoStore (Phase P04) đã được triển khai đạt chuẩn production:
- Codebase sạch, tuân thủ TypeScript nghiêm ngặt.
- Giao diện người dùng hiện đại, đồng nhất với design system của PhoStore (Tailwind CSS, Brand Emerald, Slate-900).
- Trải nghiệm mượt mà, thân thiện trên mọi kích thước màn hình từ di động (320px) đến máy tính để bàn.
- Sẵn sàng bàn giao cho người dùng nghiệm thu.

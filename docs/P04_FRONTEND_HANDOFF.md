# P04 Frontend Handoff — Cart & Website Checkout (Next.js UI/UX)

**Dự án:** PhoStore  
**Giai đoạn:** Phase P04 — Cart & Website Checkout  
**Agent thực hiện:** Gemini (Frontend UI/UX)  
**Tiếp nhận từ:** Codex (Backend API Contract & Handoff)  
**Sẵn sàng cho:** Nghiệm thu & Chuẩn bị Phase P05 (Delivery & Fulfillment)

---

## 1. Kiến trúc triển khai & Danh mục Tệp tin

Tất cả các chức năng thuộc Phase P04 được tích hợp trực tiếp vào ứng dụng Next.js hiện hữu (`apps/admin`) mà không tạo thêm ứng dụng mới hoặc làm gián đoạn khu vực Admin/Customer hiện tại.

### A. Next.js BFF Proxy Endpoints:
- `apps/admin/src/lib/server/checkout-api.ts`: Helper server-side chuyển tiếp yêu cầu từ trình duyệt sang Fastify API V1, tự động giải mã Supabase bearer token từ cookie `sb-*-auth-token`.
- `apps/admin/src/app/api/checkout/quote/route.ts`: Endpoint BFF cho `POST /checkout/quote`.
- `apps/admin/src/app/api/checkout/route.ts`: Endpoint BFF cho `POST /checkout`.
- `apps/admin/src/app/api/checkout/[token]/route.ts`: Endpoint BFF cho `GET /checkout/:token`.

### B. Client SDK & Trạng thái Giỏ hàng:
- `apps/admin/src/lib/checkout-client.ts`: Client API layer cung cấp `fetchCartQuote`, `createCheckout`, `fetchCheckoutStatus`, `getPaymentStatusMeta`, `getCheckoutErrorMessage`, `formatCheckoutError`.
- `apps/admin/src/lib/cart-context.tsx`: Context & Hook `useCart()` quản lý giỏ hàng đồng bộ `localStorage` (`phostore_cart_v1`), hỗ trợ `addItem`, `updateQuantity`, `removeItem`, `clearCart`, `isolateItemForCheckout`, `totalQuantity`, `estimatedTotalVnd`.
- `apps/admin/src/lib/use-payment-status.ts`: Hook polling trạng thái thanh toán theo chu kỳ 3s, tự ngắt khi tab ẩn hoặc khi giao dịch đạt trạng thái kết thúc (`PAID`, `EXPIRED`, `CANCELED`, `FAILED`, `PAYMENT_REVIEW`).
- `apps/admin/src/components/RouteProviders.tsx`: Bọc `CartProvider` xung quanh toàn bộ ứng dụng người dùng.

### C. Giao diện Người dùng (UI Components & Pages):
- `apps/admin/src/components/storefront/product-purchase-actions.tsx`: Bộ điều khiển đặt mua tại trang chi tiết sản phẩm (chọn số lượng 1–10, "Thêm vào giỏ", "Mua ngay").
- `apps/admin/src/app/products/[slug]/page.tsx`: Tích hợp `ProductPurchaseActions`.
- `apps/admin/src/components/customer-auth/customer-header.tsx`: Bổ sung liên kết Giỏ hàng kèm huy hiệu số lượng thực tế trên Desktop và Mobile.
- `apps/admin/src/components/checkout/cart-view.tsx`: Giao diện giỏ hàng hoàn chỉnh, kết nối báo giá máy chủ và hỗ trợ cô lập sản phẩm cho giỏ nhiều SKU.
- `apps/admin/src/app/cart/page.tsx` & `loading.tsx`: Trang Giỏ hàng và skeleton tải đồng bộ.
- `apps/admin/src/components/checkout/checkout-view.tsx`: Giao diện rà soát đơn hàng, xác thực tài khoản nhận bản quyền, tạo khóa `idempotencyKey` và khởi tạo cổng payOS.
- `apps/admin/src/app/checkout/page.tsx` & `loading.tsx`: Trang Checkout và skeleton tải đồng bộ.
- `apps/admin/src/components/checkout/checkout-payment-view.tsx`: Giao diện quét mã VietQR qua Canvas, đếm ngược thời gian, sao chép thông tin chuyển khoản và cập nhật trạng thái trực tiếp.
- `apps/admin/src/app/checkout/[token]/page.tsx` & `loading.tsx`: Trang hướng dẫn thanh toán theo token và skeleton tải đồng bộ.

### D. Kiểm thử Tự động:
- `apps/admin/src/lib/checkout-client.test.ts`: Bộ kiểm thử đơn vị cho việc đối soát báo giá, tạo checkout, lấy trạng thái, ánh xạ mã lỗi tiếng Việt và xử lý metadata.

---

## 2. Các Luồng Trải nghiệm Người dùng (Key User Flows)

1. **Khám phá & Thêm vào giỏ:**
   - Tại `/products/[slug]`, người dùng có thể chọn số lượng (1–10).
   - Bấm **"Thêm vào giỏ"**: Sản phẩm được lưu vào `localStorage`, hiển thị thông báo phản hồi nhanh 3s, biểu tượng giỏ trên Header tự động cập nhật số lượng badge.
   - Bấm **"Mua ngay"**: Sản phẩm được thêm vào giỏ, tự động kích hoạt chế độ cô lập SKU đơn lẻ và chuyển hướng ngay sang `/checkout`.

2. **Quản lý Giỏ hàng (`/cart`):**
   - Khách vãng lai xem giỏ hàng với giá ước tính, nhận thông báo khuyến khích đăng nhập để nhận báo giá máy chủ.
   - Người dùng đã đăng nhập tự động nhận báo giá xác thực từ `POST /api/checkout/quote`.
   - Nếu giỏ hàng có nhiều hơn 1 SKU, giao diện hiển thị giải thích rõ ràng và cung cấp nút **"Thanh toán riêng sản phẩm này"** cho từng mục.

3. **Xác nhận & Khởi tạo Thanh toán (`/checkout`):**
   - Yêu cầu người dùng đã đăng nhập (nếu chưa, chuyển hướng sang `/login?returnUrl=/checkout`).
   - Rà soát chính xác 1 SKU duy nhất, đơn giá và tổng tiền từ máy chủ.
   - Khách bấm **"Tạo mã thanh toán VietQR"**: Hệ thống tạo `idempotencyKey` an toàn, gửi yêu cầu đến `POST /api/checkout`, nhận `PaymentView` và điều hướng ngay sang `/checkout/[token]`.

4. **Quét mã VietQR & Polling trạng thái (`/checkout/[token]`):**
   - Hệ thống render mã VietQR sắc nét lên `<canvas>` từ chuỗi `qrPayload`.
   - Hiển thị số tiền và nội dung chuyển khoản (`publicCode`) kèm nút sao chép 1 chạm.
   - Bộ đếm ngược thời gian hiệu lực (`expiresAt`).
   - Hook `usePaymentStatus` tự động kiểm tra mỗi 3 giây:
     - Khi tiền về và backend ghi nhận `PAID`: Màn hình chuyển sang giao diện chúc mừng, tự động dọn sản phẩm khỏi giỏ hàng, hướng dẫn khách hàng truy cập `/account/orders` để theo dõi bản quyền số.
     - Nếu giao dịch hết hạn hoặc thất bại: Hiển thị hướng dẫn tạo lại đơn mới hoặc liên hệ hỗ trợ Telegram.

---

## 3. Lệnh Kiểm thử & Xác minh (Verification Commands)

```bash
# Kiểm tra TypeScript
pnpm --filter @sumistore/admin typecheck

# Kiểm tra ESLint
pnpm --filter @sumistore/admin lint

# Chạy toàn bộ Unit Tests (83 tests)
pnpm --filter @sumistore/admin test

# Chạy riêng bộ test Checkout
pnpm --filter @sumistore/admin exec tsx --tsconfig tsconfig.json --test "src/lib/checkout-client.test.ts"

# Build production Next.js
pnpm --filter @sumistore/admin build
```

---

## 4. Ranh giới chuyển giao cho Phase P05

- **Phase P04 đã hoàn thành trọn vẹn:** Giỏ hàng, báo giá, thanh toán payOS VietQR và đồng bộ đơn hàng `WEBSITE` với Lịch sử đơn hàng P02.
- **Phase P05 tiếp theo:** Sẽ triển khai cơ chế kiểm tra tính hợp lệ và cấp phát bản quyền số, hiển thị thông tin tài khoản / license key hoặc tải xuống tài nguyên trực tiếp tại trang chi tiết đơn hàng `/account/orders/[id]`.

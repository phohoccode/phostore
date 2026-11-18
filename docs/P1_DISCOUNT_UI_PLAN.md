# P1 DISCOUNT UI PLAN — PHOSTORE (ADMIN & CHECKOUT)

Tài liệu này xác định kiến trúc, bản đồ màn hình, thành phần giao diện, luồng API và máy trạng thái UX cho tính năng mã giảm giá P1 trên PhoStore (Next.js App Router + Fastify V1 BFF), tuân thủ nghiêm ngặt hợp đồng `docs/P1_DISCOUNT_API_CONTRACT.md` và mã nguồn backend đã hoàn thiện.

---

## 1. Screen Map (Bản đồ màn hình)

```
[ PhoStore App Router ]
├── /admin (Protected Admin Area)
│   ├── /admin/discounts (Trang danh sách mã giảm giá)
│   │   ├── Navigation Item: Menu Quản trị → "Mã giảm giá" (Icon: Tag)
│   │   ├── Bộ lọc: Trạng thái (Tất cả / Hoạt động / Tạm tắt), Chế độ (Tất cả / Công khai / Riêng tư)
│   │   ├── Tìm kiếm mã (Debounced search filter)
│   │   ├── Bảng dữ liệu phân trang server-side: Mã, Loại & Giá trị, Phạm vi, Hiển thị, Lượt dùng, Hiệu lực, Thao tác
│   │   ├── Modal / Drawer: "Tạo mã giảm giá mới"
│   │   ├── Modal / Drawer: "Chỉnh sửa mã giảm giá" (khóa rules nếu đã có reservation)
│   │   ├── Drawer: "Chi tiết & Lịch sử sử dụng mã"
│   │   └── Confirm Dialog: "Xác nhận tắt mã đang hoạt động"
│
└── /checkout (Customer Checkout)
    ├── /checkout (Xác nhận đơn hàng)
    │   ├── Cột trái: Thông tin sản phẩm, Tài khoản nhận hàng, Phương thức thanh toán (VietQR)
    │   └── Cột phải (Tóm tắt thanh toán):
    │       ├── Khối "Mã giảm giá" (Coupon Entry Box)
    │       │   ├── Input nhập mã + Nút "Áp dụng" / "Gỡ mã"
    │       │   ├── Trạng thái kiểm tra (loading), thành công, lỗi chi tiết
    │       │   └── Khối mở rộng "Ưu đãi hiện có" (danh sách PUBLIC codes từ /api/promotions)
    │       └── Chi tiết thanh toán:
    │           ├── Đơn giá niêm yết
    │           ├── Số lượng
    │           ├── Tạm tính (Subtotal)
    │           ├── Giảm giá (Discount amount âm + mã áp dụng)
    │           ├── Phí xử lý (Miễn phí)
    │           └── Tổng thanh toán (Total từ server quote)
    │
    └── /checkout/[token] (Màn hình thanh toán VietQR)
        ├── Hiển thị chi tiết thanh toán đã chốt: Tạm tính, Giảm giá (nếu có), Tổng tiền thanh toán
        └── Khóa hoàn toàn việc sửa coupon sau khi đã sinh QR payOS
```

---

## 2. Component Map (Bản đồ thành phần)

### Admin Components (`apps/admin/src/components/discounts/` & `/admin/(protected)/discounts/`)

| Thành phần | Đường dẫn | Vai trò |
|---|---|---|
| `DiscountListPage` | `app/admin/(protected)/discounts/page.tsx` | Trang quản trị chính: header, filter bar, search, table, pagination, state containers. |
| `DiscountTable` | `components/discounts/discount-table.tsx` | Bảng hiển thị danh sách mã giảm giá, hỗ trợ responsive desktop table và mobile cards. |
| `DiscountFormDrawer` | `components/discounts/discount-form-drawer.tsx` | Drawer tạo mới và chỉnh sửa mã: validation chặt chẽ theo `discountInputSchema`, tìm kiếm chọn Product/Category scope. |
| `DiscountDetailDrawer` | `components/discounts/discount-detail-drawer.tsx` | Drawer xem chi tiết cấu hình mã, số liệu sử dụng thực tế (`reserved`, `redeemed`, `released`), audit log (`createdBy`, `createdAt`, `updatedAt`). |
| `DiscountStatusBadge` | `components/discounts/discount-status-badge.tsx` | Badge hiển thị trạng thái (Đang hoạt động, Tạm tắt, Hết hạn, Chưa bắt đầu) và phạm vi (Public, Private). |

### Customer Components (`apps/admin/src/components/checkout/`)

| Thành phần | Đường dẫn | Vai trò |
|---|---|---|
| `CheckoutCouponSection` | `components/checkout/checkout-coupon-section.tsx` | Khối nhập mã coupon gọn gàng: input code (auto trim & uppercase), nút Áp dụng, nút Gỡ mã, thông báo kết quả. |
| `PublicPromotionsModal` | `components/checkout/public-promotions-modal.tsx` | Danh sách ưu đãi công khai đủ điều kiện lấy từ `/api/promotions`, bấm chọn để điền mã nhanh. |
| `CheckoutView` | `components/checkout/checkout-view.tsx` | Cập nhật luồng quote: truyền `discountCode`, quản lý `appliedCode`, tách bạch subtotal/discount/total, xử lý stale quote và submit an toàn. |
| `CheckoutPaymentView` | `components/checkout/checkout-payment-view.tsx` | Hiển thị chi tiết giảm giá trên đơn hàng payOS đã tạo, đảm bảo số tiền khớp snapshot. |

### Shared / Data Provider Extensions

| Thành phần | Đường dẫn | Thay đổi |
|---|---|---|
| `AdminSidebar` | `components/AdminSidebar.tsx` | Thêm menu "Mã giảm giá" (`/admin/discounts`, Icon: `Tag`). |
| `AdminDataProvider` | `lib/admin-data-provider.ts` | Khai báo và implement 5 methods: `getDiscountCodes`, `getDiscountCode`, `createDiscountCode`, `updateDiscountCode`, `patchDiscountCode`. |
| `checkout-client` | `lib/checkout-client.ts` | Bổ sung dictionary thông báo tiếng Việt cho tất cả error codes của coupon, fetch public promotions helper. |

---

## 3. API Map (Bản đồ API & Hợp đồng giao tiếp)

### A. Admin BFF Routes

| Endpoint | Method | Fastify Target | Mục đích |
|---|---|---|---|
| `/api/admin/discount-codes` | `GET` | `/admin/discount-codes?page=&limit=&visibility=&active=` | Lấy danh sách mã có phân trang và lọc |
| `/api/admin/discount-codes/:id` | `GET` | `/admin/discount-codes/:id` | Lấy chi tiết mã và thống kê usage |
| `/api/admin/discount-codes` | `POST` | `/admin/discount-codes` | Tạo mã giảm giá mới (`DiscountCodeInput`) |
| `/api/admin/discount-codes/:id` | `PUT` | `/admin/discount-codes/:id` | Cập nhật toàn bộ rules (`{ revision, rules }`) |
| `/api/admin/discount-codes/:id` | `PATCH` | `/admin/discount-codes/:id` | Bật/tắt hoặc đổi visibility (`{ revision, isActive?, visibility? }`) |

### B. Customer BFF Routes

| Endpoint | Method | Fastify Target | Mục đích |
|---|---|---|---|
| `/api/checkout/quote` | `POST` | `/checkout/quote` | Tính báo giá giỏ hàng kèm `discountCode`, trả về HMAC `quoteToken`, `subtotalVnd`, `discountVnd`, `totalVnd`, `appliedCode` |
| `/api/checkout` | `POST` | `/checkout` | Khởi tạo đơn hàng và link VietQR payOS với `quoteToken` và `discountCode` |
| `/api/promotions` | `GET` | `/public/promotions` | Lấy danh sách mã PUBLIC đang trong thời gian hiệu lực và còn quota |

---

## 4. UX State Map (Bản đồ máy trạng thái UX)

### A. Customer Checkout Coupon Machine

```mermaid
stateDiagram-v2
    [*] --> Idle: Chưa nhập mã
    Idle --> Typing: Người dùng gõ mã (auto-uppercase, trim)
    Typing --> Quoting: Bấm "Áp dụng" / Enter
    Quoting --> Applied: Quote 200 OK & appliedCode != null
    Quoting --> Error: Quote lỗi hoặc coupon bị từ chối
    Applied --> Removing: Bấm "Gỡ mã"
    Removing --> Quoting: Gửi quote không kèm discountCode
    Quoting --> Idle: Quote 200 OK không mã
    Applied --> Stale: Hết hạn quoteToken (30s) / Đổi số lượng
    Stale --> Quoting: Tự động re-quote với cùng coupon
    Applied --> Submitting: Bấm "Thanh toán VietQR"
    Submitting --> PaymentCreated: Server tạo PayOS Order thành công
    Submitting --> StaleError: Server báo QUOTE_CHANGED hoặc DISCOUNT_LIMIT_REACHED
    StaleError --> Quoting: Cập nhật lại giá từ server
    PaymentCreated --> Locked: Chuyển hướng sang /checkout/[token] (Khóa đổi coupon)
```

### B. Error Handling & Microcopy Matrix

| Error Code | Trạng thái HTTP | Thông điệp tiếng Việt | Hành vi UI |
|---|---|---|---|
| `DISCOUNT_INVALID` | 422 | Mã giảm giá không hợp lệ hoặc không tồn tại. | Xóa trạng thái áp dụng, focus lại input. |
| `DISCOUNT_UNAVAILABLE` | 422 | Mã giảm giá hiện chưa có hiệu lực hoặc đã hết hạn sử dụng. | Báo lỗi dưới ô nhập. |
| `DISCOUNT_NOT_APPLICABLE` | 422 | Mã giảm giá không áp dụng cho sản phẩm này. | Báo lỗi điều kiện phạm vi áp dụng. |
| `DISCOUNT_MIN_ORDER` | 422 | Đơn hàng chưa đạt giá trị tối thiểu để áp dụng mã này. | Hiển thị rõ số tiền tối thiểu nếu có. |
| `DISCOUNT_LIMIT_REACHED` | 422 | Mã giảm giá đã hết lượt sử dụng hoặc vượt quá giới hạn tài khoản. | Báo lỗi hết lượt dùng. |
| `DISCOUNT_PAYMENT_MINIMUM` | 422 | Số tiền thanh toán sau giảm không đạt mức thanh toán tối thiểu qua ngân hàng. | Gợi ý không dùng mã hoặc chọn sản phẩm khác. |
| `DISCOUNT_RATE_LIMITED` | 429 | Bạn thao tác thử mã quá nhanh. Vui lòng đợi trong giây lát. | Vô hiệu hóa nút Áp dụng trong vài giây. |
| `DISCOUNTS_UNAVAILABLE` | 503 | Tính năng mã giảm giá đang tạm thời bảo trì. | Ẩn hoặc disable khối mã giảm giá. |
| `QUOTE_CHANGED` | 409 | Giá sản phẩm hoặc điều kiện áp dụng đã thay đổi. Đang cập nhật lại... | Tự động re-quote và yêu cầu xác nhận lại trước khi tạo QR. |
| `DISCOUNT_RULES_LOCKED` (Admin) | 409 | Mã đã có lượt đặt trước. Không thể sửa quy tắc tính giá, chỉ có thể bật/tắt hoặc đổi chế độ hiển thị. | Form tự động disable các trường rules, chỉ cho phép chỉnh sửa trạng thái. |
| `DISCOUNT_CONFLICT` (Admin) | 409 | Dữ liệu mã vừa được thay đổi bởi quản trị viên khác. Vui lòng tải lại. | Nút "Tải lại dữ liệu" để đồng bộ `revision`. |

---

## 5. Security & Privacy Assurance

1. **Không lộ mã PRIVATE**: API `/public/promotions` và frontend catalog/storefront tuyệt đối không render hoặc query mã PRIVATE. Khách chỉ có thể dùng mã PRIVATE khi biết chính xác mã và tự nhập vào ô checkout.
2. **Không tính giá phía Client**: Tất cả `subtotalVnd`, `discountVnd`, `totalVnd` hiển thị và gửi lên cổng thanh toán đều đến từ phản hồi có chữ ký HMAC (`quoteToken`) của server Fastify.
3. **Chống sửa đổi sau khi tạo QR**: Sau khi order/payment intent đã được tạo trên payOS, màn hình thanh toán `/checkout/[token]` chỉ đọc thông tin snapshot, không cho phép chỉnh sửa hoặc đổi mã giảm giá nhằm tránh bất đồng bộ số tiền VietQR.

# P02 Customer UI Handoff Document

**Dự án:** PhoStore — Customer Dashboard & Unified Order History  
**Agent thực hiện:** Gemini (Frontend UI/UX)  
**Phụ thuộc đã đối soát:** `docs/P02_CUSTOMER_API_CONTRACT.md` & `docs/P02_HANDOFF_TO_GEMINI.md`  
**Ngày bàn giao:** 14/11/2026

---

## 1. Kiến trúc Tầng Giao diện (Frontend Architecture)

Các thành phần giao diện khách hàng được tổ chức đồng nhất trong ứng dụng Next.js App Router (`apps/admin`) dưới tiền tố tuyến đường `/account/*`. Tầng giao diện giao tiếp với Fastify API V1 thông qua cùng BFF cùng nguồn gốc (`/api/customer/*`).

```
apps/admin/src/
├── app/
│   ├── account/
│   │   ├── layout.tsx                     # Auth guard SSR & shell wrapper
│   │   ├── page.tsx                       # Dashboard tổng quan (/account)
│   │   ├── orders/
│   │   │   ├── page.tsx                   # Lịch sử đơn hàng hợp nhất (/account/orders)
│   │   │   └── [id]/
│   │   │       └── page.tsx               # Chi tiết đơn hàng & Bàn giao (/account/orders/:id)
│   │   ├── purchases/
│   │   │   └── page.tsx                   # Danh mục sản phẩm đã mua (/account/purchases)
│   │   ├── connections/
│   │   │   └── page.tsx                   # Quản lý liên kết danh tính (/account/connections)
│   │   ├── settings/
│   │   │   └── page.tsx                   # Thông tin hồ sơ & cấu hình (/account/settings)
│   │   ├── security/
│   │   │   └── page.tsx                   # Đổi mật khẩu & Đăng xuất (/account/security)
│   │   └── telegram/
│   │       └── page.tsx                   # Route tương thích ngược liên kết Telegram
│   └── api/
│       └── customer/
│           ├── me/route.ts                # Proxy GET /customer/me
│           ├── overview/route.ts          # Proxy GET /customer/overview
│           ├── orders/
│           │   ├── route.ts               # Proxy GET /customer/orders
│           │   └── [publicCode]/
│           │       ├── route.ts           # Proxy GET /customer/orders/:id
│           │       ├── delivery/route.ts  # Proxy GET /customer/orders/:id/delivery
│           │       └── download/route.ts  # Thực thi POST tải xuống ZIP an toàn
│           └── connections/route.ts       # Proxy GET /customer/connections
├── components/
│   └── customer-auth/
│       ├── account-shell.tsx              # Khung bố cục chung & thanh điều hướng tab
│       ├── account-skeletons.tsx          # Thư viện High-Fidelity Skeletons đồng bộ layout thực tế
│       ├── customer-header.tsx            # Header thương hiệu & responsive mobile menu
│       ├── account-overview.tsx           # Component nội dung Dashboard tổng quan
│       ├── account-security.tsx           # Component bảo mật tài khoản & đổi mật khẩu
│       └── telegram-link-card.tsx         # Component thử thách liên kết Telegram 2 chiều
└── lib/
    ├── customer-dashboard-client.ts       # SDK gọi API, CSRF download, format tiền tệ/thời gian
    └── customer-dashboard-client.test.ts  # Bộ unit test độc lập cho tầng client SDK
```

---

## 2. Đối chiếu Dữ liệu Hợp đồng (Contract Mapping)

Tất cả các trường dữ liệu hiển thị trên giao diện đều ánh xạ trực tiếp từ Fastify API V1, không có dữ liệu tự suy diễn:

### 2.1. Thống kê tổng quan (`GET /api/customer/overview`)
- `orderCount`: Tổng số đơn hàng trong toàn bộ lịch sử của khách hàng.
- `paidOrderCount`: Số lượng đơn hàng đã hoàn tất thanh toán.
- `deliveredOrderCount`: Số lượng đơn hàng đã giao tài nguyên thành công.
- `pendingOrderCount`: Số lượng đơn hàng đang chờ xử lý hoặc chờ thanh toán.
- `paidAmountVnd`: Tổng số tiền đã thanh toán (đơn vị VND), định dạng qua `formatVnd(amount)` với `Intl.NumberFormat('vi-VN')`.

### 2.2. Danh sách đơn hàng (`GET /api/customer/orders`)
- Hỗ trợ tham số truy vấn: `page`, `limit`, `channel` (`WEBSITE` | `TELEGRAM_QR`), `status`, `from`, `to`.
- Thuộc tính mục đơn hàng:
  - `publicCode`: Mã đơn công khai (ví dụ `#PHO-...`), hiển thị font mono kèm nút sao chép.
  - `productTitle`: Tên sản phẩm đã mua tại thời điểm đặt hàng.
  - `quantity`: Số lượng sản phẩm.
  - `amountVnd`: Tổng thanh toán bằng VND.
  - `state`: Trạng thái hiển thị chuẩn hóa (`PENDING_PAYMENT`, `PAID`, `PROCESSING`, `DELIVERED`, `CANCELING`, `CANCELED`, `EXPIRED`, `ATTENTION`).
  - `statusLabel`: Chuỗi nhãn tiếng Việt nguyên bản từ máy chủ (ví dụ "Đã giao hàng", "Chờ thanh toán", "Đã thanh toán").
  - `salesChannel`: Kênh bán hàng (`WEBSITE` -> "Website PhoStore", `TELEGRAM_QR` -> "Telegram Bot").
  - `createdAt`: Thời điểm tạo đơn (ISO string), hiển thị giờ Việt Nam qua `formatDateTime`.

### 2.3. Chi tiết đơn hàng & Bàn giao (`GET /api/customer/orders/:id` & `/delivery`)
- Bổ sung các trường chi tiết:
  - `unitPriceVnd`: Đơn giá một sản phẩm.
  - `expiresAt`: Hạn chót thanh toán (nếu đơn đang ở trạng thái `PENDING_PAYMENT`).
  - `canceledAt` & `cancellationReason`: Thời điểm và nguyên nhân hủy (nếu đơn bị hủy).
  - `usageGuide`: Hướng dẫn kích hoạt / sử dụng tài nguyên (hiển thị nguyên vẹn kèm giữ định dạng dòng `whitespace-pre-wrap`).
  - `warranty`: Chính sách bảo hành áp dụng cho sản phẩm.
  - `description`: Mô tả chi tiết sản phẩm.
- Kiểm tra tính hợp lệ tải xuống:
  - Gọi `/api/customer/orders/:publicCode/delivery`.
  - Nút "Tải xuống gói .ZIP" chỉ hiển thị và cho phép nhấn khi `access === 'AVAILABLE'`.
  - Khi `access === 'UNAVAILABLE'`, giao diện hiển thị giải thích lịch sự, phù hợp với tiến trình đơn hàng mà không phơi bày dữ liệu lỗi hệ thống.

---

## 3. Cơ chế Tải xuống Tài nguyên (.ZIP) an toàn

1. **Client Function:** `downloadCustomerOrderZip(publicCode, csrfToken?)`
2. **Endpoint:** `POST /api/customer/orders/:publicCode/download`
3. **Quy trình:**
   - Client lấy mã CSRF từ cookie `customer_auth_csrf` (hoặc thông qua phiên `fetchCustomerSession()`).
   - Gửi yêu cầu với header `x-csrf-token: <csrf>` và body rỗng (`hasNoBody` bắt buộc).
   - Server xác thực session khách hàng qua HttpOnly cookie, kiểm tra CSRF token, xác minh quyền sở hữu đơn hàng trong cơ sở dữ liệu và giải mã gói chứng thực ZIP qua Fulfillment Keyring.
   - Nhận phản hồi nhị phân với `Content-Type: application/zip` và header `Content-Disposition`.
   - Trích xuất tên tệp tin và kích hoạt tải về máy khách qua `triggerBlobDownload()`.

---

## 4. Hướng dẫn Dành cho Developer Tiếp quản

1. **Chạy kiểm thử:**
   ```bash
   pnpm --filter @sumistore/admin test
   ```
2. **Kiểm tra kiểu dữ liệu:**
   ```bash
   pnpm --filter @sumistore/admin typecheck
   ```
3. **Kiểm tra cú pháp lint:**
   ```bash
   pnpm --filter @sumistore/admin lint
   ```
4. **Build ứng dụng:**
   ```bash
   pnpm --filter @sumistore/admin build
   ```
5. **Ghi chú kiến trúc:**
   - Không tự ý thêm `mock` hoặc `demo fixtures` vào `customer-dashboard-client.ts`. Mọi thay đổi về định dạng dữ liệu phải xuất phát từ `P02_CUSTOMER_API_CONTRACT.md` do backend phụ trách.
   - Khi thêm tuyến đường con mới trong `/account/*`, hãy khai báo tab điều hướng tương ứng tại `apps/admin/src/components/customer-auth/account-shell.tsx`.

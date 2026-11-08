# P17 Admin UI Audit: Trạng Thái Đơn & Yêu Cầu Hoàn Tiền

## 1. Tổng quan & Phạm vi
- **Mục tiêu**: Xây dựng lần đầu giao diện Admin quản lý các đơn hàng đã thanh toán (`PAID`) nhưng chưa giao thành công và tiếp nhận xử lý yêu cầu hoàn tiền của khách hàng từ bot Telegram.
- **Hiện trạng trước khi làm**: P17 V1 chưa từng chạy; Admin trước đó hoàn toàn chưa có màn quản lý hoàn tiền, tab P17, nút mua lại, hay giao diện "Chờ có hàng". Backend Codex P17 V2 đã thiết lập migration `0026`/`0027`, `OrderResolutionService`, API Fastify `/admin/order-resolutions`, và BFF proxy Next.js.
- **Ranh giới tác động**: Chỉ sửa đổi và bổ sung trong `apps/admin/**` và type mapping frontend. Không chỉnh sửa bot Telegram, worker jobs, database migrations, logic Fastify core hay encryption.

---

## 2. Call Graph & Luồng Dữ Liệu Hiện Có

```mermaid
flowchart TD
    Browser["Admin Browser UI (Next.js)"]
    DataProvider["LiveAdminDataProvider (client)"]
    BFF["Next.js Route Handler (/api/admin/[...path])"]
    SessionMgr["AdminSessionManager (Cookie + CSRF Guard)"]
    ServerClient["AdminServerClient (Fastify client)"]
    FastifyAPI["Fastify API Server (/admin/order-resolutions)"]
    PostgresDB[(PostgreSQL Database)]

    Browser -->|1. Request with Cookie & CSRF| DataProvider
    DataProvider -->|2. fetch /api/admin/order-resolutions| BFF
    BFF -->|3. protectMutation / session check| SessionMgr
    BFF -->|4. getAuthenticatedServerClient| ServerClient
    ServerClient -->|5. Forward with internal token| FastifyAPI
    FastifyAPI -->|6. Query OrderResolutionService| PostgresDB
```

### Chi tiết các endpoint tích hợp
1. **Danh sách đơn cần xử lý**:
   - `GET /api/admin/order-resolutions?status=&page=&limit=&overdue=true`
   - Chỉ lọc các đơn đã thanh toán (`WHERE o.payment_state = 'PAID'`).
   - Phân trang zero-safe (`page`, `limit`), cờ `overdue=true` lọc đơn quá hạn 24h từ khi tạo đơn.
2. **Chi tiết đơn cần xử lý**:
   - `GET /api/admin/order-resolutions/:id`
   - Trả về redacted DTO: trạng thái 3 khối độc lập (`paymentState`, `purchaseState`, `fulfillmentState`), `resolutionState`, `refundRequest`, server `can*` capabilities, và `timeline`.
3. **Thao tác Chủ sở hữu (Owner Mutation)**:
   - `POST /api/admin/order-resolutions/:id/REVIEW`: Chuyển yêu cầu từ `REQUESTED` sang `REVIEW` (`{ revision }`).
   - `POST /api/admin/order-resolutions/:id/PENDING_CONFIRMATION`: Ghi nhận cặp mã tham chiếu và SHA-256 hash chứng từ chuyển khoản (`{ revision, reference, hash }`).
   - `POST /api/admin/order-resolutions/:id/REFUNDED`: Gọi kênh xác minh ngân hàng độc lập trước khi chốt `REFUNDED` (`{ revision }`).
   - `POST /api/admin/order-resolutions/:id/REJECTED`: Từ chối yêu cầu hoàn tiền (`{ revision }`).
   - `POST /api/admin/fulfillment/:id/retry-delivery`: Thử giao lại hàng khi thỏa điều kiện an toàn (`canRetryDelivery`).

---

## 3. Kiến Trúc Màn Hình & Thành Phần Xây Mới

### 3.1. Tích hợp màn Đơn hàng (`/orders`)
- **Tái sử dụng route hiện có**: Thay vì tạo trang trùng lặp, tích hợp thanh điều hướng Tab tại `/orders`:
  - **Tab 1: Tất cả đơn hàng** (`/orders?tab=orders`): Giữ nguyên bảng đơn hàng tổng quát và `OrderDetailDrawer`. Bổ sung nút liên kết nhanh sang giao diện Xử lý & Hoàn tiền khi đơn cần chú ý.
  - **Tab 2: Đơn cần xử lý & Hoàn tiền** (`/orders?tab=resolutions`): Hiển thị bảng `OrderResolutionsTable` dành riêng cho hàng đợi xử lý.
- **Bộ lọc & Điều khiển**:
  - Lọc trạng thái chuẩn theo contract: `NEEDS_REVIEW`, `RECONCILING`, `REFUND_REQUESTED`, `REFUND_REVIEW`, `REFUND_PENDING_CONFIRMATION`, `REFUNDED`, `RESOLVED_DELIVERED`.
  - Bộ lọc đơn quá hạn 24h: Checkbox "Chỉ đơn quá hạn 24h" (`overdue=true`).
  - Nút "Làm mới", tổng số lượng đơn thực tế từ backend, phân trang đầy đủ.

### 3.2. Bảng hiển thị `OrderResolutionsTable`
- **Các trường trên mỗi hàng**: Mã đơn (`publicCode`), phiên bản (`revision`), sản phẩm, số tiền đã thanh toán (nguồn server `capturedAmountVnd`), thời điểm cập nhật, badge trạng thái xử lý, và nút "Xử lý".
- **Hệ thống Badge**:
  - `NEEDS_REVIEW` → **Cần xử lý** (amber)
  - `RECONCILING` / `SUPPLIER_UNKNOWN` → **Đang đối soát** (amber - không bao giờ báo hết hàng nếu không có bằng chứng)
  - `REFUND_REQUESTED` → **Yêu cầu hoàn tiền** (rose)
  - `REFUND_REVIEW` → **Đang xác minh hoàn** (purple)
  - `REFUND_PENDING_CONFIRMATION` → **Đang chờ xác nhận** (blue)
  - `REFUNDED` → **Đã hoàn tiền** (emerald)
  - `RESOLVED_DELIVERED` → **Đã giao** (emerald)
  - Cảnh báo quá hạn: Badge **Quá hạn 24h** (rose) khi `slaOverdue = true`.

### 3.3. Drawer chi tiết `OrderResolutionDrawer`
- **Header**: Mã đơn + sao chép, phiên bản revision, badge trạng thái xử lý, thông tin sản phẩm và số lượng từ server, số tiền đã thanh toán, thời điểm cập nhật.
- **Cảnh báo SLA**: Banner cảnh báo khi quá hạn xử lý 24 giờ kể từ khi tạo đơn.
- **3 khối trạng thái độc lập**:
  1. *Thanh toán*: `PAID` cùng số tiền `capturedAmountVnd` đã xác minh qua chữ ký webhook.
  2. *Mua nguồn*: `PURCHASED`, `RECONCILING` (đang đối soát), `PURCHASE_FAILED`. Kèm dữ liệu redacted: số lần thử mua, tình trạng tồn kho kiểm tra gần nhất (nếu có).
  3. *Giao hàng*: `DELIVERED`, `DELIVERY_FAILED`, `DELIVERY_UNCERTAIN`, `DELIVERING`, `NOT_READY`.
  4. *Yêu cầu hoàn tiền*: Hiển thị trạng thái yêu cầu (`REQUESTED`, `REVIEW`, `PENDING_CONFIRMATION`, `REFUNDED`, `REJECTED`), số tiền xem xét (read-only từ server), thời điểm yêu cầu.
- **Form ghi nhận chứng từ hoàn tiền (`PENDING_CONFIRMATION`)**:
  - Số tiền hoàn hiển thị dưới dạng read-only, không cho phép can thiệp.
  - Lưu ý rõ ràng: "Ghi nhận chứng từ không đồng nghĩa với xác minh đã hoàn tiền".
  - Trường bắt buộc: Mã tham chiếu ngân hàng (1-160 ký tự) và Mã băm chứng từ SHA-256 (đúng 64 ký tự hex).
- **Lịch sử xử lý (Timeline)**: Hiển thị các sự kiện thật có dấu thời gian và người thực hiện, nhãn tiếng Việt rõ ràng.
- **Các nút hành động (Actions)**:
  - Chỉ hiển thị dựa trên cờ server `can*`:
    - `canReview`: Nút "Tiếp nhận xem xét" và "Từ chối hoàn".
    - `canRecordRefund`: Nút "Ghi nhận hoàn đang xử lý" (mở form chứng từ).
    - `canVerifyRefund`: Nút "Xác minh hoàn tiền" (mở modal xác nhận; nếu hệ thống chưa có verifier cấu hình sẵn sẽ báo lỗi chân thực `REFUND_NOT_VERIFIED` và giữ nguyên trạng thái).
    - `canRetryDelivery`: Nút "Thử giao lại".
  - Kiểm soát quyền: Chỉ tài khoản `OWNER` mới có thể bấm nút; tài khoản Viewer/Member hiển thị cảnh báo không có quyền thao tác.
  - Xử lý xung đột 409 (`REVISION_CONFLICT`): Tự động nạp lại dữ liệu chi tiết mới nhất từ server, không bao giờ cập nhật tiền mặt lạc quan (optimistic update).

---

## 4. Ghi Nhận Dependency & Khuyến Nghị Cho Codex
1. **Thông tin tên sản phẩm trên DTO danh sách**:
   - DTO `AdminOrderResolutionDto` hiện tại chứa `orderId`, `publicCode`, `amountVnd`,... nhưng chưa có `productTitle` và `quantity`.
   - Giải pháp UI hiện tại: Frontend tận dụng `productTitleMap` từ danh sách orders hoặc hiển thị `Đơn ${publicCode}`, đồng thời Drawer tự động gọi song song `GET /admin/orders/:id` để lấy tên sản phẩm và số lượng chính xác mà không bịa đặt dữ liệu.
   - *Khuyến nghị cho Codex*: Có thể bổ sung `productTitle: string | null` và `quantity: number` trực tiếp vào SQL projection của `OrderResolutionService.list` để giảm bớt một lượt gọi API phụ.
2. **Kênh xác minh hoàn tiền tự động (`TrustedRefundVerifier`)**:
   - Ở cấu hình mặc định, backend không có ngân hàng/cổng tự động xác minh hoàn tiền nên `canVerifyRefund` là false hoặc trả về `REFUND_NOT_VERIFIED`.
   - UI đã xử lý đúng chuẩn: không tự động đánh dấu `REFUNDED`, giữ an toàn ở `PENDING_CONFIRMATION`. Khi Codex tích hợp verifier thật trong tương lai, UI sẽ tự động tương thích mà không cần sửa đổi thêm.


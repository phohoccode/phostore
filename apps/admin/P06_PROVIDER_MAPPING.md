# Bảng Khớp nối Mô hình Dữ liệu P06: Admin Provider Mapping Specification

**Dự án:** SumiStore Telegram Auto Sales Bot  
**Module:** Admin Dashboard (`apps/admin/**`)  
**Tác giả:** Gemini / Antigravity (UI/UX Engineering & Data Contract Integration)  
**Phiên bản Hợp đồng:** P06 (Tương thích `@sumistore/contracts` P02–P05)  

---

## 1. Nguyên tắc Khớp nối & Chính sách Xử lý Null / Unknown

1. **Chính sách Không Tự Ý Đổi Null Thành 0 (No Zero Fallback):**
   - Giá bán `salePriceVnd: null` được hiểu là **"Chưa đặt giá"** (sản phẩm đang trong giai đoạn cấu hình, bot tạm ẩn). Tuyệt đối **không hiển thị `0 ₫`** hoặc gửi lệnh PATCH giá 0 lên máy chủ.
   - Số dư ví `supplierBalanceVnd: null` được hiểu là **"Chưa xác minh"** (chưa từng kiểm tra hoặc chưa kết nối). Tuyệt đối **không hiển thị `0 ₫`**.
   - Tồn kho `availableStock: null` hoặc `stockStatus: 'UNKNOWN'` được hiển thị là **"Không xác định"**, tuyệt đối **không hiển thị "Không giới hạn" hay "Vô hạn"**.
2. **Tách biệt Ý định Xuất bản (`isPublished`) vs Năng lực Bán Thực tế (`effectiveSellable`):**
   - `isPublished: true` chỉ là mong muốn của chủ shop. Sản phẩm chỉ được gắn nhãn **"Có thể bán"** khi `effectiveSellable: true` (đã có giá bán > 0, tồn kho còn, không có cảnh báo vi phạm tỷ suất lợi nhuận).
3. **Bảo vệ Chống Ghi đè Xung đột (Optimistic Locking with Version):**
   - Mọi thao tác cập nhật sản phẩm bắt buộc phải gửi kèm số `version` đã đọc gần nhất.
   - Khi API trả về `409 STALE_PRODUCT_VERSION`, UI hiển thị banner xung đột phiên bản, yêu cầu người dùng **Tải lại dữ liệu mới nhất để so sánh**, nghiêm cấm tự động ghi đè (auto-overwrite).
4. **Bảo toàn Dữ liệu Lần Cuối (Keep Last-Known-Good on Error):**
   - Khi tra cứu số dư ví gặp lỗi (HTTP 503 / Timeout), UI giữ nguyên giá trị số dư đã xác thực lần gần nhất kèm nhãn `STALE` hoặc `ERROR` và mã lỗi `lastErrorCode`, không reset về null hay 0.
5. **Trung thực về Lịch sử Giao dịch:**
   - Khi backend trả về `recentTransactions: []`, UI hiển thị thông báo trung thực: *"Chưa có dữ liệu lịch sử nạp/trừ từ nhà cung cấp"*. Không bịa đặt các dòng giao dịch giả.
6. **Bảo mật Dữ liệu Bàn giao (Secrets Redaction):**
   - Giao diện tuân thủ cờ `secretsRedacted: true`: Không giải mã, không lưu vào `localStorage`, không hiển thị plaintext credentials, token, IV hoặc raw ciphertext.
   - Mã tham chiếu đối tác hiển thị dạng rút gọn/băm an toàn 16 ký tự (`supplierOrderRefRedacted`).

---

## 2. Bảng Đối chiếu Chi tiết Từng Phân hệ (Field-by-Field Mapping)

### 2.1. Phân hệ Danh mục Sản phẩm & Bảng giá (`/products` — `CatalogProductDto`)

| Trường Backend (`CatalogProductDto`) | Kiểu dữ liệu | Trường UI (`AdminProduct` / Form) | Biến đổi (Transform) | Chính sách Null / Unknown |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `string (UUID)` | `id` | Giữ nguyên UUID nội bộ | Bắt buộc |
| `title` | `string` | `title` | Tên sản phẩm đã duyệt cho shop | Bắt buộc |
| `description` | `string \| null` | `description` | Cắt gọn trên table, đầy đủ trong drawer | `null` => `""` |
| `categoryId` | `string \| null` | `categoryId` | Phân loại sản phẩm | `null` => `"Chưa phân loại"` |
| `categoryName` | `string` | `categoryName` | Hiển thị tag danh mục | Mặc định `"Chưa phân loại"` |
| `salePriceVnd` | `number \| null` | `salePriceVnd` | Định dạng tiền tệ `₫` | `null` => **"Chưa đặt giá"** (không dùng `0 ₫`) |
| `supplierCostVnd` | `number \| null` | `supplierCostVnd` | **Chỉ Admin xem**, có icon khóa | `null` => **"Chưa rõ giá vốn"** |
| `availableStock` | `number \| null` | `availableStock` | Đếm số lượng sản phẩm | `null` => **"Không xác định"** (cấm "Vô hạn") |
| `stockStatus` | `CatalogStockStatus` | `stockStatus` | `IN_STOCK` / `OUT_OF_STOCK` / `UNKNOWN` | `UNKNOWN` => **"Không xác định"** |
| `status` | `CatalogProductStatus`| `status` | `ACTIVE` / `DISABLED` / `OUT_OF_STOCK` | `DISABLED` => "Tạm ẩn" |
| `isPublished` | `boolean` | `isPublished` | Ý định mở bán của shop | `false` => "Chưa bật" |
| `effectiveSellable` | `boolean` | `effectiveSellable` | Quyết định hiển thị nhãn "Có thể bán" | `false` => "Chưa đủ điều kiện" |
| `version` | `number` | `version` | Gửi kèm payload PATCH; kiểm tra xung đột 409 | Bắt buộc |
| `marginVnd` | `number \| null` | `marginVnd` | Hiệu số `salePriceVnd - supplierCostVnd` | `null` khi chưa đặt giá |
| `warnings` | `string[]` | `warnings` / `marginWarning` | Render banner cảnh báo tỷ suất thấp | Mảng rỗng nếu hợp lệ |
| `supplier.externalId` | `string` | `supplierExternalId` | Mã tham chiếu kho SumiStore | Admin nội bộ |

---

### 2.2. Phân hệ Ví Đối tác SumiStore (`/wallet` — `CatalogWalletDto`)

| Trường Backend (`CatalogWalletDto`) | Kiểu dữ liệu | Trường UI (`AdminWalletInfo`) | Biến đổi (Transform) | Chính sách Null / Unknown |
| :--- | :--- | :--- | :--- | :--- |
| `supplierBalanceVnd` | `number \| null` | `supplierBalanceVnd` | Định dạng `₫` phân cách hàng nghìn | `null` => **"Chưa xác minh"** (không dùng `0 ₫`) |
| `supplierBalanceCheckedAt` | `string (ISO) \| null` | `supplierBalanceCheckedAt` | Giờ ICT (`Asia/Ho_Chi_Minh`) | `null` => "Chưa kiểm tra" |
| `lowBalanceThresholdVnd` | `number` | `lowBalanceThresholdVnd` | Ngưỡng báo động nạp ví | Mặc định hệ thống |
| `isLowBalance` | `boolean \| null` | `isLowBalance` | Kích hoạt badge "Sắp hết tiền" | `null` => Giữ trạng thái an toàn |
| `freshness` | `'FRESH' \| 'STALE' \| 'UNKNOWN'` | `balanceFreshness` | Badge màu xanh lá / vàng / xám | Giữ last-known-good khi lỗi |
| `lastErrorCode` | `string \| null` | `errorNote` | Banner giải thích lỗi kết nối mạng | `null` khi kết nối bình thường |
| `recentTransactions` | `[]` | `recentTransactions` | Hiển thị danh sách hoặc empty state | `[]` => **"Chưa có lịch sử giao dịch"** |

---

### 2.3. Phân hệ Thanh toán payOS VietQR (`/payments` — `AdminPaymentDetail`)

| Trường Backend (`PaymentView` / `AdminPaymentListItem`) | Kiểu dữ liệu | Trường UI (`AdminPayment`) | Biến đổi (Transform) | Chính sách Null / Unknown |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `string (UUID)` | `id` | Internal payment intent UUID | Bắt buộc |
| `publicCode` | `string` | `orderCode` / `publicCode` | Mã đơn công khai (vd: `SMS-261102-...`) | Bắt buộc |
| `token` | `string` | `token` | Opaque callback identity | Bắt buộc |
| `title` | `string` | `productTitle` | Tên gói dịch vụ thanh toán | Bắt buộc |
| `amountVnd` | `number` | `amountVnd` | Số tiền VND thực thu qua cổng VietQR | Safe positive integer |
| `status` | `PaymentStatus` | `status` | Map sang `PaymentState` | 8 trạng thái chuẩn |
| `mode` | `'TEST'` | `isTestMode: true` | Luôn hiển thị nhãn thử nghiệm Sandbox | Không có tiền thật |
| `policy` | `'PLATFORM_COMPLIANCE_BLOCKED'` | `complianceStatus` | Badge cảnh báo vi phạm chính sách Stars | Không tô xanh thương mại |
| `expiresAt` | `string (ISO)` | `expiresAt` | Giờ hết hạn mã QR VietQR (15 phút) | ICT Time |
| `purchaseBlocked` | `true` | Khóa nút chuyển sang P05 | Không tự động mua nếu chưa thanh toán | Bất biến an toàn |

---

### 2.4. Phân hệ Vận hành Mua & Giao hàng (`/fulfillment` — `FulfillmentView` / `FulfillmentDetail`)

| Trường Backend (`FulfillmentView`) | Kiểu dữ liệu | Trường UI (`FulfillmentUiRow`) | Biến đổi (Transform) | Chính sách Null / Unknown |
| :--- | :--- | :--- | :--- | :--- |
| `orderId` | `string (UUID)` | `orderId` | Internal order UUID | Bắt buộc |
| `publicCode` | `string` | `publicCode` | Mã đơn công khai | Bắt buộc |
| `productTitle` | `string` | `productTitle` | Tên sản phẩm | Bắt buộc |
| `purchaseStatus` | `FulfillmentStatus` | `purchaseState` & `deliveryState` | Tách riêng tiến trình Mua và Giao | Không gộp nhãn "Thành công" |
| `safeReasonCode` | `string \| null` | `safeReasonCode` | Mã lý do sự cố đối soát | `null` khi đơn bình thường |
| `supplierOrderRefRedacted`| `string (16-char) \| null` | `supplierRef` | Tiền tố băm an toàn của đơn nhà cung cấp | `null` nếu chưa mua xong |
| `purchaseAttemptCount` | `number` | `attempts` | Số lần worker thử xử lý | Tối thiểu 1 |
| `needsAttention` | `boolean` | `needsAttention` | Cờ lọc vào tab "Cần đối soát" | Kích hoạt banner hướng dẫn |
| `mode` | `'TEST'` | `mode: 'TEST'` | Khẳng định chế độ kiểm thử | Bắt buộc |
| `secretsRedacted` | `true` | `isEncryptedPayloadPresent` | Không render credentials lên UI | Bảo mật tuyệt đối |

---

## 3. Quản lý Xung đột Phiên bản & Lỗi Hệ thống (Error Handling Matrix)

| Mã Lỗi HTTP / Code | Tình huống Nghiệp vụ | Hành vi Phản hồi của Giao diện (UI UX) |
| :--- | :--- | :--- |
| **`401 admin_auth_required`** | Phiên đăng nhập hết hạn hoặc chưa xác thực | Xóa session, điều hướng ngay lập tức về `/login?redirect=...` mà không render dữ liệu nhạy cảm. |
| **`409 STALE_PRODUCT_VERSION`** | Sản phẩm đã bị sửa ở tab/phiên khác | Mở banner xung đột màu đỏ trong drawer, cung cấp nút *"Tải lại dữ liệu mới nhất để so sánh"*, không tự động ghi đè. |
| **`409 SYNC_ALREADY_RUNNING`** | Đang có tiến trình đồng bộ khác chạy ngầm | Hiển thị toast thông báo: *"Đang có tiến trình đồng bộ khác đang chạy. Vui lòng chờ hoàn tất."* |
| **`503 BACKEND_UNAVAILABLE`** | Máy chủ API backend (`:3001`) chưa bật | Hiển thị `ErrorState` lịch sự: *"Không thể kết nối tới máy chủ backend (:3001). Vui lòng kiểm tra dịch vụ."* kèm nút Thử lại. |
| **`RECONCILING`** | SumiStore POST timeout (15s) | **Cấm nút Thử lại (No Retry POST)** để chống trừ tiền kép; hướng dẫn quản trị viên tra cứu thủ công trên cổng đối tác. |
| **`DELIVERY_FAILED`** | Khách chặn bot Telegram (403) | Cho phép nút *"Gửi lại tin nhắn Telegram"* sau khi khách mở lại bot (`/start`), tuyệt đối **KHÔNG mua lại tài khoản mới**. |

---

*Bản đặc tả khớp nối dữ liệu này được bảo lưu tại `apps/admin/P06_PROVIDER_MAPPING.md` để làm căn cứ nghiệm thu kỹ thuật và đối chiếu tích hợp giữa Gemini và Codex.*


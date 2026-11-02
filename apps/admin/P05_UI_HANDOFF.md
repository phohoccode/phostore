# Bàn giao Kỹ thuật Giao diện P05: Admin Purchase, Delivery & Reconciliation UI (UI-Only Handoff)

**Dự án:** SumiStore Telegram Auto Sales Bot  
**Người thực thi:** Gemini / Antigravity (UI/UX Engineering & Senior Product Designer)  
**Phạm vi ghi file:** `apps/admin/**` duy nhất (Tuyệt đối không can thiệp backend, database, bot logic, webhook server, packages hoặc root config)  
**Giai đoạn:** P05 — Giao diện Quản trị Vận hành Mua hàng, Giao hàng Telegram & Xử lý Ngoại lệ (Purchase & Delivery Operations Console)  
**Kết quả QA & Kiểm thử Tĩnh:**  
- TypeScript Typecheck: **PASS (exit code 0)** (`tsc --noEmit`)  
- ESLint: **PASS (exit code 0, 0 errors, 0 warnings)** (`next lint`)  
- Next.js Production Build: **PASS (exit code 0, 12/12 static pages)** (`next build`)  

---

## 1. Tóm tắt Định hướng & Các Nguyên tắc Bất biến Nghiệp vụ (Core Invariants)

Giao diện P05 được thiết kế nhằm trả lời 5 câu hỏi vận hành sống còn của chủ cửa hàng:
1. **Đơn nào đã thanh toán nhưng chưa mua hàng nhà cung cấp?**
2. **Tiến trình mua hàng SumiStore đang được xử lý, đã hoàn thành hay gặp timeout mơ hồ?**
3. **Mã thẻ/tài khoản số sau khi mua đã được giao an toàn, chính xác đến Telegram của khách chưa?**
4. **Trường hợp nào cần can thiệp đối soát thủ công (Reconciling), và hành động nào là an toàn (không gây trừ tiền kép)?**
5. **Năng lực nào đang ở chế độ kiểm thử (Test-only/Sandbox), và tính năng nào bị chặn thương mại (`PLATFORM_COMPLIANCE_BLOCKED`)?**

### Các Nguyên tắc An toàn Cốt lõi được thể hiện trực quan trên UI:
1. **Tách biệt Tuyệt đối 2 Trạng thái Mua (`purchaseState`) & Giao (`deliveryState`):**
   - Không bao giờ gộp chung thành một nhãn "Thành công" chung chung gây hiểu lầm. Mua thành công nhưng giao thất bại (do khách chặn bot) là sự cố giao hàng; mua đang xử lý hoặc timeout thì tuyệt đối chưa được giao.
2. **Quy tắc Vàng về Chống Trừ Tiền Kép (Anti-Double-Debit Invariant):**
   - Khi gọi API mua hàng nhà cung cấp SumiStore gặp timeout (HTTP 504 / Gateway Timeout / Socket Hangup), giao diện đưa đơn về trạng thái **`RECONCILING` (Đang đối soát)**.
   - UI **nghiêm cấm nút thử lại mù quáng (blind replay)** lệnh POST sang nhà cung cấp để tránh nguy cơ trừ tiền 2 lần trên ví số dư SumiStore.
3. **Quy tắc Thử lại Giao hàng An toàn (Safe Delivery Retry):**
   - Khi bot gửi tin nhắn giao hàng Telegram thất bại (hoặc timeout chưa rõ nhận được chưa), key/tài khoản đã được mua thành công và mã hóa an toàn trong cơ sở dữ liệu.
   - Hệ thống cho phép thử lại việc **Gửi tin nhắn Telegram**, tuyệt đối **KHÔNG bao giờ mua lại sản phẩm mới**.
4. **An toàn Thông tin & Bảo mật Dữ liệu (Security & Privacy):**
   - Toàn bộ thông tin tài khoản/key số được mã hóa khi lưu trữ (`Encrypted at rest`).
   - Trên Dashboard Quản trị, UI hiển thị nhãn an toàn `[Đã mã hóa an toàn • Chỉ hiển thị cho khách trên Bot]` kèm trạng thái phân phối; **tuyệt đối không hiển thị plaintext mật khẩu, email hoặc token nhạy cảm**.
5. **Cảnh báo Tuân thủ & Chế độ Thử nghiệm Trung thực:**
   - Bảo lưu và duy trì cảnh báo `PLATFORM_COMPLIANCE_BLOCKED` từ P04 (Telegram quy định nội dung số phải dùng Stars, việc dùng QR payOS VND bị giới hạn sandbox nội bộ).
   - Hiển thị công khai trạng thái `PURCHASE_LIVE_DISABLED`, `WORKER_TEST_ONLY`, `SUPPLIER_IDEMPOTENCY_UNVERIFIED` trên bảng điều khiển.

---

## 2. Chi tiết Triển khai Giao diện P05 trong `apps/admin/**`

### 2.1. Màn hình Vận hành Đơn Mua & Giao hàng (`/fulfillment` — `apps/admin/src/app/fulfillment/page.tsx`)
1. **Header & Chỉ báo Vận hành:**
   - Tiêu đề: *"Vận hành Mua & Giao hàng"*, mô tả quy trình thực hiện đơn tự động từ thanh toán, mua kho SumiStore đến gửi key qua Telegram Bot.
   - Banner cảnh báo `PURCHASE_LIVE_DISABLED`: Nêu rõ API mua nhà cung cấp đang chạy mock kiểm thử nội bộ để bảo toàn ví tiền.
2. **4 Thẻ Chỉ số Vận hành (Fulfillment KPI Summary):**
   - **Chờ mua hàng (Queued)**: Số lượng đơn đã xác thực thanh toán tiền vào, đang xếp hàng chờ Worker xử lý.
   - **Đang xử lý (In-Flight)**: Số lượng đơn đang kết nối mua hàng hoặc đang gửi key sang Telegram.
   - **Đã giao thành công (Delivered)**: Tổng đơn đã hoàn tất cả 2 công đoạn (mua thành công + khách đã nhận key).
   - **Cần xử lý / Đối soát (Incidents)**: Đếm tổng các đơn gặp sự cố mua hàng (`PURCHASE_FAILED`, `RECONCILING`) hoặc lỗi giao tin (`DELIVERY_FAILED`, `DELIVERY_UNCERTAIN`).
3. **Bộ Lọc Đa năng & Tìm kiếm Nhanh:**
   - Tìm kiếm tức thì theo: Mã đơn công khai (`SMS-261102-...`), Khách Telegram (`@nam_tech`), Tên sản phẩm, Mã tham chiếu nhà cung cấp (`SUMI-ORD-...`), Mã đối soát thanh toán.
   - Bộ lọc trạng thái trực quan:
     - *Tất cả*
     - *Chờ mua (`QUEUED`)*
     - *Đang mua (`PURCHASING`)*
     - *Đang giao (`DELIVERING`)*
     - *Đã giao (`DELIVERED`)*
     - *Cần đối soát (`RECONCILING` / Lỗi mua)*
     - *Lỗi gửi tin bot (`DELIVERY_FAILED` / `UNCERTAIN`)*
   - Lọc theo khung thời gian: *Hôm nay (ICT)*, *7 ngày qua*, *30 ngày qua*, *Tất cả thời gian*.
4. **Bảng Dữ liệu Đa Thiết bị (Desktop Table & Mobile Cards):**
   - **Desktop Table (1440px / 1024px)**:
     - Cột *Mã đơn & Nguồn gốc*: Mã công khai, mã thanh toán payOS liên kết, mốc giờ đặt hàng ICT.
     - Cột *Khách Telegram*: Tên rút gọn, Chat ID Telegram.
     - Cột *Sản phẩm & Giá vốn*: Tên sản phẩm, số lượng, giá vốn ước tính (`estimatedCostVnd`).
     - Cột *Trạng thái Mua (`purchaseState`)*: Badge có icon riêng biệt (`PurchaseStatusBadge`).
     - Cột *Trạng thái Giao (`deliveryState`)*: Badge có icon riêng biệt (`DeliveryStatusBadge`).
     - Cột *Đối tác & Tham chiếu*: Mã tham chiếu mua hàng `partnerRef` hoặc mã đơn SumiStore `providerOrderCode`.
     - Cột *Thao tác*: Nút *"Xem chi tiết"* mở slide-over.
   - **Mobile Cards (768px / 375px)**:
     - Giao diện thẻ trực quan, tách riêng 2 dòng huy hiệu Mua và Giao, hiển thị cảnh báo lỗi màu vàng/đỏ nổi bật ngay trên thẻ.
5. **Bộ Giả lập Trạng thái UI (Interactive State Simulator):**
   - Tích hợp công cụ chuyển đổi nhanh 4 chế độ hiển thị: `Dữ liệu mẫu (10 kịch bản)` | `Đang tải (Skeleton)` | `Danh sách trống (Empty)` | `Lỗi kết nối (Error)` để kiểm thử nghiệm thu trực tiếp trên trình duyệt.

---

### 2.2. Slide-Over Chi tiết Vận hành Đơn hàng (`FulfillmentDetailDrawer.tsx`)
1. **Thông tin Định danh Đầy đủ & An toàn:**
   - Mã đơn công khai, Mã liên kết thanh toán (`payosPaymentLinkId`), Mã tham chiếu nhà cung cấp (`partnerRef`), Mã đơn đối tác (`providerOrderCode`), ID giao hàng Telegram (`telegramMessageId`).
   - Nút sao chép mã một chạm tiện lợi.
2. **Khung Hướng dẫn Xử lý Ngoại lệ (Decision Guidance Banner):**
   - Tự động kích hoạt khi đơn gặp sự cố, phân loại theo độ ưu tiên `CRITICAL`, `WARNING` hoặc `INFO`:
     - **Timeout đối tác / Cần đối soát**: Khuyến cáo kiểm tra lịch sử nhà cung cấp trước; KHÔNG nhấn gửi lại lệnh mua.
     - **Lỗi giao hàng (Khách chặn Bot)**: Khuyên nhắc nhở khách mở chặn bot (`/start`) rồi mới bấm gửi lại tin nhắn.
     - **Timeout giao hàng (Không chắc chắn)**: Khuyên kiểm tra nhóm hỗ trợ trước khi gửi lại để tránh spam khách.
     - **Chặn mua do chính sách**: Nêu rõ tài khoản đang trong diện kiểm tra tuân thủ.
3. **Cơ chế Bảo mật Dữ liệu Bàn giao (Encrypted Delivery Box):**
   - Hiển thị loại sản phẩm: `Tài khoản / Khóa bản quyền kỹ thuật số`.
   - Trạng thái nội dung: `[Nội dung đã được mã hóa AES-256 an toàn trong cơ sở dữ liệu]`.
   - Ghi chú: Giao diện quản trị không giải mã ra màn hình nhằm bảo vệ thông tin mật của khách hàng và tuân thủ nguyên tắc an toàn P00.
4. **Tiến trình Phân nhánh 5 Bước (Branching 5-Step Timeline):**
   - Bước 1: *Xác nhận thanh toán* (Hoàn tất từ P04).
   - Bước 2: *Xếp hàng xử lý Worker* (Kiểm tra số dư ví & khóa chống trùng).
   - Bước 3: *Mua hàng nhà cung cấp SumiStore* (Hiển thị thời gian phản hồi, mã lỗi hoặc mã đơn đối tác).
   - Bước 4: *Mã hóa dữ liệu bàn giao* (Lưu trữ an toàn vào DB).
   - Bước 5: *Gửi tin nhắn bàn giao qua Telegram Bot* (Ghi nhận mã tin nhắn `telegramMessageId` hoặc mã lỗi `403 Forbidden`).
5. **Hành động Quản trị Trung thực (Honest Operational CTAs):**
   - Nút *"Mô phỏng: Thử gửi lại tin nhắn Telegram"*: Chỉ sáng khi đơn ở trạng thái `DELIVERY_FAILED` hoặc `DELIVERY_UNCERTAIN` (key đã mua thành công).
   - Nút *"Mô phỏng: Đánh dấu đã giải quyết đối soát"*: Sáng khi đơn ở trạng thái `RECONCILING`.
   - Nút *"Mua lại từ đầu"*: Bị vô hiệu hóa vĩnh viễn (disabled) kèm chú thích bảo vệ ví tiền: *"Không hỗ trợ mua lại tự động để tránh rủi ro trừ tiền kép"*.

---

### 2.3. Tích hợp Xuyên suốt Toàn bộ Dashboard Admin

1. **Trang Đơn hàng (`/orders` — `OrdersTable.tsx` & `OrderDetailDrawer.tsx`):**
   - Bảng đơn hàng hiển thị đường dẫn *"Vận hành P05"* trực tiếp dưới mã đơn.
   - Slide-over đơn hàng hiển thị 2 badge riêng biệt: *Mua hàng* (`purchaseState`) và *Giao hàng* (`deliveryState`).
   - Thêm banner cảnh báo sự cố vận hành màu đỏ/vàng kèm liên kết một chạm mở trang `/fulfillment?order=<publicCode>`.
2. **Trang Thanh toán (`/payments` — `PaymentDetailDrawer.tsx`):**
   - Bổ sung khối *"Tiến trình Vận hành P05"* dành cho các đơn đã thanh toán thành công (`PAID`).
   - Hiển thị trạng thái mua kho và giao bot tương ứng, kèm liên kết chuyển nhanh sang màn hình vận hành.
3. **Trang Tổng quan Dashboard (`/` & `/dashboard` — `apps/admin/src/app/page.tsx`):**
   - Bổ sung khối widget *"Vận hành Mua hàng & Giao hàng (P05 Operations)"*:
     - Thẻ 1: *Trạng thái Worker & Mua hàng*: Hiển thị chế độ `Worker Test-Only` và cờ `PURCHASE_LIVE_DISABLED`.
     - Thẻ 2: *Tiến độ giao hàng Telegram*: Tỷ lệ giao thành công / Đang xử lý.
     - Thẻ 3: *Sự cố cần đối soát*: Hiển thị số lượng sự cố đang chờ admin xử lý (kèm link mở ngay `/fulfillment?filter=RECONCILING`).
4. **Trang Ví Đối tác (`/wallet` — `apps/admin/src/app/wallet/page.tsx`):**
   - Bổ sung cảnh báo theo ngữ cảnh P05: Khi số dư ví đối tác thấp trong khi có đơn đang xếp hàng chờ mua (`QUEUED`), hiển thị hộp cảnh báo nhắc nhở nạp tiền nguồn để tránh lỗi đơn hàng thất bại do thiếu số dư.
5. **Trang Cài đặt (`/settings` — `apps/admin/src/app/settings/page.tsx`):**
   - Bổ sung khối *"Cấu hình An toàn Vận hành P05 (Read-Only)"*:
     - `PURCHASE_LIVE_DISABLED`: Đang kích hoạt (Chặn mua thật để bảo vệ số dư).
     - `WORKER_TEST_ONLY`: Bật (Worker chạy giả lập an toàn).
     - `SUPPLIER_IDEMPOTENCY`: Chưa được xác minh (Không retry POST).
     - `ENCRYPTED_DELIVERY`: Đang bật (Mã hóa key bàn giao).
     - `PLATFORM_COMPLIANCE_BLOCKED`: Cảnh báo quy định Telegram Stars.
6. **Thanh Menu Điều hướng (`AdminSidebar.tsx` & `AdminShell.tsx`):**
   - Thêm mục menu *"Vận hành đơn"* (`/fulfillment`) với icon xe hàng `Truck`.
   - Hiển thị badge số lượng đơn cần can thiệp gấp (`3` đơn) màu cam để quản trị viên chú ý ngay lập tức.

---

## 3. Khớp nối 8 Kịch bản Nghiệp vụ P05 Đã Được Kiểm Thử (8 Core Scenarios)

Hệ thống mock fixtures trong `apps/admin/src/lib/mock-dashboard.ts` triển khai đầy đủ 8 kịch bản nghiệp vụ:

| Kịch bản | Mã đơn | Purchase State | Delivery State | Hành vi UI & Khuyến cáo Đối soát |
| :--- | :--- | :--- | :--- | :--- |
| **1. Chờ mua hàng** | `SMS-261102-0010` | `QUEUED` | `PENDING` | Đã nhận tiền, đang xếp hàng chờ Worker nhặt đơn. Chưa gọi nhà cung cấp. |
| **2. Đang mua kho** | `SMS-261102-0011` | `PURCHASING` | `PENDING` | Worker đang gửi request POST sang SumiStore. Khóa idempotency đang giữ. |
| **3. Mua xong, sẵn sàng giao** | `SMS-261102-0012` | `CONFIRMED` | `DELIVERING` | Đã nhận key, đã mã hóa an toàn vào DB. Bot đang gửi tin nhắn sang Telegram. |
| **4. Giao thành công trọn vẹn** | `SMS-261102-0001` | `CONFIRMED` | `DELIVERED` | Hoàn tất 100%. Khách đã nhận key qua Telegram (`telegramMessageId` ghi nhận). |
| **5. Mua thất bại (Hết hàng/Ví thiếu)**| `SMS-261102-0007` | `FAILED` | `NOT_STARTED` | SumiStore trả lỗi hết hàng hoặc số dư không đủ. Cần nạp tiền ví hoặc hoàn tiền khách. |
| **6. Timeout nhà cung cấp (Mơ hồ)** | `SMS-261102-0005` | `RECONCILING` | `NOT_STARTED` | Gateway timeout 15s. **NGHIÊM CẤM RETRY POST**. Admin kiểm tra ví/lịch sử trước. |
| **7. Giao hàng Timeout (Mơ hồ)** | `SMS-261102-0013` | `CONFIRMED` | `DELIVERY_UNCERTAIN` | Key đã mua xong. Telegram API timeout. Cho phép kiểm tra rồi bấm gửi lại tin. |
| **8. Chặn do chính sách tuân thủ** | `SMS-261102-0009` | `BLOCKED` | `NOT_STARTED` | Bị chặn bởi quy định kiểm soát rủi ro nền tảng. Không mua hàng. |
| **Bonus: Khách chặn Bot Telegram** | `SMS-261102-0003` | `CONFIRMED` | `DELIVERY_FAILED` | Key đã mua xong trong DB. Telegram trả về 403 Forbidden (Bot blocked by user). Cho phép bấm gửi lại sau khi khách mở lại bot. |

---

## 4. Khớp nối Hợp đồng Kỹ thuật với Codex (`docs/P05_ADMIN_FULFILLMENT_CONTRACT.md`)

Giao diện Quản trị Gemini đã đối chiếu và khớp nối hoàn toàn với hợp đồng kỹ thuật do Codex công bố tại `docs/P05_ADMIN_FULFILLMENT_CONTRACT.md`:

| Trường / Hợp đồng Codex (`docs/P05_ADMIN_FULFILLMENT_CONTRACT.md`) | ViewModel UI Gemini (`apps/admin/src/types/dashboard-view.ts`) | Quy tắc & Xử lý Giao diện |
| :--- | :--- | :--- |
| `GET /admin/fulfillment` | `AdminFulfillmentDataProvider.list()` | Phân trang client-side, lọc trạng thái, tìm kiếm tức thì |
| `GET /admin/fulfillment/:id` | `AdminFulfillmentDataProvider.getDetail(id)` | Slide-over chi tiết, timeline tối đa 100 sự kiện |
| `GET /admin/fulfillment/reconciliation` | Tab *"Cần đối soát"* (`filter=RECONCILING`) | Hộp thư sự cố: `RECONCILING`, `PURCHASE_FAILED`, `DELIVERY_FAILED`, `DELIVERY_UNCERTAIN` |
| `GET /admin/fulfillment/health` | `FulfillmentOperationalHealth` | Thẻ theo dõi Worker Mode (`DISABLED`/`TEST`), `livePurchaseEnabled: false` |
| `GET /admin/fulfillment/metrics` | `FulfillmentSummary` | 4 thẻ KPI: `purchaseQueued`, `inFlight`, `deliveredCount`, `reviewCount` |
| `FulfillmentStatus: NOT_STARTED` | `purchaseState: 'QUEUED'`, `deliveryState: 'NOT_STARTED'` | Đơn mới thanh toán xong |
| `FulfillmentStatus: QUEUED` | `purchaseState: 'QUEUED'`, `deliveryState: 'PENDING'` | Đang xếp hàng chờ worker |
| `FulfillmentStatus: PURCHASING` | `purchaseState: 'PURCHASING'`, `deliveryState: 'PENDING'` | Đang gọi POST sang SumiStore |
| `FulfillmentStatus: RECONCILING` | `purchaseState: 'RECONCILING'`, `deliveryState: 'NOT_STARTED'` | Gateway timeout 15s / 5xx. **Nghiêm cấm retry POST** |
| `FulfillmentStatus: PURCHASE_FAILED` | `purchaseState: 'FAILED'`, `deliveryState: 'NOT_STARTED'` | Kho hết hàng hoặc số dư không đủ |
| `FulfillmentStatus: READY_TO_DELIVER` | `purchaseState: 'CONFIRMED'`, `deliveryState: 'DELIVERING'` | Đã mua xong, key đã mã hóa, chuẩn bị gửi bot |
| `FulfillmentStatus: DELIVERING` | `purchaseState: 'CONFIRMED'`, `deliveryState: 'DELIVERING'` | Bot đang gửi tin nhắn Telegram |
| `FulfillmentStatus: DELIVERED` | `purchaseState: 'CONFIRMED'`, `deliveryState: 'DELIVERED'` | Giao thành công 100% |
| `FulfillmentStatus: DELIVERY_FAILED` | `purchaseState: 'CONFIRMED'`, `deliveryState: 'DELIVERY_FAILED'` | Khách chặn bot; cho phép gửi lại tin khi khách unblock |
| `FulfillmentStatus: DELIVERY_UNCERTAIN`| `purchaseState: 'CONFIRMED'`, `deliveryState: 'DELIVERY_UNCERTAIN'` | Telegram timeout; cần kiểm tra hỗ trợ trước khi gửi |
| `secretsRedacted: true` | `isEncryptedPayloadPresent: true` | **Bảo mật tuyệt đối**: Không render plaintext mật khẩu, token hay IV |
| `supplierOrderRefRedacted` | `supplierOrderRefRedacted: string` | Mã băm 16 ký tự an toàn thay cho mã gốc nhà cung cấp |
| `policy: PLATFORM_COMPLIANCE_BLOCKED` | `complianceStatus: 'PLATFORM_COMPLIANCE_BLOCKED'` | Luôn hiển thị nhãn cảnh báo tuân thủ quy định Telegram Stars |
| `livePurchaseEnabled: false` | `livePurchaseDisabled: true` | Luôn hiển thị nhãn cảnh báo Sandbox / Test-only |
| *Không có mutation POST/PATCH* | Nút bấm hành động có gắn nhãn mô phỏng | Không tạo request giả, thông báo trung thực các hạn chế backend |

---

## 5. Kết quả Kiểm thử Kỹ thuật (QA Verification Commands)

```bash
# 1. Kiểm tra Typecheck TypeScript
pnpm --filter @sumistore/admin typecheck
# Output: tsc --noEmit -> Exit code 0 (PASS, hoàn toàn không có lỗi type)

# 2. Kiểm tra ESLint
pnpm --filter @sumistore/admin lint
# Output: No ESLint warnings or errors -> Exit code 0 (PASS)

# 3. Đóng gói Bản phát hành Next.js Production Build
pnpm --filter @sumistore/admin build
# Output:
# Route (app)                              Size     First Load JS
# ┌ ○ /                                    18.2 kB         135 kB
# ├ ○ /_not-found                          871 B           104 kB
# ├ ○ /customers                           1.79 kB         118 kB
# ├ ○ /dashboard                           18.2 kB         135 kB
# ├ ○ /fulfillment                         18.5 kB         135 kB (MỚI - P05)
# ├ ○ /orders                              16.3 kB         133 kB
# ├ ○ /payments                            18.5 kB         135 kB
# ├ ○ /products                            14.1 kB         131 kB
# ├ ○ /settings                            3.89 kB         120 kB
# └ ○ /wallet                              11.5 kB         128 kB
# Total: 12/12 static pages generated successfully -> Exit code 0 (PASS)
```

---

## 6. Danh mục File Sở hữu Thuộc `apps/admin/**`

Toàn bộ các file tạo mới và cập nhật trong giai đoạn P05:
1. `apps/admin/src/types/dashboard-view.ts`: Bổ sung kiểu `PurchaseUiState`, `DeliveryUiState`, `FulfillmentDecisionGuidance`, `FulfillmentTimelineStep`, `FulfillmentUiRow`, `FulfillmentSummary`, `FulfillmentOperationalHealth`.
2. `apps/admin/src/lib/formatters.ts`: Bổ sung từ điển metadata màu sắc, icon, nhãn tiếng Việt cho tiến trình mua và giao hàng.
3. `apps/admin/src/lib/mock-dashboard.ts`: Bổ sung 10 bộ dữ liệu mock bao quát 8 kịch bản nghiệp vụ, provider và service mock.
4. `apps/admin/src/components/StatusBadge.tsx`: Tạo mới `PurchaseStatusBadge` và `DeliveryStatusBadge`.
5. `apps/admin/src/components/FulfillmentDetailDrawer.tsx`: Slide-over chi tiết vận hành, timeline 5 bước phân nhánh, hướng dẫn đối soát, hộp bảo mật mã hóa.
6. `apps/admin/src/app/fulfillment/page.tsx`: Màn hình Vận hành Mua & Giao hàng hoàn chỉnh (KPIs, bảng desktop, card mobile, bộ lọc, state simulator).
7. `apps/admin/src/components/AdminSidebar.tsx`: Thêm mục menu "Vận hành đơn" (`/fulfillment`) kèm badge sự cố.
8. `apps/admin/src/components/AdminShell.tsx`: Kết nối số đếm sự cố vận hành vào thanh điều hướng.
9. `apps/admin/src/components/OrderDetailDrawer.tsx`: Bổ sung 2 badge Mua/Giao, banner cảnh báo lỗi giao hàng và deep-link sang `/fulfillment`.
10. `apps/admin/src/components/OrdersTable.tsx`: Thêm link "Vận hành P05" dưới mã đơn hàng.
11. `apps/admin/src/components/PaymentDetailDrawer.tsx`: Bổ sung card tiến trình vận hành cho các đơn đã thanh toán.
12. `apps/admin/src/app/page.tsx`: Thêm widget giám sát Worker & Vận hành Mua/Giao trên Dashboard Tổng quan.
13. `apps/admin/src/app/wallet/page.tsx`: Thêm cảnh báo nguy cơ thiếu số dư khi có đơn đang chờ mua (`QUEUED`).
14. `apps/admin/src/app/settings/page.tsx`: Thêm nhóm cấu hình an toàn vận hành P05 (Read-only).
15. `apps/admin/P05_UI_HANDOFF.md`: Tài liệu bàn giao kỹ thuật này.
16. `apps/admin/P05_UI_QA_REPORT.md`: Báo cáo kiểm thử chất lượng giao diện chi tiết.

*Giai đoạn P05 UI đã hoàn tất trọn vẹn, sẵn sàng kết nối API Worker và Database với Codex khi bước vào giai đoạn kiểm thử tích hợp tiếp theo.*

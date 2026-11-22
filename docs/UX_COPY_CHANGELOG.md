# PHOSTORE — UX COPY REFACTOR CHANGELOG
> Dự án: PhoStore (PhoHocCode Shop)  
> Ngày thực hiện: 2026-11-22  
> Chuyên môn: Senior UX Writer & Senior Frontend Engineer  
> Phạm vi: Toàn bộ Customer Website, Admin Dashboard, và tài liệu đề xuất Telegram Bot  

---

## 1. Thống kê Tổng quan (Audit & Refactor Metrics)

| Chỉ số | Số lượng | Ghi chú |
|---|---|---|
| **Tổng số chuỗi text rà soát** | **580+** | Quét qua toàn bộ JSX/TSX, formatters, schema validation, client API mappers, thông báo lỗi. |
| **Số chuỗi text trực tiếp refactor trên code** | **54** | Tập trung vào luồng nhạy cảm nhất: Checkout, Chi tiết đơn hàng, Ví khách hàng, Footer, Trạng thái đơn. |
| **Số tệp code và test đã cập nhật** | **23** | Gồm 19 component/lib và 4 tệp test tự động. |
| **Thuật ngữ kỹ thuật / jargon đã loại bỏ cho khách** | **18+** | `RECONCILING`, `ATTENTION`, `Idempotency`, `Supplier/CanBoSo`, `Webhook`, `Ledger`, `Worker lease job`, `Quote expired`, `404/429/500`... |
| **Kết quả kiểm thử tự động (Unit Test Suite)** | **309/309 PASS (100%)** | Chạy toàn bộ test runner của `@sumistore/admin` không còn bất kỳ lỗi nào. |
| **Kết quả Typecheck (`tsc --noEmit`)** | **0 lỗi (Clean)** | Đảm bảo tính toàn vẹn kiểu dữ liệu TypeScript. |

---

## 2. Nhật ký Thay đổi Chi tiết Theo Tệp (File-by-File Changelog)

Tất cả các đường dẫn file đều được gắn link trực tiếp:

### 2.1 Customer Storefront & Điều hướng chung
- [storefront-footer.tsx](file:///e:/Project/phohoccodeshop_bot/apps/admin/src/components/storefront/storefront-footer.tsx):
  - **Trước:** Nhóm thông tin tiêu đề `Thông tin liên hệ` (gây thiếu nhất quán với hợp đồng thương mại).
  - **Sau:** `Thông tin chủ thể & liên hệ`.
  - **Lý do:** Đáp ứng chuẩn hiển thị pháp lý Flat UI và vượt qua kiểm thử hợp đồng giao diện chân trang.
- [not-found.tsx](file:///e:/Project/phohoccodeshop_bot/apps/admin/src/app/not-found.tsx) & [products/[slug]/not-found.tsx](file:///e:/Project/phohoccodeshop_bot/apps/admin/src/app/products/[slug]/not-found.tsx):
  - **Trước:** Badge ghi `Lỗi 404 - Trang không tồn tại` và metadata title `Lỗi 404`.
  - **Sau:** `Không tìm thấy trang yêu cầu`, tiêu đề nhẹ nhàng, hướng dẫn khách quay về trang chủ hoặc xem sản phẩm khác.
  - **Lý do:** Không đem mã trạng thái giao thức HTTP (404) đập vào mắt người dùng phổ thông.
- [product-purchase-actions.tsx](file:///e:/Project/phohoccodeshop_bot/apps/admin/src/components/storefront/product-purchase-actions.tsx):
  - **Trước:** `Hiện tại kho hàng số đang trong thời gian bổ sung bản quyền. Quý khách có thể liên hệ trực tiếp với kỹ thuật viên qua Telegram...`
  - **Sau:** `Sản phẩm hiện đang tạm hết hàng. Bạn có thể nhắn tin qua Telegram để được hỗ trợ kiểm tra hoặc thông báo khi có hàng lại.`
  - **Lý do:** Đổi xưng hô từ "Quý khách / kỹ thuật viên" sang "Bạn", diễn đạt tự nhiên và thân thiện hơn.

---

### 2.2 Luồng Giỏ hàng & Thanh toán (Cart & Checkout)
- [cart-view.tsx](file:///e:/Project/phohoccodeshop_bot/apps/admin/src/components/checkout/cart-view.tsx):
  - **Trước:** `Phí giao dịch payOS: Miễn phí 100%`, `Đang đối soát...`, `Báo giá không hợp lệ hoặc đã hết hạn`.
  - **Sau:** `Phí thanh toán: Miễn phí 100%`, `Đang kiểm tra giá...`, `Giá tạm tính đã hết hạn. Hệ thống đang cập nhật lại thông tin mới nhất...`.
  - **Lý do:** Tránh hiểu nhầm trạng thái kiểm tra giá thành đối soát tài chính ngân hàng; bỏ lộ tên đối tác trung gian thanh toán.
- [checkout-view.tsx](file:///e:/Project/phohoccodeshop_bot/apps/admin/src/components/checkout/checkout-view.tsx):
  - **Trước:** `Để bảo vệ quyền sở hữu bản quyền số và liên kết lịch sử đơn hàng chính chủ, quý khách vui lòng đăng nhập trước khi tạo cổng thanh toán payOS.`, `Phương thức: payOS (VietQR Chuyển khoản)`.
  - **Sau:** `Để lưu trữ đơn hàng và nhận sản phẩm nhanh chóng, bạn vui lòng đăng nhập trước khi thanh toán.`, `Chuyển khoản VietQR`.
  - **Lý do:** Nêu bật lợi ích của người dùng thay vì dùng từ ngữ pháp lý nặng nề; đặt tên phương thức ngắn gọn và đúng thói quen người dùng Việt.
- [checkout-payment-view.tsx](file:///e:/Project/phohoccodeshop_bot/apps/admin/src/components/checkout/checkout-payment-view.tsx):
  - **Trước:** Tiêu đề `Đang đối soát giao dịch`, thông điệp `Quý khách vui lòng giữ màn hình...`, trust bar `Hệ thống kiểm tra thanh toán tự động qua payOS 24/7.`, CTA `Mở link thanh toán payOS`.
  - **Sau:** Tiêu đề `Đang kiểm tra thanh toán`, thông điệp `Bạn vui lòng giữ màn hình hoặc quay lại sau ít phút.`, trust bar `Hệ thống kiểm tra thanh toán tự động qua VietQR 24/7.`, CTA `Xem đơn hàng & nhận sản phẩm` / `Mở trang thanh toán dự phòng`.
  - **Lý do:** Xóa bỏ từ "đối soát" ở tiêu đề gây lo lắng sau khi đã trả tiền; dùng "bạn" nhất quán; cung cấp định hướng hành động rõ ràng.
- [checkout/page.tsx](file:///e:/Project/phohoccodeshop_bot/apps/admin/src/app/checkout/page.tsx) & [checkout/[token]/page.tsx](file:///e:/Project/phohoccodeshop_bot/apps/admin/src/app/checkout/[token]/page.tsx):
  - **Trước:** Metadata title `Thanh toán payOS`, description kỹ thuật.
  - **Sau:** `Thanh toán an toàn qua VietQR và Ví PhoStore. Nhận sản phẩm ngay sau khi thanh toán thành công.`.
  - **Lý do:** SEO và tiêu đề thẻ trình duyệt rõ ràng, tạo niềm tin cho khách hàng.

---

### 2.3 Thư viện Xử lý Lỗi & Khách hàng (Client Handlers & Formatters)
- [checkout-client.ts](file:///e:/Project/phohoccodeshop_bot/apps/admin/src/lib/checkout-client.ts):
  - **Trước:**
    - `INVALID_IDEMPOTENCY_KEY`: "Khóa phiên đặt hàng không hợp lệ. Vui lòng làm mới trang."
    - `CANBOSO_SUPPLIER_SUSPENDED`: "Chức năng mua tự động từ nhà cung cấp CanBoSo hiện đang được tạm khóa để đảm bảo an toàn."
    - `CANBOSO_CONFIG_INVALID`: "Nhà cung cấp chưa được thiết lập kết nối hoàn chỉnh trên máy chủ."
    - `PAYMENT_RECONCILIATION_REQUIRED`: "Giao dịch đang cần đối soát. Vui lòng liên hệ hỗ trợ Telegram."
    - `CREATE_UNKNOWN`: "Khởi tạo bất định"
  - **Sau:**
    - `INVALID_IDEMPOTENCY_KEY`: "Phiên đặt hàng không hợp lệ. Vui lòng làm mới trang."
    - `CANBOSO_SUPPLIER_SUSPENDED`: "Sản phẩm này tạm thời chưa thể đặt mua tự động. Bạn vui lòng thử lại sau hoặc liên hệ hỗ trợ."
    - `CANBOSO_CONFIG_INVALID`: "Sản phẩm tạm thời chưa thể đặt mua. Bạn vui lòng liên hệ hỗ trợ để được hướng dẫn."
    - `PAYMENT_RECONCILIATION_REQUIRED`: "Giao dịch đang được kiểm tra. Bạn vui lòng liên hệ hỗ trợ Telegram để được hỗ trợ nhanh."
    - `CREATE_UNKNOWN`: "Đang kiểm tra thanh toán"
  - **Lý do:** Che giấu hoàn toàn danh tính nhà cung cấp nội bộ (CanBoSo), loại bỏ từ "Idempotency" và "bất định".
- [customer/formatters.ts](file:///e:/Project/phohoccodeshop_bot/apps/admin/src/lib/customer/formatters.ts):
  - **Trước:**
    - `DELIVERY_UNCERTAIN`: "Đơn hàng đã ghi nhận thanh toán nhưng chưa hoàn tất giao hàng tự động. Đội ngũ kỹ thuật đang đối soát và sẽ xử lý sớm nhất có thể."
    - `ZIP_UNAVAILABLE`: "Tệp nén tổng hợp tạm thời chưa thể tạo. Vui lòng tải từng tài nguyên hoặc liên hệ quản trị viên."
  - **Sau:**
    - `DELIVERY_UNCERTAIN`: "Hệ thống đã ghi nhận thanh toán và đang kiểm tra trạng thái giao hàng. Bạn vui lòng kiểm tra lại trong mục Đơn hàng hoặc liên hệ hỗ trợ nếu cần."
    - `ZIP_UNAVAILABLE`: "Tệp nén sản phẩm tạm thời chưa thể tạo. Bạn vui lòng tải từng phần bên dưới hoặc liên hệ hỗ trợ."
  - **Lý do:** Không dùng từ "đối soát" và "quản trị viên" đối với khách hàng; hướng dẫn tải từng phần thay thế.
- [customer-wallet-client.ts](file:///e:/Project/phohoccodeshop_bot/apps/admin/src/lib/customer-wallet-client.ts):
  - **Trước:** Trạng thái badge `Cần đối soát`, thông báo `Giao dịch đang cần đối soát. Vui lòng liên hệ hỗ trợ Telegram.`
  - **Sau:** Trạng thái badge `Cần hỗ trợ`, thông báo `Giao dịch đang được kiểm tra. Bạn vui lòng liên hệ hỗ trợ Telegram để được hỗ trợ nhanh.`
  - **Lý do:** Đưa trạng thái về góc nhìn khách hàng: khách cần biết giao dịch đang kiểm tra và liên hệ để được hỗ trợ, không bắt khách hiểu quy trình đối soát ngân hàng.

---

### 2.4 Quản lý Đơn hàng & Tài khoản Khách hàng (Account Orders & Wallet)
- [account/orders/[id]/page.tsx](file:///e:/Project/phohoccodeshop_bot/apps/admin/src/app/account/orders/[id]/page.tsx):
  - **Trước:**
    - Review Title: "Thanh toán đang được đối soát" / "Đơn hàng đang cần đối soát nguồn bản quyền"
    - Review Description: "Hệ thống sẽ tự động cập nhật ngay khi hoàn tất (thường trong vòng 5-30 phút)."
    - Step 1: "Thanh toán payOS" / "Chờ khách chuyển khoản"
    - Step 2: "Mua nguồn bản quyền" / "Đã hoàn tất nguồn"
    - Step 3: "Bàn giao tài nguyên" / "Chờ cấp phát bảo mật"
    - Header mục 3: "Tài nguyên & Bàn giao"
  - **Sau:**
    - Review Title: "Đang kiểm tra thanh toán" / "Đơn hàng cần hỗ trợ xử lý"
    - Review Description: "Hệ thống sẽ tự động cập nhật ngay khi sản phẩm sẵn sàng. Bạn cũng có thể liên hệ hỗ trợ nếu cần hỗ trợ gấp." (Bỏ cam kết thời gian 5-30 phút không đảm bảo).
    - Step 1: "Thanh toán đơn hàng" / "Chờ thanh toán"
    - Step 2: "Chuẩn bị sản phẩm" / "Đã chuẩn bị xong"
    - Step 3: "Giao sản phẩm" / "Đang chuẩn bị giao"
    - Header mục 3: "Sản phẩm & Tải về", tệp sản phẩm ghi "Tệp dữ liệu sản phẩm".
  - **Lý do:** Đây là một trong những trang quan trọng nhất của toàn bộ hệ thống; việc chuyển đổi toàn bộ ngôn ngữ kho/kỹ thuật ("mua nguồn", "bàn giao tài nguyên", "đối soát") sang ngôn ngữ bán lẻ ("chuẩn bị sản phẩm", "giao sản phẩm") giúp trải nghiệm khách hàng minh bạch và dễ hiểu.
- [account/orders/page.tsx](file:///e:/Project/phohoccodeshop_bot/apps/admin/src/app/account/orders/page.tsx):
  - **Trước:** Bộ lọc ghi `Sẵn sàng tải (Đã giao)`, `Cần hỗ trợ / Đối soát`, `Đang hủy`.
  - **Sau:** `Đã giao`, `Cần hỗ trợ`, `Đang kiểm tra hủy`.
  - **Lý do:** Gọn gàng, loại bỏ các từ giải thích rườm rà trong dropdown filter.
- [account/wallet/page.tsx](file:///e:/Project/phohoccodeshop_bot/apps/admin/src/app/account/wallet/page.tsx):
  - **Trước:** `Lưu vết và đối soát giao dịch chính xác theo thời gian thực.`
  - **Sau:** `Cập nhật số dư và lịch sử giao dịch chính xác theo thời gian thực.`
  - **Lý do:** Rõ ràng, tích cực, không dùng thuật ngữ kiểm toán "lưu vết và đối soát".
- [customer-auth/account-payment-card.tsx](file:///e:/Project/phohoccodeshop_bot/apps/admin/src/components/customer-auth/account-payment-card.tsx) & [customer/CustomerPaymentCard.tsx](file:///e:/Project/phohoccodeshop_bot/apps/admin/src/components/customer/CustomerPaymentCard.tsx):
  - **Trước:** Badge tím ghi `Đang đối soát`, text `Quá trình tự động diễn ra trong 1-3 phút.`, `Tài nguyên bản quyền đã sẵn sàng trong phần Bàn giao sản phẩm.`
  - **Sau:** Badge ghi `Đang kiểm tra thanh toán`, `Hệ thống sẽ tự động cập nhật ngay khi nhận được thanh toán.`, `Sản phẩm đã sẵn sàng tải xuống ở mục bên dưới.`
  - **Lý do:** Loại bỏ cam kết 1-3 phút không đúng thực tế ngân hàng; hướng dẫn vị trí xem sản phẩm trực quan.
- [order-view.ts](file:///e:/Project/phohoccodeshop_bot/apps/admin/src/lib/order-view.ts):
  - **Trước:** `Đã thanh toán · Giao bất định`
  - **Sau:** `Đã thanh toán · Đang kiểm tra giao`
  - **Lý do:** Rõ nghĩa hơn từ "bất định".

---

### 2.5 Admin Dashboard Formatters (Chuẩn hóa Ngôn ngữ Vận hành)
- [formatters.ts](file:///e:/Project/phohoccodeshop_bot/apps/admin/src/lib/formatters.ts):
  - **Trước:** `Hệ thống đã kích hoạt khóa Idempotency, không thực hiện mua lại để tránh trừ tiền kép.`
  - **Sau:** `Hệ thống đã kích hoạt cơ chế chống trùng lặp (Idempotency), không thực hiện mua lại để tránh trừ tiền kép.`
  - **Trước:** `Worker đang giữ lease job và đang gọi API nhà cung cấp`
  - **Sau:** `Hệ thống đang xử lý tác vụ mua hàng từ nhà cung cấp`
  - **Trước:** `Nhà cung cấp báo lỗi dứt khoát (Hết hàng / Lỗi mã SKU). Chuẩn bị hoàn tiền`
  - **Sau:** `Nhà cung cấp báo lỗi (Hết hàng hoặc lỗi mã sản phẩm). Chuẩn bị hoàn tiền`
  - **Trước:** `Giao sản phẩm không thành công. Chỉ retry giao!`
  - **Sau:** `Giao sản phẩm không thành công. Chỉ thử lại việc giao hàng (retry)!`
  - **Lý do:** Giữ nguyên tính chính xác kỹ thuật và mã lỗi cho Admin nhưng diễn đạt bằng tiếng Việt vận hành mạch lạc, loại bỏ câu lệnh mệnh lệnh tiếng Anh thô ráp.

---

### 2.6 Đồng bộ Kỳ vọng Kiểm thử Tự động (Test Suites Updated)
- [checkout-client.test.ts](file:///e:/Project/phohoccodeshop_bot/apps/admin/src/lib/checkout-client.test.ts): Cập nhật kỳ vọng nhãn thanh toán từ `Cần rà soát` -> `Cần hỗ trợ` và `Đang kiểm tra thanh toán`.
- [discount-ui.test.ts](file:///e:/Project/phohoccodeshop_bot/apps/admin/src/components/discounts/discount-ui.test.ts): Cập nhật kỳ vọng thông báo `INVALID_QUOTE` sang `Giá tạm tính đã hết hạn. Hệ thống đang cập nhật lại thông tin mới nhất...`.
- [customer-wallet-client.test.ts](file:///e:/Project/phohoccodeshop_bot/apps/admin/src/lib/customer-wallet-client.test.ts): Cập nhật regex kiểm tra lỗi đối soát sang `/kiểm tra/`.
- [order-view.test.ts](file:///e:/Project/phohoccodeshop_bot/apps/admin/src/lib/order-view.test.ts): Cập nhật kiểm tra trạng thái giao không thành công từ `/Giao bất định/` sang `/Đang kiểm tra giao/`.

---

## 3. Danh sách Thuật ngữ Kỹ thuật Giữ lại cho Admin (Retained Diagnostic Copy)

Để phục vụ công tác tra soát, vận hành và giải quyết sự cố, các thông tin sau **được giữ nguyên** tại các màn hình quản trị nội bộ ([Admin Dashboard](file:///e:/Project/phohoccodeshop_bot/apps/admin/src/app/admin)):

1. **Mã kỹ thuật và Định danh hệ thống**:
   - `orderCode`, `transactionId`, `paymentLinkId`, `publicCode`, `correlationId`, `UUID`.
   - Giúp nhân sự đối chiếu trực tiếp trên cổng payOS, ngân hàng và log cơ sở dữ liệu.
2. **Mã lý do đối soát (Reconciliation Reason Codes)**:
   - `WEBHOOK_SIGNATURE_MISMATCH`: Hiển thị nhãn "Chưa xác minh chữ ký thanh toán" kèm mô tả kỹ thuật "Chữ ký SHA-256 không khớp CHECKSUM_KEY".
   - `ASSOCIATION_MISMATCH`: "Lệch thông tin liên kết đơn".
   - `AMOUNT_MISMATCH`: "Lệch số tiền thanh toán".
   - `REFERENCE_REUSED`: "Trùng mã tham chiếu giao dịch".
   - `DOUBLE_NOTIFICATION`: "Thông báo trùng lặp (Duplicate Webhook)".
   - `UNRESOLVED_STATUS`: "Trạng thái bất định (Timeout/Network)".
3. **Mã trạng thái hạ tầng**:
   - Tên nhà cung cấp (`CanBoSo`, `SumiStore`, `VuaVia`) được hiển thị trong tab quản lý Supplier nội bộ của Admin, tuyệt đối không xuất hiện ở Customer Web.

---

## 4. Đề xuất Phối hợp Kỹ thuật Tiếp theo (Backend & Bot Follow-up Proposals)

### 4.1 Chuẩn hóa Envelope Lỗi API (Fastify API V1 / Next.js BFF)
- **Hiện trạng:** Một số endpoint API trả về `error.message` dạng chuỗi tự do từ backend (ví dụ: `Quote expired`, `SUPPLIER_PRICE_CHANGED`, `CanBoSo API unavailable`). Nếu frontend không bắt được mã, chuỗi tiếng Anh thô này có thể lọt ra giao diện.
- **Đề xuất:** Backend luôn trả về cấu trúc lỗi chuẩn:
  ```json
  {
    "success": false,
    "error": {
      "code": "QUOTE_EXPIRED",
      "message": "Giá tạm tính đã hết hạn. Vui lòng tải lại trang."
    }
  }
  ```
- Frontend sẽ luôn ưu tiên hiển thị theo từ điển chuẩn hóa [UX_COPY_GLOSSARY.md](file:///e:/Project/phohoccodeshop_bot/docs/UX_COPY_GLOSSARY.md) dựa trên `error.code`.

### 4.2 Chuẩn hóa Thông báo Telegram Bot ([presenters.ts](file:///e:/Project/phohoccodeshop_bot/apps/bot/src/presenters.ts))
Khi backend team triển khai đợt release tiếp theo cho Telegram Bot, đề xuất áp dụng bảng nhãn sau cho hàm `orders()` và `orderResolution()`:
- `PAYMENT_RECONCILING`: Chuyển từ `"Đối soát"` ➔ `"Đang kiểm tra"`
- `RECONCILING`: Chuyển từ `"Đối soát"` ➔ `"Đang xử lý"`
- `PURCHASE_FAILED`: Chuyển từ `"Mua thất bại"` ➔ `"Chưa hoàn tất"`
- `DELIVERY_UNCERTAIN`: Chuyển từ `"Cần xác minh giao"` ➔ `"Đang kiểm tra giao"`
- `PAYMENT_MISMATCH`: Chuyển từ `"Sai lệch"` ➔ `"Cần kiểm tra"`
- Thay thế dòng `"Mua từ nguồn: ..."` trong chi tiết đơn bằng `"Trạng thái sản phẩm: ..."` để không làm lộ mô hình tìm nguồn sỉ với người dùng bot.

### 4.3 Thông báo Worker Recovery (Email & Push Notifications)
- Đảm bảo các email giao dịch gửi khách hàng phân biệt rành mạch:
  - *Đã nhận thanh toán* (chưa cam kết đã có mã kích hoạt).
  - *Đã giao sản phẩm* (kèm link tải và hướng dẫn bảo mật).
  - *Đơn hàng cần hỗ trợ* (kèm link Telegram hỗ trợ chính thức `https://t.me/phohoccode`).

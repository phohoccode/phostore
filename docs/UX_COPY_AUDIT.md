# PHOSTORE — UX COPY AUDIT INVENTORY
> Dự án: PhoStore (PhoHocCode Shop)
> Ngày thực hiện: 2026-11-22
> Chuyên môn: Senior UX Writer & Frontend Engineer
> Phạm vi: Toàn bộ Customer Website, Admin Dashboard, Telegram Bot & Notification Templates

---

## 1. Tổng quan & Phương pháp Audit

Đợt UX Copy Audit & Refactor này tập trung vào việc **xóa bỏ hoàn toàn ngôn ngữ của lập trình viên và hệ thống backend**, đưa toàn bộ giao diện về **tiếng Việt tự nhiên, dễ hiểu, đúng nghiệp vụ tài chính và định hướng hành động tiếp theo** cho khách hàng phổ thông.

### Phân loại mức độ ưu tiên
- **P0 (Tối khẩn cấp)**: Luồng Thanh toán, Ví khách hàng, Trạng thái đơn hàng, Thông báo lỗi giao dịch, Hoàn tiền.
- **P1 (Ưu tiên cao)**: Giỏ hàng, Checkout, Chi tiết sản phẩm, Điều hướng tài khoản, Thông báo hệ thống.
- **P2 (Trung bình - Admin)**: Dashboard quản trị, Bảng đơn hàng, Sổ cái ví, Đối soát kỹ thuật, Bảng fulfillment.
- **P3 (Thấp)**: Metadata, SEO title/description, Accessibility labels (aria-label), Empty states thứ cấp.

---

## 2. Bảng 30 Ví dụ Tiêu biểu Trước / Sau (Before & After)

| STT | Vị trí / Tuyến | Text hiện tại (Gốc) | Vấn đề UX Writing | Mức độ | Copy Chuẩn hóa đề xuất | Ghi chú nghiệp vụ |
|---|---|---|---|---|---|---|
| 1 | Customer Order Detail | `Thanh toán đang được đối soát` | Dùng thuật ngữ tài chính nội bộ "đối soát" | P0 | `Đang kiểm tra thanh toán` | Khách đã chuyển tiền, hệ thống đang đối chiếu với ngân hàng. |
| 2 | Customer Order Detail | `Đơn hàng đang cần đối soát nguồn bản quyền` | Lộ từ "đối soát nguồn", gây hoang mang | P0 | `Đơn hàng cần hỗ trợ xử lý` | Tiền đã nhận nhưng bước cấp hàng cần kiểm tra. Kèm CTA liên hệ Telegram. |
| 3 | Customer Order Detail | `Nhà cung cấp đang xử lý đơn hàng` | Lộ kiến trúc "nhà cung cấp / supplier" | P0 | `Đơn hàng đang được xử lý` | Tránh lộ vai trò đối tác thứ ba với khách hàng cuối. |
| 4 | Customer Order Detail | `Hệ thống sẽ tự động cập nhật ngay khi hoàn tất (thường trong vòng 5-30 phút).` | Hứa hẹn thời gian cụ thể (5-30p) không bảo đảm | P0 | `Hệ thống sẽ tự động cập nhật ngay khi sản phẩm sẵn sàng.` | Không cam kết thời gian khi phụ thuộc API đối tác. |
| 5 | Customer Order Detail | `Thanh toán đã được xác nhận nhưng kết quả mua nguồn chưa rõ. Vui lòng liên hệ hỗ trợ; hệ thống không tự mua lại.` | Thuật ngữ "mua nguồn", "không tự mua lại" | P0 | `Đã nhận thanh toán. Đơn hàng đang được kiểm tra thêm, bạn vui lòng liên hệ hỗ trợ để được xử lý nhanh nhất.` | Nhấn mạnh đã nhận tiền, hướng dẫn rõ ràng. |
| 6 | Customer Order Detail | `Thanh toán payOS` / `Chờ khách chuyển khoản` | Lộ tên cổng payOS; xưng hô ngôi thứ 3 "khách" | P0 | `Thanh toán đơn hàng` / `Chờ thanh toán` | Xưng hô nhất quán, không dùng ngôi thứ ba với người đang xem. |
| 7 | Customer Order Detail | `Mua nguồn bản quyền` / `Đã hoàn tất nguồn` | Ngôn ngữ kho sỉ/supplier | P0 | `Chuẩn bị sản phẩm` / `Đã chuẩn bị xong` | Phù hợp thương mại điện tử bán lẻ. |
| 8 | Customer Order Detail | `Bàn giao tài nguyên` / `Chờ cấp phát bảo mật` | Thuật ngữ máy móc "tài nguyên", "cấp phát" | P0 | `Giao sản phẩm` / `Đang chuẩn bị giao` | Đơn giản, tự nhiên. |
| 9 | Customer Orders List | `Cần hỗ trợ / Đối soát` (bộ lọc status) | Khách hàng không cần biết từ "Đối soát" | P1 | `Cần hỗ trợ` | Đơn giản hóa bộ lọc cho khách. |
| 10 | Customer Orders List | `Sẵn sàng tải (Đã giao)` | Rườm rà, lặp ý | P1 | `Đã giao` | Đồng bộ với nhãn đơn hàng chuẩn. |
| 11 | Customer Wallet Page | `Lưu vết và đối soát giao dịch chính xác theo thời gian thực.` | Jargon "lưu vết", "đối soát" | P0 | `Cập nhật số dư và lịch sử giao dịch chính xác theo thời gian thực.` | Minh bạch và dễ hiểu. |
| 12 | Customer Wallet Client | `Giao dịch đang cần đối soát. Vui lòng liên hệ hỗ trợ Telegram.` | Dùng từ "đối soát" | P0 | `Giao dịch đang được kiểm tra. Bạn vui lòng liên hệ hỗ trợ Telegram để được hỗ trợ nhanh.` | Rõ ràng, có hướng dẫn tiếp theo. |
| 13 | Customer Wallet Client | `label: 'Cần đối soát'` (Status Badge nạp tiền) | Hiển thị badge "Cần đối soát" cho khách | P0 | `label: 'Cần hỗ trợ'` | Giọng thân thiện, chủ động. |
| 14 | Checkout Error | `Khóa phiên đặt hàng không hợp lệ. Vui lòng làm mới trang.` | Dịch máy từ "Idempotency key" | P0 | `Phiên đặt hàng không hợp lệ. Vui lòng làm mới trang.` | Khách không cần biết "Khóa phiên". |
| 15 | Checkout Error | `Chức năng mua tự động từ nhà cung cấp CanBoSo hiện đang được tạm khóa để đảm bảo an toàn.` | Lộ tên nhà cung cấp nội bộ "CanBoSo" | P0 | `Sản phẩm này tạm thời chưa thể đặt mua tự động. Bạn vui lòng thử lại sau hoặc liên hệ hỗ trợ.` | Bảo mật đối tác cung cấp. |
| 16 | Checkout Error | `Nhà cung cấp chưa được thiết lập kết nối hoàn chỉnh trên máy chủ.` | Lộ lỗi cấu hình backend nội bộ | P0 | `Sản phẩm tạm thời chưa thể đặt mua. Bạn vui lòng liên hệ hỗ trợ để được hướng dẫn.` | Giữ kín lỗi kỹ thuật server. |
| 17 | Checkout Error | `Biến thể thời hạn này chưa có báo giá được máy chủ xác minh. Vui lòng liên hệ hỗ trợ.` | Ngôn ngữ kỹ thuật "báo giá máy chủ xác minh" | P0 | `Gói sản phẩm này đang được cập nhật giá. Bạn vui lòng liên hệ hỗ trợ để được hỗ trợ nhanh.` | Tự nhiên, hướng dẫn liên hệ. |
| 18 | Checkout Error | `Báo giá không hợp lệ hoặc đã hết hạn. Đang tải lại báo giá mới...` | "Báo giá không hợp lệ" nghe như lỗi hệ thống | P1 | `Giá tạm tính đã hết hạn. Hệ thống đang cập nhật lại thông tin mới nhất...` | Chính xác nghiệp vụ hết hạn quote. |
| 19 | Checkout Payment View | `Đang đối soát giao dịch` (Heading trạng thái) | Dùng "đối soát" ở tiêu đề lớn trang thanh toán | P0 | `Đang kiểm tra thanh toán` | Trấn an khách hàng sau khi chuyển khoản. |
| 20 | Checkout Payment View | `Hệ thống đã nhận được yêu cầu và đang đối soát dữ liệu với ngân hàng. Quý khách vui lòng giữ màn hình...` | Xưng hô "Quý khách", từ "đối soát" | P0 | `Hệ thống đã nhận được yêu cầu và đang kiểm tra dữ liệu với ngân hàng. Bạn vui lòng giữ màn hình hoặc quay lại sau ít phút.` | Nhất quán "bạn", ngôn ngữ nhẹ nhàng. |
| 21 | Checkout View | `Để bảo vệ quyền sở hữu bản quyền số và liên kết lịch sử đơn hàng chính chủ, quý khách vui lòng đăng nhập trước khi tạo cổng thanh toán payOS.` | Rườm rà, xưng "quý khách", lộ "cổng payOS" | P1 | `Để lưu trữ đơn hàng và nhận sản phẩm nhanh chóng, bạn vui lòng đăng nhập trước khi thanh toán.` | Ngắn gọn, nêu lợi ích người dùng. |
| 22 | Cart View | `Đang đối soát...` (khi đang fetch quote giá) | Dùng chữ "Đang đối soát" khi kiểm tra giá giỏ | P1 | `Đang kiểm tra giá...` | Đúng chức năng, không gây hiểu lầm là đang tranh chấp tiền. |
| 23 | Cart View | `Phí giao dịch payOS: Miễn phí 100%` | Lộ tên thương hiệu cổng thanh toán payOS | P1 | `Phí thanh toán: Miễn phí` | Chuẩn thương mại điện tử. |
| 24 | Account Payment Card | `Đang đối soát` (Badge tím trạng thái) | Badge khách hàng ghi "Đang đối soát" | P0 | `Đang kiểm tra thanh toán` | Trạng thái tích cực, dễ hiểu. |
| 25 | Account Payment Card | `Quá trình tự động diễn ra trong 1-3 phút.` | Cam kết thời gian không có căn cứ từ bank | P0 | `Hệ thống sẽ tự động cập nhật ngay khi nhận được thanh toán.` | Tránh khách hàng khiếu nại quá 3 phút. |
| 26 | Account Payment Card | `Tài nguyên bản quyền đã sẵn sàng trong phần Bàn giao sản phẩm.` | Ngôn ngữ máy móc | P1 | `Sản phẩm đã sẵn sàng tải xuống ở mục bên dưới.` | Chỉ dẫn trực quan vị trí tải tệp. |
| 27 | Storefront Product Action | `Hiện tại kho hàng số đang trong thời gian bổ sung bản quyền. Quý khách có thể liên hệ trực tiếp với kỹ thuật viên...` | Lời văn cứng nhắc, "kỹ thuật viên", "quý khách" | P1 | `Sản phẩm hiện đang tạm hết hàng. Bạn có thể nhắn tin qua Telegram để được hỗ trợ kiểm tra hoặc thông báo khi có hàng lại.` | Thân thiện, hỗ trợ trực tiếp. |
| 28 | Admin Order View | `Đã thanh toán · Giao bất định` | Dịch máy thô từ `DELIVERY_UNCERTAIN` | P2 | `Đã thanh toán · Đang kiểm tra giao` | Dễ hiểu cho nhân sự vận hành. |
| 29 | Admin Formatter | `Worker đang giữ lease job và đang gọi API nhà cung cấp` | Thuật ngữ lập trình hạ tầng nội bộ | P2 | `Hệ thống đang xử lý tác vụ mua hàng từ nhà cung cấp.` | Rõ nghĩa công việc đang diễn ra. |
| 30 | Bot Orders List | `Mua: Đối soát · Giao: Cần xác minh giao` | Rời rạc, dùng từ "Đối soát" cho khách Telegram | P1 | `Mua: Đang xử lý · Giao: Đang kiểm tra giao` | Thống nhất trạng thái trên Telegram Bot. |

---

## 3. Danh mục Chi tiết các Tệp Đã Rà Soát (Inventory Details)

### 3.1 Customer Website (Ưu tiên P0 & P1)
- `apps/admin/src/lib/customer/formatters.ts`: Chuẩn hóa các thông báo lỗi (`CUSTOMER_ERROR_MESSAGES`), loại bỏ "đối soát", "quản trị viên", "tệp chưa khả dụng".
- `apps/admin/src/lib/customer-wallet-client.ts`: Sửa `getWalletErrorMessage`, `getTopupStatusMeta`, và `getLedgerOperationMeta`. Fallback an toàn cho mọi transaction type.
- `apps/admin/src/lib/checkout-client.ts`: Sửa toàn bộ mã lỗi checkout trong `getCheckoutErrorMessage` (loại bỏ CANBOSO, Idempotency, đối soát). Sửa `getPaymentStatusMeta` cho CREATE_UNKNOWN, CANCEL_PENDING, PAYMENT_REVIEW.
- `apps/admin/src/components/checkout/checkout-view.tsx`: Xóa "quý khách", "tạo cổng thanh toán payOS", "cố định theo mã đơn payOS", chuẩn hóa form checkout.
- `apps/admin/src/components/checkout/checkout-payment-view.tsx`: Xóa "đối soát", xóa "nhận bản quyền", sửa text tin nhắn Telegram mẫu.
- `apps/admin/src/components/checkout/cart-view.tsx`: Sửa "Đang đối soát..." -> "Đang kiểm tra giá...", xóa "phí payOS".
- `apps/admin/src/components/customer-auth/account-payment-card.tsx`: Sửa badge "Đang đối soát", xóa cam kết thời gian "1-3 phút", chuẩn hóa hướng dẫn tải sản phẩm.
- `apps/admin/src/components/customer/CustomerPaymentCard.tsx`: Sửa aria-label và thông báo giao dịch đang kiểm tra.
- `apps/admin/src/components/storefront/product-purchase-actions.tsx`: Viết lại thông báo hết hàng và chưa xác định tồn kho, xưng hô "bạn".
- `apps/admin/src/app/account/orders/[id]/page.tsx`: Sửa tiến trình 3 bước (Thanh toán -> Chuẩn bị sản phẩm -> Giao sản phẩm), sửa các thông điệp reviewTitle / reviewDescription.
- `apps/admin/src/app/account/orders/page.tsx`: Sửa các nhãn bộ lọc trạng thái và tiêu đề trang.
- `apps/admin/src/app/account/wallet/page.tsx`: Sửa mô tả tính năng ví minh bạch.
- `apps/admin/src/app/not-found.tsx` & `ProductNotFound`: Xóa mã lỗi "Lỗi 404" khỏi badge chính, làm rõ thông điệp điều hướng.

### 3.2 Admin Dashboard (Ưu tiên P2)
- `apps/admin/src/lib/order-view.ts`: Đổi nhãn `Đã thanh toán · Giao bất định` thành `Đã thanh toán · Đang kiểm tra giao`.
- `apps/admin/src/lib/formatters.ts`: Bỏ chữ "retry giao", thay bằng "thử lại việc giao hàng"; làm sáng rõ các cảnh báo chống trừ tiền kép, mô tả trạng thái worker.
- `apps/admin/src/components/OrderDetailDrawer.tsx` & `PaymentDetailDrawer.tsx`: Chuẩn hóa tiêu đề cảnh báo kiểm tra thanh toán.

### 3.3 Telegram Bot & Sub-channels (Ưu tiên P1 & P2)
- `apps/bot/src/presenters.ts`: Chuẩn hóa mapping trạng thái tóm tắt đơn hàng cho khách xem trong bot (`orders()`): `PAYMENT_RECONCILING`, `RECONCILING`, `DELIVERY_UNCERTAIN`.

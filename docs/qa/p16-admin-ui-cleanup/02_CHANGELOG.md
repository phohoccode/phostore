# P16 changelog

- `apps/admin/src/components/ErrorState.tsx`: fallback lỗi `Không tải được dữ liệu.`; CTA `Thử lại`.
- `apps/admin/src/components/EmptyState.tsx`: description optional để empty state chỉ hiển thị tín hiệu cần thiết.
- `apps/admin/src/components/AdminHeader.tsx`: bỏ subtitle không render; search placeholder ngắn và thêm accessible name cho ô tìm/xóa tìm kiếm.
- `apps/admin/src/app/page.tsx`: bỏ subtitle trùng, đổi heading thành `Hôm nay`, rút cách tính và empty; hiển thị `LIVE` là `Thu tiền thật`.
- `apps/admin/src/app/products/page.tsx`, `orders/page.tsx`, `payments/page.tsx`, `fulfillment/page.tsx`, `customers/page.tsx`: rút subtitle/empty/KPI; không đổi filter hoặc action.
- `apps/admin/src/app/wallet/page.tsx`, `WalletBalanceCard.tsx`: rút notice lịch sử, threshold và low-balance copy; giữ số dư 0/null, freshness, timestamp, refresh và cảnh báo.
- `apps/admin/src/app/settings/page.tsx`, `settings/bot-content/page.tsx`: rút copy policy/runtime; giữ trạng thái thật và quyền OWNER.
- `apps/admin/src/components/PaymentDetailDrawer.tsx`, `FulfillmentDetailDrawer.tsx`: rút thuật ngữ kỹ thuật khỏi nội dung chính; giữ cảnh báo tiền, reconciliation, mã hóa và delivery.
- `apps/admin/src/components/bot-content/*`: rút hướng dẫn sync/reset/conflict; mã lỗi vẫn nằm trong disclosure kỹ thuật.
- `apps/admin/src/lib/admin-feedback.ts`: toast thành công chỉ giữ thông tin hành động cần biết.
- `apps/admin/__tests__/p16-browser.mjs`: browser matrix desktop/mobile, routes, error interception và network recovery.

## Exact text evidence

AST comparison against parent commit: 113 unique-per-file old Vietnamese text fragments removed/replaced, 76 replacement fragments added. Counts exclude formatting, comments and English technical strings; a JSX sentence split by tags counts as multiple fragments. These are fragment counts, not a claim that every fragment is a distinct sentence.

| File/line | Copy | Change |
| --- | --- | --- |
| apps/admin/src/app/customers/page.tsx:132 (before HEAD) | Danh sách khách hàng tương tác qua bot Telegram | Removed/replaced; see added copy for same file |
| apps/admin/src/app/customers/page.tsx:188 (before HEAD) | Chưa có khách hàng nào trong hệ thống | Removed/replaced; see added copy for same file |
| apps/admin/src/app/customers/page.tsx:191 (before HEAD) | Không tìm thấy khách hàng nào khớp với từ khóa tìm kiếm. | Removed/replaced; see added copy for same file |
| apps/admin/src/app/customers/page.tsx:192 (before HEAD) | Hệ thống chưa ghi nhận người dùng nào. Khi khách hàng tương tác với Bot Telegram, thông tin sẽ được cập nhật tại đây. | Removed/replaced; see added copy for same file |
| apps/admin/src/app/customers/page.tsx:184 (after) | Không tìm thấy khách hàng | Added replacement |
| apps/admin/src/app/customers/page.tsx:184 (after) | Chưa có khách hàng. | Added replacement |
| apps/admin/src/app/customers/page.tsx:185 (after) | Thử đổi từ khóa. | Added replacement |
| apps/admin/src/app/fulfillment/page.tsx:175 (before HEAD) | Mua hàng SumiStore & Giao tin Bot | Removed/replaced; see added copy for same file |
| apps/admin/src/app/fulfillment/page.tsx:176 (before HEAD) | Quản lý chu trình mua sỉ đối tác và gửi mã thẻ qua Telegram | Removed/replaced; see added copy for same file |
| apps/admin/src/app/fulfillment/page.tsx:201 (before HEAD) | Giao dịch đối tác SumiStore | Removed/replaced; see added copy for same file |
| apps/admin/src/app/fulfillment/page.tsx:208 (before HEAD) | Mã thẻ đã chuyển tới khách | Removed/replaced; see added copy for same file |
| apps/admin/src/app/fulfillment/page.tsx:215 (before HEAD) | Lỗi đối soát hoặc gửi tin | Removed/replaced; see added copy for same file |
| apps/admin/src/app/fulfillment/page.tsx:222 (before HEAD) | Chưa bật mua hàng thật | Removed/replaced; see added copy for same file |
| apps/admin/src/app/fulfillment/page.tsx:222 (before HEAD) | Chưa xử lý mua hàng mới | Removed/replaced; see added copy for same file |
| apps/admin/src/app/fulfillment/page.tsx:289 (before HEAD) | Chưa có dữ liệu thực hiện đơn nào | Removed/replaced; see added copy for same file |
| apps/admin/src/app/fulfillment/page.tsx:290 (before HEAD) | Hệ thống chưa ghi nhận đơn hàng nào ở bước mua đối tác hoặc giao tin nhắn. | Removed/replaced; see added copy for same file |
| apps/admin/src/app/fulfillment/page.tsx:214 (after) | Mua hàng & giao tin | Added replacement |
| apps/admin/src/app/fulfillment/page.tsx:239 (after) | Đã mua từ đối tác | Added replacement |
| apps/admin/src/app/fulfillment/page.tsx:246 (after) | Đã gửi cho khách | Added replacement |
| apps/admin/src/app/fulfillment/page.tsx:253 (after) | Cần kiểm tra | Added replacement |
| apps/admin/src/app/fulfillment/page.tsx:261 (after) | Mua hàng thật | Added replacement |
| apps/admin/src/app/fulfillment/page.tsx:268 (after) | Sử dụng số dư ví SumiStore | Added replacement |
| apps/admin/src/app/fulfillment/page.tsx:336 (after) | Chưa có đơn phù hợp. | Added replacement |
| apps/admin/src/app/login/page.tsx:269 (before HEAD) | Phiên làm việc của bạn được mã hóa và bảo vệ an toàn | Removed/replaced; see added copy for same file |
| apps/admin/src/app/login/page.tsx:303 (before HEAD) | Tài khoản quản trị do Super Admin cấp và phân quyền trong cơ sở dữ liệu. Nếu quên mật khẩu hoặc bị thu hồi quyền truy cập, vui lòng liên hệ bộ phận kỹ thuật nội bộ để được cấp lại mật khẩu. | Removed/replaced; see added copy for same file |
| apps/admin/src/app/login/page.tsx:273 (after) | Phiên làm việc được bảo vệ | Added replacement |
| apps/admin/src/app/login/page.tsx:307 (after) | Liên hệ người quản trị nếu tài khoản bị khóa hoặc quên mật khẩu. | Added replacement |
| apps/admin/src/app/orders/page.tsx:141 (before HEAD) | Theo dõi và quản lý trạng thái các đơn hàng trong hệ thống | Removed/replaced; see added copy for same file |
| apps/admin/src/app/page.tsx:105 (before HEAD) | Số liệu kinh doanh và trạng thái vận hành hệ thống | Removed/replaced; see added copy for same file |
| apps/admin/src/app/page.tsx:115 (before HEAD) | Bảng điều khiển Vận hành | Removed/replaced; see added copy for same file |
| apps/admin/src/app/page.tsx:243 (before HEAD) | Lưu ý số liệu: | Removed/replaced; see added copy for same file |
| apps/admin/src/app/page.tsx:245 (before HEAD) | Doanh thu gồm đơn đã thanh toán tạo hôm nay. Giá vốn là ước tính lúc đặt đơn, chưa phải chi phí quyết toán nhà cung cấp. | Removed/replaced; see added copy for same file |
| apps/admin/src/app/page.tsx:305 (before HEAD) | 5 giao dịch gần đây nhất được ghi nhận trong hệ thống | Removed/replaced; see added copy for same file |
| apps/admin/src/app/page.tsx:320 (before HEAD) | Chưa có đơn hàng nào trong hệ thống | Removed/replaced; see added copy for same file |
| apps/admin/src/app/page.tsx:321 (before HEAD) | Khi người dùng Telegram khởi tạo đơn hàng qua bot, dữ liệu giao dịch thực tế sẽ xuất hiện tại đây. | Removed/replaced; see added copy for same file |
| apps/admin/src/app/page.tsx:121 (after) | Hôm nay | Added replacement |
| apps/admin/src/app/page.tsx:246 (after) | Cách tính | Added replacement |
| apps/admin/src/app/page.tsx:248 (after) | Doanh thu tính trên đơn tạo hôm nay và đã thanh toán. Giá vốn ước tính lúc đặt đơn, chưa quyết toán. | Added replacement |
| apps/admin/src/app/page.tsx:276 (after) | Thu tiền thật | Added replacement |
| apps/admin/src/app/page.tsx:316 (after) | 5 đơn gần nhất | Added replacement |
| apps/admin/src/app/page.tsx:329 (after) | Chưa có đơn hàng. | Added replacement |
| apps/admin/src/app/payments/page.tsx:167 (before HEAD) | Quản lý giao dịch VietQR payOS và trạng thái tuân thủ chính sách nền tảng | Removed/replaced; see added copy for same file |
| apps/admin/src/app/payments/page.tsx:192 (before HEAD) | Ghi nhận trong cơ sở dữ liệu | Removed/replaced; see added copy for same file |
| apps/admin/src/app/payments/page.tsx:213 (before HEAD) | Chưa bật thanh toán thật | Removed/replaced; see added copy for same file |
| apps/admin/src/app/payments/page.tsx:213 (before HEAD) | Chưa nhận thanh toán mới | Removed/replaced; see added copy for same file |
| apps/admin/src/app/payments/page.tsx:307 (before HEAD) | Chưa có giao dịch thanh toán nào | Removed/replaced; see added copy for same file |
| apps/admin/src/app/payments/page.tsx:308 (before HEAD) | Hệ thống chưa ghi nhận lượt tạo mã QR payOS nào trong cơ sở dữ liệu. | Removed/replaced; see added copy for same file |
| apps/admin/src/app/payments/page.tsx:241 (after) | Thu tiền thật | Added replacement |
| apps/admin/src/app/payments/page.tsx:248 (after) | Tiền về tài khoản ngân hàng | Added replacement |
| apps/admin/src/app/payments/page.tsx:350 (after) | Chưa có giao dịch phù hợp. | Added replacement |
| apps/admin/src/app/products/page.tsx:394 (before HEAD) | Thiết lập giá bán lẻ, tỷ suất lợi nhuận và đồng bộ danh mục từ SumiStore | Removed/replaced; see added copy for same file |
| apps/admin/src/app/products/page.tsx:457 (before HEAD) | Chưa có sản phẩm nào trong kho | Removed/replaced; see added copy for same file |
| apps/admin/src/app/products/page.tsx:458 (before HEAD) | Chưa có dữ liệu nào được đồng bộ từ Partner API hoặc danh mục đang trống. | Removed/replaced; see added copy for same file |
| apps/admin/src/app/products/page.tsx:629 (before HEAD) | Không có sản phẩm nào khớp với tiêu chí tìm kiếm hoặc bộ lọc trạng thái hiện tại. | Removed/replaced; see added copy for same file |
| apps/admin/src/app/products/page.tsx:560 (after) | Chưa có sản phẩm. | Added replacement |
| apps/admin/src/app/products/page.tsx:748 (after) | Thử đổi từ khóa hoặc bộ lọc. | Added replacement |
| apps/admin/src/app/settings/bot-content/page.tsx:13 (before HEAD) | Quản lý câu chữ, thông báo và mô tả menu lệnh Telegram Bot | Removed/replaced; see added copy for same file |
| apps/admin/src/app/settings/page.tsx:124 (before HEAD) | Tham số vận hành và cờ kiểm soát hoạt động hệ thống | Removed/replaced; see added copy for same file |
| apps/admin/src/app/settings/page.tsx:125 (before HEAD) | Quản lý câu chữ, thông báo và mô tả menu lệnh Telegram Bot | Removed/replaced; see added copy for same file |
| apps/admin/src/app/settings/page.tsx:204 (before HEAD) | Chính sách Bảo mật & Tính toàn vẹn Cấu hình: | Removed/replaced; see added copy for same file |
| apps/admin/src/app/settings/page.tsx:207 (before HEAD) | Để đảm bảo an toàn, Dashboard Admin không hiển thị và không sửa đổi các bí mật bảo mật (API keys, Telegram bot tokens, database credentials, payOS keys). Các cờ bên dưới phản ánh trạng thái runtime hiện tại của hệ thống. | Removed/replaced; see added copy for same file |
| apps/admin/src/app/settings/page.tsx:225 (before HEAD) | Cho phép khách hàng tạo đơn và thanh toán trên Bot Telegram. | Removed/replaced; see added copy for same file |
| apps/admin/src/app/settings/page.tsx:252 (before HEAD) | Khi bật, bot sẽ thông báo bảo trì và tạm dừng nhận thanh toán mới. | Removed/replaced; see added copy for same file |
| apps/admin/src/app/settings/page.tsx:285 (before HEAD) | Gửi yêu cầu mua và trừ số dư ví thật đối tác SumiStore qua API POST. | Removed/replaced; see added copy for same file |
| apps/admin/src/app/settings/page.tsx:310 (before HEAD) | Thu tiền thật qua tài khoản ngân hàng thật (Hiện bị chặn bởi chính sách Telegram Stars). | Removed/replaced; see added copy for same file |
| apps/admin/src/app/settings/page.tsx:338 (before HEAD) | Chế độ nhận tin nhắn từ Telegram qua long-polling nội bộ. | Removed/replaced; see added copy for same file |
| apps/admin/src/app/settings/page.tsx:365 (before HEAD) | Khoảng thời gian tự động đồng bộ giá và tồn kho từ đối tác SumiStore. | Removed/replaced; see added copy for same file |
| apps/admin/src/app/settings/page.tsx:416 (before HEAD) | Thời gian tối đa trước khi dữ liệu giá/tồn kho đối tác bị coi là cũ (stale). | Removed/replaced; see added copy for same file |
| apps/admin/src/app/settings/page.tsx:200 (after) | Bảo mật cấu hình | Added replacement |
| apps/admin/src/app/settings/page.tsx:202 (after) | Khóa bí mật không hiển thị tại đây. Các trạng thái bên dưới phản ánh máy chủ hiện tại. | Added replacement |
| apps/admin/src/app/settings/page.tsx:219 (after) | Cho phép khách tạo đơn và thanh toán trên Bot. | Added replacement |
| apps/admin/src/app/settings/page.tsx:246 (after) | Tạm dừng thanh toán mới trên Bot. | Added replacement |
| apps/admin/src/app/settings/page.tsx:278 (after) | Gửi yêu cầu mua và trừ số dư ví SumiStore. | Added replacement |
| apps/admin/src/app/settings/page.tsx:305 (after) | Thu tiền qua payOS. Hàng số trên Telegram vẫn cần tuân thủ chính sách Telegram Stars. | Added replacement |
| apps/admin/src/app/settings/page.tsx:331 (after) | Nhận tin nhắn Telegram. | Added replacement |
| apps/admin/src/app/settings/page.tsx:357 (after) | Khoảng thời gian tự động đồng bộ giá và tồn kho. | Added replacement |
| apps/admin/src/app/settings/page.tsx:410 (after) | Thời gian dữ liệu giá/tồn kho còn được xem là mới. | Added replacement |
| apps/admin/src/app/wallet/page.tsx:82 (before HEAD) | Số dư tài khoản ví đối tác SumiStore | Removed/replaced; see added copy for same file |
| apps/admin/src/app/wallet/page.tsx:113 (before HEAD) | Lịch sử Biến động Số dư Ví | Removed/replaced; see added copy for same file |
| apps/admin/src/app/wallet/page.tsx:117 (before HEAD) | Cổng đối tác SumiStore | Removed/replaced; see added copy for same file |
| apps/admin/src/app/wallet/page.tsx:124 (before HEAD) | Chưa có lịch sử giao dịch từ API đối tác | Removed/replaced; see added copy for same file |
| apps/admin/src/app/wallet/page.tsx:127 (before HEAD) | Cổng API đối tác SumiStore chỉ cung cấp số dư tức thời và không hỗ trợ endpoint trích xuất lịch sử nạp/trừ tiền chi tiết. Để xem nhật ký sao kê nạp tiền đầy đủ, quản trị viên vui lòng đăng nhập trực tiếp tại trang đối tác SumiStore. | Removed/replaced; see added copy for same file |
| apps/admin/src/app/wallet/page.tsx:137 (before HEAD) | Mở cổng nạp tiền SumiStore.me | Removed/replaced; see added copy for same file |
| apps/admin/src/app/wallet/page.tsx:111 (after) | Lịch sử số dư | Added replacement |
| apps/admin/src/app/wallet/page.tsx:119 (after) | Chưa có lịch sử giao dịch. | Added replacement |
| apps/admin/src/app/wallet/page.tsx:122 (after) | API đối tác hiện chỉ cung cấp số dư tức thời. Xem sao kê tại cổng SumiStore. | Added replacement |
| apps/admin/src/app/wallet/page.tsx:131 (after) | Mở SumiStore | Added replacement |
| apps/admin/src/components/AdminHeader.tsx:108 (before HEAD) | Tìm nhanh mã đơn, khách hàng... (nhấn Enter) | Removed/replaced; see added copy for same file |
| apps/admin/src/components/AdminHeader.tsx:102 (after) | Tìm đơn hàng | Added replacement |
| apps/admin/src/components/AdminHeader.tsx:103 (after) | Tìm mã đơn, khách hàng... | Added replacement |
| apps/admin/src/components/AdminHeader.tsx:110 (after) | Xóa tìm kiếm | Added replacement |
| apps/admin/src/components/CustomerDetailDrawer.tsx:220 (before HEAD) | Chi tiêu thực tế (Live) | Removed/replaced; see added copy for same file |
| apps/admin/src/components/CustomerDetailDrawer.tsx:220 (after) | Chi tiêu đơn thật | Added replacement |
| apps/admin/src/components/CustomerDetailDrawer.tsx:225 (after) | Chưa xác định | Added replacement |
| apps/admin/src/components/ErrorState.tsx:21 (before HEAD) | Không thể kết nối đến máy chủ hoặc dữ liệu đang không khả dụng. Vui lòng thử lại. | Removed/replaced; see added copy for same file |
| apps/admin/src/components/ErrorState.tsx:38 (before HEAD) | Thử lại kết nối | Removed/replaced; see added copy for same file |
| apps/admin/src/components/ErrorState.tsx:21 (after) | Không tải được dữ liệu. | Added replacement |
| apps/admin/src/components/ErrorState.tsx:38 (after) | Thử lại | Added replacement |
| apps/admin/src/components/FulfillmentDetailDrawer.tsx:306 (before HEAD) | Bảo mật Dữ liệu Nội dung Giao hàng (Encrypted At Rest) | Removed/replaced; see added copy for same file |
| apps/admin/src/components/FulfillmentDetailDrawer.tsx:309 (before HEAD) | Nội dung sản phẩm (mã key bản quyền, link mời, token kích hoạt) được mã hóa tự động bằng khóa đối xứng trên cơ sở dữ liệu hệ thống và gửi trực tiếp vào tin nhắn bí mật của khách hàng. Giao diện quản trị | Removed/replaced; see added copy for same file |
| apps/admin/src/components/FulfillmentDetailDrawer.tsx:309 (before HEAD) | tuyệt đối không hiển thị nội dung tài khoản/mật khẩu dạng văn bản thuần | Removed/replaced; see added copy for same file |
| apps/admin/src/components/FulfillmentDetailDrawer.tsx:309 (before HEAD) | để bảo vệ quyền riêng tư người dùng. | Removed/replaced; see added copy for same file |
| apps/admin/src/components/FulfillmentDetailDrawer.tsx:306 (after) | Nội dung giao hàng được bảo vệ | Added replacement |
| apps/admin/src/components/FulfillmentDetailDrawer.tsx:309 (after) | Nội dung giao hàng được mã hóa và không hiển thị tại đây. Kiểm tra kết quả giao trong tiến trình bên dưới. | Added replacement |
| apps/admin/src/components/OrdersTable.tsx:165 (before HEAD) | Không có đơn nào khớp với bộ lọc hoặc từ khoá tìm kiếm hiện tại. | Removed/replaced; see added copy for same file |
| apps/admin/src/components/OrdersTable.tsx:166 (before HEAD) | Hệ thống chưa ghi nhận đơn hàng nào. | Removed/replaced; see added copy for same file |
| apps/admin/src/components/OrdersTable.tsx:165 (after) | Thử đổi từ khóa hoặc xóa bộ lọc. | Added replacement |
| apps/admin/src/components/PaymentDetailDrawer.tsx:166 (before HEAD) | Nguyên tắc an toàn giao dịch: | Removed/replaced; see added copy for same file |
| apps/admin/src/components/PaymentDetailDrawer.tsx:169 (before HEAD) | Không thử mua lại mù quáng: | Removed/replaced; see added copy for same file |
| apps/admin/src/components/PaymentDetailDrawer.tsx:169 (before HEAD) | Khi giao dịch chưa xác định rõ ràng trạng thái thanh toán hoặc có sự sai lệch số tiền/chữ ký, hệ thống | Removed/replaced; see added copy for same file |
| apps/admin/src/components/PaymentDetailDrawer.tsx:169 (before HEAD) | tuyệt đối không gửi lại lệnh POST sang SumiStore | Removed/replaced; see added copy for same file |
| apps/admin/src/components/PaymentDetailDrawer.tsx:169 (before HEAD) | để ngăn ngừa rủi ro trừ tiền kép (double debit). | Removed/replaced; see added copy for same file |
| apps/admin/src/components/PaymentDetailDrawer.tsx:258 (before HEAD) | Đơn hàng đã được xác minh thanh toán theo trạng thái backend. Tác vụ mua hàng và giao tin được quản lý tại trang Vận hành đơn. | Removed/replaced; see added copy for same file |
| apps/admin/src/components/PaymentDetailDrawer.tsx:267 (before HEAD) | Kiểm tra Chữ ký số & An toàn Dữ liệu | Removed/replaced; see added copy for same file |
| apps/admin/src/components/PaymentDetailDrawer.tsx:276 (before HEAD) | Chữ ký số Webhook (HMAC SHA-256) | Removed/replaced; see added copy for same file |
| apps/admin/src/components/PaymentDetailDrawer.tsx:279 (before HEAD) | Đã xác thực chữ ký SHA-256 hợp lệ với CHECKSUM_KEY | Removed/replaced; see added copy for same file |
| apps/admin/src/components/PaymentDetailDrawer.tsx:280 (before HEAD) | Chưa xác thực hoặc chữ ký webhook không trùng khớp | Removed/replaced; see added copy for same file |
| apps/admin/src/components/PaymentDetailDrawer.tsx:300 (before HEAD) | Khóa Idempotency (Chống xử lý trùng) | Removed/replaced; see added copy for same file |
| apps/admin/src/components/PaymentDetailDrawer.tsx:302 (before HEAD) | Xử lý webhook duy nhất 1 lần dựa trên payOS orderCode & transaction reference | Removed/replaced; see added copy for same file |
| apps/admin/src/components/PaymentDetailDrawer.tsx:173 (after) | Tránh mua trùng | Added replacement |
| apps/admin/src/components/PaymentDetailDrawer.tsx:176 (after) | Không mua lại khi chưa xác định kết quả thanh toán để tránh trừ tiền hai lần. | Added replacement |
| apps/admin/src/components/PaymentDetailDrawer.tsx:265 (after) | Đã thanh toán chưa có nghĩa là đã giao hàng. | Added replacement |
| apps/admin/src/components/PaymentDetailDrawer.tsx:274 (after) | Xác minh giao dịch | Added replacement |
| apps/admin/src/components/PaymentDetailDrawer.tsx:285 (after) | Chữ ký thanh toán | Added replacement |
| apps/admin/src/components/PaymentDetailDrawer.tsx:288 (after) | Đã xác thực thông báo thanh toán | Added replacement |
| apps/admin/src/components/PaymentDetailDrawer.tsx:289 (after) | Chưa xác thực thông báo thanh toán | Added replacement |
| apps/admin/src/components/PaymentDetailDrawer.tsx:309 (after) | Ghi nhận giao dịch | Added replacement |
| apps/admin/src/components/ProductPriceDrawer.tsx:263 (before HEAD) | Tải lại dữ liệu mới nhất để so sánh | Removed/replaced; see added copy for same file |
| apps/admin/src/components/ProductPriceDrawer.tsx:279 (before HEAD) | Sản phẩm vừa được tải về từ kho SumiStore. Để bảo vệ doanh thu, bot mặc định | Removed/replaced; see added copy for same file |
| apps/admin/src/components/ProductPriceDrawer.tsx:279 (before HEAD) | gói này cho đến khi bạn đặt giá bán hợp lệ và kích hoạt bán. | Removed/replaced; see added copy for same file |
| apps/admin/src/components/ProductPriceDrawer.tsx:263 (after) | Tải bản mới nhất | Added replacement |
| apps/admin/src/components/ProductPriceDrawer.tsx:279 (after) | Sản phẩm đang | Added replacement |
| apps/admin/src/components/ProductPriceDrawer.tsx:279 (after) | . Đặt giá hợp lệ rồi bật bán. | Added replacement |
| apps/admin/src/components/WalletBalanceCard.tsx:75 (before HEAD) | Ví Đối Tác SumiStore (Quỹ Mua Hàng) | Removed/replaced; see added copy for same file |
| apps/admin/src/components/WalletBalanceCard.tsx:88 (before HEAD) | Lần kiểm tra cuối (ICT): | Removed/replaced; see added copy for same file |
| apps/admin/src/components/WalletBalanceCard.tsx:124 (before HEAD) | Không thể nhận phản hồi từ Partner API. Hệ thống vẫn lưu giữ giá trị số dư đã xác thực lần gần nhất để người quản trị theo dõi. | Removed/replaced; see added copy for same file |
| apps/admin/src/components/WalletBalanceCard.tsx:140 (before HEAD) | Dữ liệu chưa làm mới | Removed/replaced; see added copy for same file |
| apps/admin/src/components/WalletBalanceCard.tsx:159 (before HEAD) | Ngưỡng cảnh báo tự động: | Removed/replaced; see added copy for same file |
| apps/admin/src/components/WalletBalanceCard.tsx:165 (before HEAD) | Hạn mức an toàn | Removed/replaced; see added copy for same file |
| apps/admin/src/components/WalletBalanceCard.tsx:168 (before HEAD) | Theo ngưỡng cảnh báo đã thiết lập | Removed/replaced; see added copy for same file |
| apps/admin/src/components/WalletBalanceCard.tsx:171 (before HEAD) | Cần nạp bổ sung trước khi số dư về 0 ₫ | Removed/replaced; see added copy for same file |
| apps/admin/src/components/WalletBalanceCard.tsx:182 (before HEAD) | Cảnh báo: Số dư ví SumiStore đang ở mức thấp! | Removed/replaced; see added copy for same file |
| apps/admin/src/components/WalletBalanceCard.tsx:185 (before HEAD) | Số dư hiện tại ( | Removed/replaced; see added copy for same file |
| apps/admin/src/components/WalletBalanceCard.tsx:185 (before HEAD) | ) đã giảm xuống dưới hạn mức an toàn ( | Removed/replaced; see added copy for same file |
| apps/admin/src/components/WalletBalanceCard.tsx:185 (before HEAD) | ). Khi hết tiền ký quỹ, worker mua tự động có thể không xử lý được đơn và đơn hàng phải chuyển sang chờ hoàn tiền. Vui lòng nạp tiền vào cổng đối tác SumiStore. | Removed/replaced; see added copy for same file |
| apps/admin/src/components/WalletBalanceCard.tsx:196 (before HEAD) | Phân định luồng tiền: | Removed/replaced; see added copy for same file |
| apps/admin/src/components/WalletBalanceCard.tsx:196 (before HEAD) | Ví SumiStore là tài khoản ký quỹ nạp trước tại nhà cung cấp để bot trừ tiền khi lấy key bản quyền. Tiền khách hàng chuyển khoản qua payOS về trực tiếp tài khoản ngân hàng của bạn, | Removed/replaced; see added copy for same file |
| apps/admin/src/components/WalletBalanceCard.tsx:196 (before HEAD) | không tự động chuyển | Removed/replaced; see added copy for same file |
| apps/admin/src/components/WalletBalanceCard.tsx:196 (before HEAD) | sang ví SumiStore. | Removed/replaced; see added copy for same file |
| apps/admin/src/components/WalletBalanceCard.tsx:61 (after) | Ví SumiStore | Added replacement |
| apps/admin/src/components/WalletBalanceCard.tsx:73 (after) | Kiểm tra (UTC+7): | Added replacement |
| apps/admin/src/components/WalletBalanceCard.tsx:108 (after) | Không nhận được phản hồi. Đang hiển thị số dư gần nhất. | Added replacement |
| apps/admin/src/components/WalletBalanceCard.tsx:141 (after) | Ngưỡng cảnh báo | Added replacement |
| apps/admin/src/components/WalletBalanceCard.tsx:154 (after) | Số dư ví thấp | Added replacement |
| apps/admin/src/components/WalletBalanceCard.tsx:156 (after) | Số dư ( | Added replacement |
| apps/admin/src/components/WalletBalanceCard.tsx:156 (after) | ) dưới ngưỡng | Added replacement |
| apps/admin/src/components/WalletBalanceCard.tsx:157 (after) | . Có thể không mua được đơn mới. Nạp thêm tại SumiStore. | Added replacement |
| apps/admin/src/components/WalletBalanceCard.tsx:168 (after) | Ví SumiStore là số dư nạp trước để mua hàng. Tiền khách thanh toán qua payOS không tự động chuyển vào ví này. | Added replacement |
| apps/admin/src/components/bot-content/BotCommandsSection.tsx:38 (before HEAD) | Tên lệnh cố định theo hệ thống. Bạn có thể tùy chỉnh câu mô tả xuất hiện trong danh sách gợi ý khi người dùng gõ phím trên Telegram. | Removed/replaced; see added copy for same file |
| apps/admin/src/components/bot-content/BotCommandsSection.tsx:43 (before HEAD) | Đã ngừng sử dụng: | Removed/replaced; see added copy for same file |
| apps/admin/src/components/bot-content/BotCommandsSection.tsx:38 (after) | Tên lệnh cố định. Chỉ chỉnh mô tả hiển thị cho khách. | Added replacement |
| apps/admin/src/components/bot-content/BotContentManager.tsx:260 (before HEAD) | Tài khoản của bạn không có vai trò Chủ sở hữu (OWNER). Bạn có thể xem và tra cứu nội dung, nhưng các thao tác Lưu, Khôi phục và Đồng bộ lệnh Telegram sẽ bị vô hiệu hóa. | Removed/replaced; see added copy for same file |
| apps/admin/src/components/bot-content/BotContentManager.tsx:274 (before HEAD) | Nội dung Bot đã được cập nhật bởi một phiên làm việc khác trên hệ thống. Để tránh ghi đè dữ liệu, vui lòng bấm tải lại để nhận phiên bản mới nhất. | Removed/replaced; see added copy for same file |
| apps/admin/src/components/bot-content/BotContentManager.tsx:272 (after) | Chỉ chủ sở hữu được lưu, khôi phục và đồng bộ nội dung. | Added replacement |
| apps/admin/src/components/bot-content/BotContentManager.tsx:286 (after) | Nội dung đã thay đổi ở phiên khác. Tải lại trước khi lưu để tránh ghi đè. | Added replacement |
| apps/admin/src/components/bot-content/BotResetDialog.tsx:85 (before HEAD) | Các chỉnh sửa tùy chỉnh hiện tại của bạn sẽ bị hủy và thay thế bằng văn bản mặc định của hệ thống. | Removed/replaced; see added copy for same file |
| apps/admin/src/components/bot-content/BotResetDialog.tsx:67 (after) | Đóng xác nhận khôi phục | Added replacement |
| apps/admin/src/components/bot-content/BotResetDialog.tsx:86 (after) | Nội dung đang chỉnh sẽ bị thay bằng bản mặc định. | Added replacement |
| apps/admin/src/components/bot-content/BotSyncCard.tsx:60 (before HEAD) | Cập nhật danh sách 9 lệnh quản lý và mô tả trực tiếp lên Telegram API ( | Removed/replaced; see added copy for same file |
| apps/admin/src/components/bot-content/BotSyncCard.tsx:60 (before HEAD) | ). Giúp khách hàng nhìn thấy menu gợi ý khi gõ dấu | Removed/replaced; see added copy for same file |
| apps/admin/src/components/bot-content/BotSyncCard.tsx:60 (before HEAD) | trên Telegram. | Removed/replaced; see added copy for same file |
| apps/admin/src/components/bot-content/BotSyncCard.tsx:80 (before HEAD) | Lỗi đồng bộ: | Removed/replaced; see added copy for same file |
| apps/admin/src/components/bot-content/BotSyncCard.tsx:80 (before HEAD) | . Vui lòng kiểm tra cấu hình bot và thử lại. | Removed/replaced; see added copy for same file |
| apps/admin/src/components/bot-content/BotSyncCard.tsx:119 (before HEAD) | (bên dưới) dùng để lưu câu chữ và mô tả vào cơ sở dữ liệu hệ thống (bot tự động đọc sau tối đa 15 giây). Còn nút | Removed/replaced; see added copy for same file |
| apps/admin/src/components/bot-content/BotSyncCard.tsx:119 (before HEAD) | trên đây chỉ cần bấm khi bạn muốn cập nhật danh sách menu gợi ý khi gõ phím trên ứng dụng Telegram. | Removed/replaced; see added copy for same file |
| apps/admin/src/components/bot-content/BotSyncCard.tsx:58 (after) | Cập nhật menu gợi ý khi khách gõ / trên Telegram. | Added replacement |
| apps/admin/src/components/bot-content/BotSyncCard.tsx:82 (after) | Chưa đồng bộ được. Kiểm tra kết nối Bot rồi thử lại. | Added replacement |
| apps/admin/src/components/bot-content/BotSyncCard.tsx:84 (after) | Chi tiết kỹ thuật | Added replacement |
| apps/admin/src/components/bot-content/BotSyncCard.tsx:130 (after) | áp dụng cho tin nhắn Bot trong tối đa 15 giây. Đổi mô tả lệnh cần lưu rồi | Added replacement |
| apps/admin/src/lib/admin-feedback.ts:102 (before HEAD) | Bạn có thể tiếp tục thao tác quản trị. | Removed/replaced; see added copy for same file |
| apps/admin/src/lib/admin-feedback.ts:103 (before HEAD) | Phiên làm việc đã được kết thúc. | Removed/replaced; see added copy for same file |
| apps/admin/src/lib/admin-feedback.ts:105 (before HEAD) | Đã lưu thay đổi sản phẩm | Removed/replaced; see added copy for same file |
| apps/admin/src/lib/admin-feedback.ts:105 (before HEAD) | Thông tin mới đã được lưu. | Removed/replaced; see added copy for same file |
| apps/admin/src/lib/admin-feedback.ts:107 (before HEAD) | Thiết lập mới đã được máy chủ xác nhận. | Removed/replaced; see added copy for same file |
| apps/admin/src/lib/admin-feedback.ts:108 (before HEAD) | Các thay đổi đã được lưu vào cơ sở dữ liệu. | Removed/replaced; see added copy for same file |
| apps/admin/src/lib/admin-feedback.ts:109 (before HEAD) | Menu lệnh trên Bot Telegram đã được cập nhật thành công. | Removed/replaced; see added copy for same file |
| apps/admin/src/lib/admin-feedback.ts:110 (before HEAD) | Nội dung đã được trả về giá trị ban đầu. | Removed/replaced; see added copy for same file |
| apps/admin/src/lib/admin-feedback.ts:111 (before HEAD) | Bạn có thể dán thông tin vào nơi cần dùng. | Removed/replaced; see added copy for same file |
| apps/admin/src/lib/admin-feedback.ts:105 (after) | Đã lưu sản phẩm | Added replacement |

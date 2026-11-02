PRD v1.0 — SumiStore Telegram Sales System
Trạng thái: Product specification cho P00, chưa phê duyệt triển khai giao dịch thật
Ngày: 2026-11-02
Ngôn ngữ: Tiếng Việt
Nguồn cung: SumiStore Partner API v1
Khách hàng mục tiêu: Người mua sản phẩm số được cửa hàng có quyền phân phối lại
1. Tóm tắt sản phẩm
Hệ thống cửa hàng số gồm: Telegram Bot (tương tác, tra cứu, nhận thông báo), backend/order engine, worker mua hàng qua SumiStore Partner API v1, dashboard Next.js và hệ thống thanh toán. Chủ cửa hàng chủ động chọn sản phẩm, đặt giá bán VND và quản lý biên lợi nhuận. Sau khi nhận xác nhận thanh toán hợp lệ từ kênh được phép, hệ thống mua hàng bằng ví VND của SumiStore, kiểm tra kết quả và giao cho đúng khách.

Yêu cầu kinh doanh người dùng: tạo mã VietQR payOS để thu tiền vào tài khoản ngân hàng của chủ shop; tự mua SumiStore; giao sản phẩm; ẩn giá vốn và thông tin nguồn khỏi giao diện khách.

Điều kiện tuân thủ không được bỏ qua: Theo tài liệu Telegram dành cho hàng số, thanh toán hàng số được bán bên trong bot/mini app phải qua Telegram Stars (XTR). Không coi QR payOS trực tiếp trong bot là phương án được phép vận hành chỉ vì có thể gửi ảnh QR bằng sendPhoto. P00 phải thiết kế payOS cho kênh website bán hàng độc lập, còn bot dùng cho hỗ trợ/tra cứu/thông báo của đơn đã mua trên web. Nếu muốn bán hàng số trực tiếp trong bot, dùng luồng Stars. Không thiết kế bot dẫn khách sang web chỉ nhằm né quy định Stars. Đưa yêu cầu QR gửi trong bot vào backlog kỹ thuật có cờ compliance-blocked đối với bán hàng số, không kích hoạt trong production trừ khi có cơ sở chính sách chính thức phù hợp.
2. Mục tiêu / Không mục tiêu
Mục tiêu MVP
1. Khách xem menu, danh mục, sản phẩm và trạng thái đơn; có luồng bán hàng với thanh toán phù hợp kênh.
2. Đồng bộ danh mục, mô tả, tồn kho và giá nhập VND từ SumiStore; lọc sản phẩm được phép bán.
3. Admin đặt giá VND khác giá nhập; lưu giá snapshot khi tạo đơn.
4. Hỗ trợ tạo QR payOS/checkoutUrl và webhook xác nhận thanh toán cho website bán hàng độc lập.
5. Sau thanh toán hợp lệ: mua qua SumiStore Partner API v1, kiểm tra kết quả, giao sản phẩm an toàn.
6. Không mua trùng khi webhook lặp, worker chạy đồng thời, timeout hoặc restart; có đối soát và can thiệp thủ công.
7. Dashboard quản trị giá, sản phẩm, đơn, số dư, doanh thu, chi phí và cảnh báo.
8. Bot hỗ trợ khách, tra cứu đơn đã liên kết và gửi thông báo qua chat riêng; bot có thể có luồng mua trực tiếp bằng Stars nếu quyết định triển khai thêm theo kênh.
Không mục tiêu MVP
- Mã giảm giá, yêu thích, thành viên VIP, referral, gamification, đánh giá, marketing hàng loạt.
- Multi-tenant/multi-store, ví khách hàng nội bộ, ứng dụng di động riêng.
- Cam kết "giao đúng một lần tuyệt đối" hay "mua đúng một lần tuyệt đối" khi API nhà cung cấp chưa có hợp đồng idempotency được xác minh.
- Tự động refund những đơn chưa rõ kết quả mua.
3. Người dùng và vai trò
- Customer: xem hàng, mua qua kênh được hỗ trợ, nhận giao hàng, xem đơn, yêu cầu hỗ trợ.
- Owner/Admin: quản lý catalog, giá VND, công tắc bán, đơn hàng, thanh toán, ví nguồn, thông báo.
- Worker service: xử lý jobs và đối soát, không có giao diện.
4. Phạm vi MVP — 8 nhóm chức năng
F01. Telegram Bot với menu và danh mục
- /start, /products, /orders, /support, /terms.
- Inline keyboards: danh mục, sản phẩm, phân trang, quay lại, xem đơn, hỗ trợ.
- Product card: tên hiển thị, mô tả đã biên tập, giá theo kênh, trạng thái tồn kho.
- Không yêu cầu khách đăng nhập mới; nhận diện Telegram user ID.
- Khách chỉ xem đơn của chính mình; liên kết đơn website bằng mã một lần, có hết hạn và giới hạn thử.
- Nếu bán trực tiếp trong bot: dùng invoice Stars, không dùng QR payOS cho sản phẩm số.
F02. SumiStore Partner API v1
- Base URL: https://sumistore.me.
- Auth server-only: X-Partner-API-Key: {API_ID}.
- GET /api/partner/v1/categories, /api/partner/v1/products, /api/partner/v1/products/{id}, /api/partner/v1/balance, /api/partner/v1/orders.
- POST /api/partner/v1/orders với product_id, quantity, partner_ref theo tài liệu.
- Catalog sync: phân trang, upsert, cập nhật giá vốn/tồn kho; không ghi đè giá bán và mô tả riêng.
- Mặc định sản phẩm mới ở trạng thái chưa duyệt; xác minh quyền phân phối lại trước khi mở bán.
- Không tự nhận API whitelabel "zero leak" là bảo đảm tuyệt đối; lọc và kiểm thử đầu ra.
F03. Tự đặt giá bán VND
- Admin nhập sale_price_vnd nguyên dương; có cost_price_vnd, biên lãi dự kiến.
- Phân biệt giá nhập, giá bán, phí, doanh thu thực thu và lãi ước tính.
- Giá của đơn được chốt bằng snapshot lúc tạo; thay giá không làm đổi đơn cũ.
- Cảnh báo giá vốn tăng làm biên lãi dưới ngưỡng, có thể tự tạm dừng bán theo cài đặt.
- Kênh Stars nếu có lưu giá Stars độc lập, không coi Stars = VND.
F04. Tạo QR payOS — website độc lập
- Khách mua trên website checkout độc lập; backend tạo payment link; nhận qrCode, checkoutUrl, paymentLinkId và hạn thanh toán theo tài liệu/SDK xác minh được.
- Mỗi đơn có mã orderCode và số tiền đúng giá snapshot; QR chỉ có hiệu lực đối với đúng đơn.
- Không dùng ảnh chụp/sự xác nhận của khách để xác nhận đã trả tiền.
- Yêu cầu gửi QR ngay trong bot được giữ như một mục compliance-blocked cho sản phẩm số. Không thực thi trong production cho kênh Telegram hàng số trừ khi có xác minh chính sách rõ ràng.
F05. Xác nhận thanh toán tự động
- Webhook HTTPS payOS; verify signature bằng SDK/thuật toán tài liệu chính thức.
- Kiểm tra orderCode, amount, currency, trạng thái, payment ID và payment ownership.
- Unique constraint chống xử lý trùng event; không coi return URL hoặc nút "Đã thanh toán" là căn cứ thanh toán.
- Đối soát qua payOS API khi webhook thất lạc; thanh toán muộn/hết hạn/không khớp phải vào hàng đợi xử lý ngoại lệ.
- Hành vi sau payment = ghi transaction + enqueue purchase atomically; chưa được giao hàng ngay.
F06. Mua và giao hàng tự động
- Sau khi thanh toán được xác minh, worker claim job và gọi SumiStore theo request có partner_ref cố định.
- Chỉ đánh dấu mua thành công khi response xác nhận completed và có hàng đúng số lượng/chủng loại.
- Lưu nguồn hàng được mã hóa; tạo delivery job riêng; hiển thị tại website trong phiên sở hữu hợp lệ; tùy chọn thông báo hoặc gửi chi tiết qua Telegram private chat khi khách đã liên kết.
- Chuẩn hóa dữ liệu trước khi giao: không gửi giá nhập, số dư ví, API key, supplier order ID, metadata nội bộ, link nhà cung cấp không cần thiết.
- Giao hàng lỗi không kích hoạt mua lại; phân biệt PURCHASED, DELIVERY_PENDING, DELIVERED, DELIVERY_FAILED.
F07. Chống mua trùng và xử lý lỗi
- Mỗi order UUID + public order code; unique payment ID; unique supplier purchase intent; stable partner_ref.
- Queue PostgreSQL có transaction, lease, FOR UPDATE SKIP LOCKED; không giữ lock DB xuyên qua gọi HTTP.
- Với timeout/network reset sau POST: RECONCILING, không tự retry POST, đối soát theo lịch sử đơn nếu dữ liệu cho phép; nếu thiếu bằng chứng phải cần admin can thiệp.
- Không giả định partner_ref là idempotency key được phía supplier thực thi; P00 ghi câu hỏi xác minh.
- Giao hàng lỗi retry riêng; cập nhật trạng thái bằng CAS/transaction; logs không chứa credentials.
- Đơn hoàn tiền: không refund tự động khi chưa biết kết quả supplier purchase.
F08. Dashboard Next.js
- Tổng quan: đơn đã thanh toán, đang xử lý, đã giao, đối soát, doanh thu VND, giá vốn VND, lãi gộp dự kiến, số dư SumiStore.
- Quản lý sản phẩm: sync, duyệt mở bán, giá, biên lãi, chỉnh tên/mô tả, tồn kho.
- Quản lý đơn: trạng thái, timeline, payment, supplier purchase, delivery, lỗi, tác vụ đối soát có kiểm toán.
- Cài đặt: bật/tắt nhận đơn, hạn QR, ngưỡng cảnh báo ví, ngưỡng lãi, quyền admin.
- UI: tiếng Việt, Next.js App Router, Tailwind, shadcn/ui, font Be Vietnam Pro, màu chủ đạo #35977D, animation nhẹ, mobile-responsive.
5. Quy trình nghiệp vụ
Kênh website + payOS
PRODUCT_SELECTED → ORDER_CREATED(PENDING_PAYMENT) → PAYOS_QR_CREATED → PAYMENT_VERIFIED → PURCHASE_QUEUED → PURCHASING → PURCHASED → DELIVERY_PENDING → DELIVERED

Ngoại lệ: PAYMENT_EXPIRED, PAYMENT_MISMATCH, PAYMENT_RECONCILING, SUPPLIER_RECONCILING, PURCHASE_FAILED, DELIVERY_FAILED, REFUND_REVIEW, REFUNDED.
Kênh Telegram bán hàng số
Chỉ dùng Telegram Stars theo quy định Telegram. Thiết kế payment adapter có interface chung, nhưng không coi Stars và payOS là hai tùy chọn có thể hoán đổi trong cùng checkout bot cho sản phẩm số.
Quy tắc tiền
- payOS: khách chuyển VND vào tài khoản nhận tiền của shop theo cấu hình kênh thanh toán.
- SumiStore: trừ ví VND đã nạp của chủ shop.
- Bot/worker không tự chuyển tiền từ ngân hàng vào ví SumiStore.
- Nếu ví nguồn không đủ thì từ chối nhận đơn hoặc xử lý đơn đã thanh toán theo chính sách hỗ trợ/hoàn tiền.
6. Kiến trúc đề xuất
- Monorepo pnpm: apps/bot, apps/admin, apps/worker, packages/sumistore-client, packages/order-engine, packages/payment-adapters, packages/database, packages/shared.
- Node.js LTS, TypeScript strict, grammY, Next.js App Router, Supabase PostgreSQL, Zod, Pino, Docker Compose.
- Backend webhook chính (có thể đặt trong Next.js Route Handler hoặc service riêng, Codex phải nêu trade-off), PostgreSQL durable jobs, worker độc lập.
- Không thêm Redis, Kafka, event bus, microservices nếu không có bằng chứng cần thiết.
7. Dữ liệu / trạng thái / bảo mật
- Bảng gợi ý: customers, customer_links, categories, supplier_products, store_products, orders, payment_transactions, supplier_purchase_intents, purchase_attempts, fulfillments, delivery_attempts, worker_jobs, admin_users, app_settings, audit_logs.
- Unique constraints: telegram_update_id (nếu dùng), payos_order_code, payos_payment_link_id (khi có), payment_provider_transaction_id (khi có), order_id trong purchase intent, partner_ref.
- Ownership checks bắt buộc; service role chỉ chạy server-side; RLS cho truy cập dữ liệu cần thiết.
- Encrypt credential fulfillment at rest bằng AES-256-GCM và khóa trong server secret manager/env, có kế hoạch rotation.
- Không ghi API key, số thẻ, mật khẩu tài khoản, 2FA secret hoặc raw fulfillment vào logs.
- Không tiết lộ supplier attribution không cần thiết trong UX; bảo đảm nội dung cần thiết cho khách sử dụng vẫn đầy đủ và chính xác; không che giấu điều kiện/bản quyền/bảo hành.
8. Non-functional requirements / Acceptance
- Webhook phải idempotent; duplicate event không tạo thêm order/purchase.
- Một order không có hai worker chủ động mua cùng lúc.
- Khi purchase timeout, chuyển đối soát thay vì tự POST lại.
- Worker crash/restart không làm mất job; các job quá hạn có chiến lược recovery an toàn.
- Không ship khi chưa xác minh payment và chưa nhận hàng từ supplier.
- Khách không xem được hàng hoặc đơn của người khác.
- Production secrets không xuất hiện trong client bundle hoặc audit logs.
- Catalog sync không ghi đè giá do admin đặt.
- Dashboard có lịch sử thao tác quan trọng và thông báo lỗi.
- Không cam kết exactly-once delivery trên Telegram nếu API không hỗ trợ idempotency; có cơ chế xác minh/khôi phục.
- Typecheck, lint, unit tests, integration tests, concurrency tests, build phải pass trước production.
9. V2 — sau khi MVP ổn định
1. Tìm kiếm nâng cao và đề xuất sản phẩm.
2. Sản phẩm yêu thích.
3. Mã giảm giá, combo, khuyến mãi có giới hạn.
4. Chương trình khách hàng thân thiết/điểm thưởng.
5. Báo cáo lợi nhuận nâng cao, thời gian giao, phân tích chuyển đổi.
6. Thông báo ưu đãi có sự đồng ý và cơ chế opt-out.
7. Đánh giá sản phẩm sau mua, bảo hành/ticket nâng cao.
8. Multi-store hoặc nhiều nhà cung cấp chỉ khi phát sinh nhu cầu thực tế.
10. P00 — Kế hoạch, không code nghiệp vụ
Đầu ra bắt buộc: docs/PRD.md, docs/ARCHITECTURE.md, docs/API_INTEGRATION.md, docs/API_UNCERTAINTIES.md, docs/PAYMENT_FLOW.md, docs/DATABASE.md, docs/ORDER_STATE_MACHINE.md, docs/SECURITY.md, docs/PLAN.md, docs/TASKS.md, docs/TEST_PLAN.md, docs/RISKS.md, .env.example, README.md.

P00 cần:
- Đọc tài liệu chính thức SumiStore, payOS, Telegram, grammY.
- Xác định rõ verified / assumption / unverified.
- ERD + sơ đồ hệ thống Mermaid, state machine, sequence thanh toán → mua → giao.
- Backlog P01–P07 có acceptance criteria và dependency.
- Xác định điểm chặn production: quy định Telegram, idempotency SumiStore, payOS signature + async webhook, quyền phân phối sản phẩm.
- Chưa gọi POST mua thật, chưa thanh toán thật, chưa deploy, chưa yêu cầu đưa secrets vào chat.
11. Tiêu chí hoàn thành P00
1. Tài liệu đầy đủ và nhất quán giữa PRD, state machine, database và plan.
2. Có phương án website payOS độc lập và Telegram Stars in-bot, không mô tả QR payOS in-bot cho sản phẩm số là compliant.
3. Mọi rủi ro mua trùng, webhook trùng, timeout, giao trễ có giải pháp và test case.
4. Có danh sách câu hỏi chưa trả lời và gate rõ ràng trước P01/prod.
5. Không có secret thật, không chạy tiền thật, không sinh chức năng thanh toán/mua hàng production.
12. Tài liệu nguồn
- SumiStore: https://sumistore.me/api/tele-guide
- payOS: https://payos.vn/docs/
- Telegram digital goods: https://core.telegram.org/bots/payments-stars
- grammY: https://grammy.dev/
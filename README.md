# SumiStore Telegram Bot

SumiStore Telegram Bot là hệ thống bán sản phẩm số qua Telegram dành cho cửa hàng sử dụng nguồn cung SumiStore. Khách hàng duyệt sản phẩm và theo dõi đơn trong bot; nhân viên quản lý danh mục, thanh toán và xử lý đơn qua Admin Dashboard. Hệ thống có tích hợp payOS, mua hàng từ nhà cung cấp và giao sản phẩm qua tin nhắn riêng hoặc tệp ZIP, tùy cấu hình vận hành.

## Chức năng chính

- Duyệt danh mục dạng lưới, xem sản phẩm, giá bán VND và chọn số lượng trong Telegram.
- Tạo đơn với giá và thông tin sản phẩm được lưu tại thời điểm đặt hàng; tạo QR thanh toán theo chế độ được cấu hình.
- Xác minh thông báo thanh toán từ payOS và theo dõi riêng trạng thái thanh toán, mua nguồn, giao hàng.
- Xử lý mua nguồn, mã hóa dữ liệu sản phẩm và giao thông tin hoặc ZIP; hỗ trợ trang web xem đơn và tải ZIP cho đúng chủ đơn khi đủ điều kiện.
- Tra cứu đơn của khách và gửi yêu cầu hoàn tiền cho đơn đủ điều kiện.
- Quản trị sản phẩm, giá bán, đồng bộ danh mục, thanh toán, vận hành đơn và xem xét yêu cầu hoàn tiền với phân quyền quản trị.

## Cách hệ thống hoạt động

1. **Chọn sản phẩm:** Bot đọc danh mục đã đồng bộ vào PostgreSQL và các thông tin bán hàng do cửa hàng duyệt.
2. **Tạo đơn và thanh toán:** Hệ thống kiểm tra điều kiện bán, lưu thông tin đơn và tạo yêu cầu thanh toán qua lớp tích hợp payOS khi được bật.
3. **Xác minh thanh toán:** API kiểm tra chữ ký webhook, số tiền và thông tin giao dịch trước khi ghi nhận đã thanh toán và đưa tác vụ mua hàng vào hàng đợi.
4. **Mua từ nguồn cung:** Worker nhận tác vụ, gọi SumiStore Partner API v1 và lưu kết quả. Kết quả chưa rõ được giữ để đối soát, không tự suy đoán thành công hoặc mua lại.
5. **Giao sản phẩm:** Worker chuẩn bị nội dung hoặc ZIP, gửi tới Telegram riêng tư và ghi nhận xác nhận gửi; khách có thể mở liên kết xem đơn, tải ZIP khi được cấp quyền.

**Đã thanh toán không đồng nghĩa đã mua nguồn hoặc đã giao hàng.** Yêu cầu hoàn tiền cũng không phải xác nhận đã hoàn tiền; việc xác nhận cần bằng chứng từ bộ xác minh tin cậy, hiện chưa được nối vào runtime mặc định.

Luồng trên phản ánh phần xử lý có trong source, chưa phải xác nhận đủ điều kiện mở bán LIVE. Thanh toán cho hàng số trên Telegram còn cần đáp ứng chính sách nền tảng; khả năng tra cứu trạng thái đơn thực tế từ nhà cung cấp chưa được xác minh.

## Thành phần hệ thống

| Thành phần | Trách nhiệm |
|---|---|
| `apps/bot` | Bot grammY phục vụ danh mục, đặt hàng, tra cứu đơn và yêu cầu hỗ trợ qua Telegram. |
| `apps/admin` | Ứng dụng Next.js gồm Admin Dashboard, lớp API trung gian cho trình duyệt và trang đơn hàng của khách. |
| `apps/api` | API Fastify xác thực quản trị, cung cấp dữ liệu nghiệp vụ và tiếp nhận webhook payOS. |
| `apps/worker` | Xử lý hàng đợi bền vững cho đồng bộ danh mục, mua nguồn, giao hàng và phục hồi tác vụ. |
| `packages/catalog`, `packages/customer` | Đồng bộ dữ liệu nguồn, quản lý danh mục bán và quyền truy cập đơn của khách. |
| `packages/payments`, `packages/payos` | Quản lý yêu cầu thanh toán, tích hợp payOS và xác minh sự kiện thanh toán. |
| `packages/sumistore`, `packages/fulfillment` | Tích hợp SumiStore Partner API v1 và xử lý mua, đóng gói, giao sản phẩm. |
| `packages/admin-server`, `packages/contracts` | Cung cấp client API phía máy chủ, quản lý phiên quản trị và kiểu dữ liệu dùng chung. |
| `packages/database`, `packages/config`, `packages/security` | Kết nối PostgreSQL, migration, hàng đợi, cấu hình và mã hóa dữ liệu nhạy cảm. |

PostgreSQL lưu danh mục, đơn hàng, thanh toán, lịch sử và hàng đợi tác vụ. Supabase Auth xác thực tài khoản quản trị; cấu hình Auth tách biệt với kết nối cơ sở dữ liệu.

## Công nghệ chính

- TypeScript, Node.js và pnpm workspace.
- Next.js, React và Tailwind CSS cho giao diện web.
- Fastify cho API; grammY cho Telegram Bot.
- PostgreSQL và Supabase Auth.
- payOS, SumiStore Partner API v1; Docker và Docker Compose để đóng gói, chạy dịch vụ.

## Phát triển và vận hành

Dùng Node.js theo [.nvmrc](.nvmrc), pnpm theo [package.json](package.json) và PostgreSQL local từ [compose.yml](compose.yml). Tạo `.env` từ [.env.example](.env.example) nếu chưa có, rồi cấu hình kết nối local, Supabase Auth và khóa phiên quản trị; không commit giá trị thật.

Khi thiết lập local, giữ thanh toán, mua nguồn, Bot polling và truy cập nhà cung cấp ở trạng thái tắt. Xem [hướng dẫn chạy local](docs/reports/admin-stabilization/RUN_LOCAL_STACK.md) để chạy từng dịch vụ. Lệnh `pnpm dev` khởi động cả API, Admin, Bot và Worker, nên chỉ dùng sau khi đã kiểm tra cấu hình.

Hướng dẫn Docker, VPS, migration và rollback nằm trong [runbook triển khai](deploy/README_VPS.md).

# Kiến trúc SumiStore

Tổng quan dưới đây đối chiếu với source tại `4d04364` (08/11/2026). Bắt đầu từ [README](../README.md); xem [chạy local](reports/admin-stabilization/RUN_LOCAL_STACK.md) hoặc [runbook VPS](../deploy/README_VPS.md) cho thao tác vận hành. Hệ thống có một tích hợp nguồn cung SumiStore; không có tính năng đa nhà cung cấp hoặc Telegram Stars đã hoàn thiện.

## Thành phần và đường dữ liệu

```mermaid
flowchart LR
  User[Khách Telegram] --> Bot[Bot grammY]
  Browser[Trình duyệt Admin / khách] --> Next[Next.js Admin / BFF / trang đơn]
  Next --> API[Fastify API]
  PayOS[payOS] -->|webhook| API
  Bot --> DB[(PostgreSQL)]
  Next --> DB
  API --> DB
  Worker[Worker] --> DB
  Worker --> Supplier[SumiStore Partner API v1]
  Worker -->|giao riêng tư| User
  Next --> Auth[Supabase Auth]
  API --> Auth
```

Các mũi tên mô tả đường xử lý có trong source, không xác nhận dịch vụ LIVE đã được bật hoặc nghiệm thu.

| Thành phần | Trách nhiệm và điểm vào |
|---|---|
| `apps/bot` | `src/index.ts` khởi tạo Bot, đọc PostgreSQL, quản lý polling; `src/bot.ts` xử lý danh mục, số lượng, thanh toán và đơn thuộc khách. |
| `apps/admin` | Next.js phục vụ UI; `src/app/api/admin/[...path]/route.ts` kiểm tra session/Origin/CSRF trước khi gọi API bằng `packages/admin-server`; các route khách kiểm tra quyền đơn trước khi cấp ZIP. |
| `apps/api` | `src/index.ts` và `src/server.ts` cung cấp API nghiệp vụ, kiểm tra Supabase token và membership; Fastify nhận webhook payOS, không phải Next Route Handler. |
| `apps/worker` | `src/index.ts` đăng ký tác vụ catalog, mua nguồn, giao hàng và phục hồi theo capability; `src/runner.ts` quản lý vòng chạy và lease. |
| `packages/catalog`, `packages/customer` | Đồng bộ danh mục, dữ liệu bán đã duyệt, định danh khách và quyền truy cập đơn. |
| `packages/payments`, `packages/payos` | Đơn/intent thanh toán, xác minh webhook, chống xử lý lặp và kết nối payOS. |
| `packages/sumistore`, `packages/fulfillment` | Adapter Partner API v1; lưu kết quả mua, mã hóa sản phẩm, đóng gói và giao thông tin/ZIP. |
| `packages/database`, `packages/config`, `packages/security` | Kết nối DB, migration, hàng đợi, cấu hình và keyring mã hóa; contracts/shared cung cấp kiểu dữ liệu và tiện ích dùng chung. |

## Giao dịch và hàng đợi

Webhook được xác minh chữ ký, danh tính giao dịch, số tiền và tiền tệ trước khi cập nhật thanh toán và đưa tác vụ mua vào `worker_jobs` trong giao dịch DB. Đã thanh toán, đã mua nguồn và đã giao là các trạng thái riêng. Redirect thanh toán không xác nhận PAID; yêu cầu hoàn tiền không xác nhận REFUNDED.

PostgreSQL là nguồn dữ liệu và hàng đợi bền vững, chưa có Redis/Kafka. Scan nhận các job độc lập dùng `FOR UPDATE SKIP LOCKED`, lease và heartbeat. Handler đã có lease phải chờ khóa hàng rồi kiểm tra lại quyền xử lý; không dùng SKIP LOCKED để bỏ qua chính đơn đã nhận. Provider I/O chạy ngoài giao dịch khóa hàng; kết quả được ghi bằng kiểm tra lease/revision mới. Các khóa duy nhất và tham chiếu ổn định ngăn tạo lặp intent, mua nguồn hoặc dispatch.

Kết quả mua không rõ chuyển sang RECONCILING; không tự POST lại hoặc suy đoán trạng thái nhà cung cấp. Retry giao hàng chỉ xử lý giao hàng và phải tuân thủ bằng chứng dispatch/ACK; không mua thêm. Bộ xác minh hoàn tiền LIVE mặc định chưa được nối, nên không thể xác nhận REFUNDED chỉ bằng ghi chú của operator.

## Runtime và ranh giới truy cập

- Bot hiện dùng polling với một consumer cho mỗi token; không có webhook consumer production hoàn thiện. Bot kiểm tra webhook đang đăng ký và từ chối xung đột, không tự xóa webhook.
- Admin dùng session phía máy chủ, Supabase Auth và membership trong PostgreSQL. Trình duyệt gọi BFF cùng origin; token, khóa nguồn cung và nội dung sản phẩm nhạy cảm không phải dữ liệu client.
- Mỗi runtime dùng một `DATABASE_URL`. Local dùng PostgreSQL Docker; production dùng managed PostgreSQL với TLS. `SUPABASE_URL` là dịch vụ Auth riêng, không chọn DB. Migration là bước một lần có kiểm soát, không chạy tự động khi service khởi động.
- Cấu hình mẫu/Compose giữ payment, purchase, polling và provider consent tắt khi bắt đầu. Quyền đọc provider cũng cần cấu hình và consent; runtime không tự lấp dữ liệu bằng fixture khi lỗi.
- Ingress VPS chuyển Admin/BFF/trang khách tới Next, webhook payOS tới Fastify; Bot/Worker không có cổng public. Quyết định triển khai và bán LIVE xem [gate hiện tại](deploy-audit/04_GO_NO_GO.md), tách khỏi trạng thái container.

## Tài liệu chuyên sâu còn dùng

| Nhu cầu | Tài liệu |
|---|---|
| Local, build, test | [Run local stack](reports/admin-stabilization/RUN_LOCAL_STACK.md) |
| VPS, TLS, backup, migration, rollback, giám sát | [Runbook VPS](../deploy/README_VPS.md) |
| Auth và cấp OWNER ban đầu | [Bootstrap có kiểm soát](ADMIN_BOOTSTRAP_FROM_ENV.md), [ranh giới session/BFF](P07_AUTH_BFF_CONTRACT.md) |
| Mua nguồn, recovery, lease và ZIP | [Fulfillment](P08/04_OPERATIONS_RUNBOOK.md), [ZIP](p09-zip-telegram-delivery/04_OPERATIONS_RUNBOOK.md), [root cause concurrency](P17D_LIVE_BLOCKERS/04_P09_CONCURRENCY_ROOT_CAUSE.md) |
| Thông báo phục hồi và yêu cầu hoàn tiền | [Recovery](P16B_RECOVERY_NOTIFICATION_CONSUMER/03_OPERATIONS_RUNBOOK.md), [resolution/refund](P17_04_OPERATIONS_RUNBOOK.md) |
| An toàn và bằng chứng capability chưa xác minh | [Security](SECURITY.md), [supplier/refund/production gaps](P17D_LIVE_BLOCKERS/07_REMAINING_GAPS.md) |

Các tài liệu Pxx, PRD và audit được giữ như hồ sơ theo thời điểm. Tên API, migration và capability hiện tại phải kiểm tra lại trong source; một nhãn PASS/PRODUCTION-READY trong báo cáo cũ không thay thế nghiệm thu LIVE.
